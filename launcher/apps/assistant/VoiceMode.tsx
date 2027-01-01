import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ponto } from '@nothing/native';
import { useNav } from '@nothing/core/nav';
import { Opaco, useTheme } from '@nothing/core/theme';
import { Button, IconButton, T } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, useReduceMotion } from '@nothing/ui/motion';
import {
  MIC_TEXT, cancelListening, createSpeaker, ensureMic, errorCode, getVoicePrefs, hasMic, hear, isStopPhrase, micLevel,
  parseYesNo, recognitionAvailable, silence, speakNow, useVoicePrefs, voiceErrorText, voiceSupported, wakeMatch, type Speaker,
} from './voice';
import { tLauncher } from '../../i18n';

/*
 * Modo de voz do FDAIE: ecrã inteiro, um círculo de pontos que reage ao microfone, o que a pessoa diz
 * em tempo real e a resposta escrita e dita. Conversa contínua: ouve, responde, fala e volta a ouvir,
 * até a pessoa dizer "obrigado" ou "pára", ou tocar no círculo. Tocar enquanto fala interrompe e ouve.
 * Confirmações de passos sensíveis são feitas por voz ("Confirmas? Diz sim ou não") ou pelos botões.
 */

export type VoiceIO = {
  /** Texto acumulado do modelo, enquanto escreve. */
  onStream: (partial: string) => void;
  /** Diz o que vai fazer antes de agir, e espera que acabe de dizer. */
  announce: (text: string) => Promise<void>;
};
export type VoiceApi = {
  /** Pergunta sim ou não por voz; null se o modo de voz fechou ou a pessoa respondeu no chat. */
  confirm: (question: string) => Promise<boolean | null>;
};

type Phase = 'idle' | 'listen' | 'think' | 'speak' | 'confirm' | 'error';

const STATUS: Record<Phase, string> = {
  idle: 'Toque no círculo para falar',
  listen: 'A ouvir',
  think: 'A pensar',
  speak: 'A falar. Toque para interromper',
  confirm: 'Diga sim ou não',
  error: 'Toque no círculo para tentar de novo',
};

export function VoiceMode({ ask, stop, bind, onClose, onKeyboard, onSettings, firstQuery }: {
  ask: (text: string, io: VoiceIO) => Promise<string | null>;
  /** Pára o modelo, a tarefa no telefone e confirmações à espera. */
  stop: () => void;
  bind: (api: VoiceApi | null) => void;
  onClose: () => void;
  onKeyboard: () => void;
  onSettings: () => void;
  firstQuery?: string;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const prefs = useVoicePrefs();
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [mic, setMic] = useState(false);
  const phaseRef = useRef<Phase>('idle');
  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseState(p); };
  const alive = useRef(true);
  const loop = useRef(0);
  const speaker = useRef<Speaker | null>(null);
  const asking = useRef<Promise<unknown> | null>(null);
  const settleConfirm = useRef<((v: boolean | null) => void) | null>(null);
  const level = useRef(new Animated.Value(0)).current;

  // Nível do microfone e texto parcial, lidos do Android enquanto ouve.
  useEffect(() => {
    if (!mic) { Animated.timing(level, { toValue: 0, duration: DUR.small, easing: EASE_OUT, useNativeDriver: true }).start(); return; }
    const t = setInterval(() => {
      const st = micLevel();
      Animated.timing(level, { toValue: st.level, duration: 90, easing: EASE_OUT, useNativeDriver: true }).start();
      if (st.partial && phaseRef.current === 'listen') setHeard(st.partial);
    }, 80);
    return () => clearInterval(t);
  }, [mic, level]);

  /** Uma escuta, com o nível do microfone à vista. */
  const listenOnce = async (silenceMs?: number) => {
    setMic(true);
    try { return await hear(silenceMs); } finally { setMic(false); }
  };

  /** Ciclo da conversa: ouvir, perguntar, falar, voltar a ouvir. */
  const run = async (first?: string) => {
    const id = ++loop.current;
    const live = () => alive.current && loop.current === id;
    setNote(null);
    if (!voiceSupported()) { setPhase('error'); setNote(tLauncher('assistente_voz.modo_voz_precisa_versao')); return; }
    let empties = 0;
    let next = first?.trim() || undefined;
    while (live()) {
      let text = next;
      next = undefined;
      if (!text) {
        if (!recognitionAvailable()) { setPhase('error'); setNote(voiceErrorText('unavailable')); return; }
        const m = await ensureMic();
        if (!live()) return;
        if (m !== 'ok') { setPhase('error'); setNote(MIC_TEXT[m]); return; }
        setPhase('listen'); setHeard(''); setReply('');
        try {
          text = await listenOnce();
        } catch (e) {
          if (!live()) return;
          const code = errorCode(e);
          if (code === 'cancelled') return;
          if (code === 'empty') {
            empties += 1;
            if (empties >= 2 || !getVoicePrefs().handsFree) { setPhase('idle'); setNote(tLauncher('assistente_voz.nao_ouvi_nada_toque')); return; }
            continue;
          }
          setPhase('error'); setNote(voiceErrorText(code)); return;
        }
      }
      if (!live() || !text) return;
      empties = 0;
      setHeard(text);
      if (isStopPhrase(text)) {
        setReply(tLauncher('assistente_voz.ate_ja')); setPhase('speak');
        await speakNow(tLauncher('assistente_voz.ate_ja'));
        if (live()) onClose();
        return;
      }
      // Uma pergunta de cada vez: espera que a anterior (interrompida) termine.
      if (asking.current) { try { await asking.current; } catch {} }
      if (!live()) return;
      setPhase('think'); setReply('');
      const sp = createSpeaker();
      speaker.current = sp;
      const io: VoiceIO = {
        onStream: (p) => {
          if (!live()) return;
          setReply(p);
          if (phaseRef.current === 'think') setPhase('speak');
          sp.feed(p);
        },
        announce: async (t) => {
          if (!live()) return;
          setReply(t); setPhase('speak');
          await sp.say(t);
          if (live()) setPhase('think');
        },
      };
      let out: string | null = null;
      const p = ask(text, io);
      asking.current = p;
      try { out = await p; } catch { out = tLauncher('assistente_voz.nao_consegui_responder_agora'); } finally { if (asking.current === p) asking.current = null; }
      if (!live()) { sp.abandon(); return; }
      if (out) {
        setReply(out); setPhase('speak');
        const r = await sp.finish(out);
        if (r === 'unavailable') setNote(tLauncher('assistente_voz.este_telefone_nao_tem'));
      } else {
        await sp.wait();
      }
      if (speaker.current === sp) speaker.current = null;
      if (!live()) return;
      // Com outra app à frente (depois de uma tarefa no telefone), o Android não deixa ouvir: fica à espera de um toque.
      if (!getVoicePrefs().handsFree || AppState.currentState !== 'active') { setPhase('idle'); return; }
    }
  };

  /** Confirmação por voz, com os botões Sim e Não como alternativa. */
  const confirm = (q: string) => new Promise<boolean | null>((resolve) => {
    if (!alive.current) return resolve(null);
    let done = false;
    const before = phaseRef.current;
    const settle = (v: boolean | null) => {
      if (done) return;
      done = true;
      settleConfirm.current = null;
      cancelListening();
      setQuestion(null);
      if (alive.current) setPhase(before === 'confirm' ? 'think' : before);
      resolve(v);
    };
    settleConfirm.current = settle;
    setQuestion(q); setPhase('confirm');
    (async () => {
      for (let i = 0; i < 2 && !done; i++) {
        const r = await speakNow(i === 0 ? tLauncher('assistente_voz.confirmas_diz_sim_ou', { q }) : tLauncher('assistente_voz.nao_percebi_diz_sim'));
        // Tocar no círculo corta a pergunta falada e passa logo a ouvir.
        if (done || !alive.current || (r === 'unavailable' && i > 0)) return;
        if ((await ensureMic()) !== 'ok') return;
        try {
          const t = await listenOnce(1000);
          if (done) return;
          const yn = parseYesNo(t);
          if (yn !== null) { settle(yn); return; }
        } catch (e) {
          if (done || errorCode(e) === 'cancelled') return;
        }
      }
      if (!done) { await speakNow(tLauncher('assistente_voz.nao_percebi_isso_nao')); settle(false); }
    })();
  });

  useEffect(() => {
    alive.current = true;
    bind({ confirm });
    Ponto?.voicePrepare?.(getVoicePrefs().lang).catch(() => null);
    run(firstQuery);
    // Com o NOTHING atrás de outra app, deixa de ouvir; a fala que já começou continua.
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && phaseRef.current === 'listen') { loop.current++; cancelListening(); setPhase('idle'); }
    });
    return () => {
      alive.current = false;
      loop.current++;
      sub.remove();
      bind(null);
      settleConfirm.current?.(null);
      cancelListening();
      silence();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Toque no círculo: interromper a fala e ouvir, parar de ouvir, ou começar. */
  const tap = () => {
    const p = phaseRef.current;
    if (p === 'speak') {
      speaker.current?.stop();
      silence();
      if (asking.current) stop();
      run();
    } else if (p === 'think') {
      loop.current++;
      stop();
      silence();
      setPhase('idle');
    } else if (p === 'listen') {
      loop.current++;
      cancelListening();
      setPhase('idle');
    } else if (p === 'confirm') {
      silence();
    } else {
      run();
    }
  };

  const close = () => {
    loop.current++;
    settleConfirm.current?.(null);
    cancelListening();
    silence();
    if (asking.current) stop();
    onClose();
  };

  const orb = Math.min(width * 0.68, height * 0.36, 300);
  return (
    <Modal visible animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Opaco>
      <View style={{ flex: 1, backgroundColor: theme.solid, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
          <IconButton label={tLauncher('assistente_voz.fechar_modo_voz')} onPress={close}>
            <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', width: 18, height: 1.6, backgroundColor: theme.ink, transform: [{ rotate: '45deg' }] }} />
              <View style={{ position: 'absolute', width: 18, height: 1.6, backgroundColor: theme.ink, transform: [{ rotate: '-45deg' }] }} />
            </View>
          </IconButton>
          <T size={13} muted>FDAIE</T>
          <IconButton label={tLauncher('assistente_voz.definicoes_voz')} onPress={() => { close(); onSettings(); }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {[0, 1, 2].map((i) => <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.ink }} />)}
            </View>
          </IconButton>
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
          <Pressable onPress={tap} accessibilityRole="button" accessibilityLabel={STATUS[phase]} hitSlop={12}>
            <DotOrb size={orb} level={level} phase={phase} />
          </Pressable>
          <T size={13} muted style={{ marginTop: 20, textAlign: 'center' }} accessibilityLiveRegion="polite">{STATUS[phase]}</T>
        </View>

        <View style={{ paddingHorizontal: 24, gap: 12, maxHeight: height * 0.36 }}>
          {!!heard && <T size={22} weight="600" style={{ textAlign: 'center', letterSpacing: -0.3, lineHeight: 30 }} numberOfLines={3}>{heard}</T>}
          {!!question && <T size={17} style={{ textAlign: 'center', lineHeight: 26 }}>{question}</T>}
          {!question && !!reply && (
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 4 }}>
              <T size={17} muted={phase === 'think'} style={{ textAlign: 'center', lineHeight: 27 }} selectable>{reply}</T>
            </ScrollView>
          )}
          {!!note && <T size={14} style={{ textAlign: 'center', color: theme.accent, lineHeight: 21 }}>{note}</T>}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, paddingTop: 16, paddingHorizontal: 20 }}>
          {question ? (
            <>
              <Button kind="accent" label={tLauncher('assistente_voz.sim')} onPress={() => settleConfirm.current?.(true)} />
              <Button kind="ghost" label={tLauncher('assistente_voz.nao')} onPress={() => settleConfirm.current?.(false)} />
            </>
          ) : (
            <>
              <Button kind="ghost" label={tLauncher('assistente_voz.escrever')} onPress={() => { close(); onKeyboard(); }} />
              {prefs.handsFree && <T size={12} muted style={{ flexShrink: 1 }}>{tLauncher('assistente_voz.diga_obrigado_terminar')}</T>}
            </>
          )}
        </View>
      </View>
      </Opaco>
    </Modal>
  );
}

/**
 * Círculo de pontos do NOTHING. Os pontos do centro crescem com o nível do microfone; enquanto pensa
 * ou fala, respira devagar. Com o movimento reduzido, só muda o tamanho com o microfone, sem ciclos.
 */
function DotOrb({ size, level, phase }: { size: number; level: Animated.Value; phase: Phase }) {
  const { theme } = useTheme();
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;
  const N = 15;
  const step = size / N;

  useEffect(() => {
    pulse.stopAnimation();
    if (reduce || (phase !== 'think' && phase !== 'speak')) {
      Animated.timing(pulse, { toValue: 0, duration: DUR.small, easing: EASE_OUT, useNativeDriver: true }).start();
      return;
    }
    const peak = phase === 'think' ? 0.5 : 0.35;
    const half = phase === 'think' ? 720 : 380;
    const anim = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: peak, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    anim.start();
    return () => anim.stop();
  }, [phase, reduce, pulse]);

  const drive = useMemo(() => Animated.add(level, pulse), [level, pulse]);
  const dots = useMemo(() => {
    const out: { key: string; x: number; y: number; d: number }[] = [];
    const c = (N - 1) / 2;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const d = Math.hypot(i - c, j - c) / c;
        if (d > 1.02) continue;
        out.push({ key: `${i}-${j}`, x: i * step, y: j * step, d });
      }
    }
    return out;
  }, [step]);

  const active = phase === 'listen' || phase === 'confirm';
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {dots.map((p) => {
        const grow = (reduce ? 0.8 : 1.7) * Math.pow(1 - Math.min(1, p.d), 1.4);
        const base = step * 0.36 * (1 - p.d * 0.3);
        const accent = active && p.d < 0.34;
        return (
          <Animated.View key={p.key} style={{
            position: 'absolute', left: p.x + (step - base) / 2, top: p.y + (step - base) / 2,
            width: base, height: base, borderRadius: base / 2,
            backgroundColor: accent ? theme.accent : theme.ink,
            opacity: phase === 'idle' || phase === 'error' ? 0.35 + (1 - p.d) * 0.35 : 0.45 + (1 - p.d) * 0.55,
            transform: [{ scale: drive.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + grow], extrapolate: 'clamp' }) }],
          }} />
        );
      })}
    </View>
  );
}

/**
 * Frase de activação "Olá NOTHING": só ouve com o NOTHING à frente (ecrã ligado), fora do FDAIE,
 * com a opção ligada e o microfone já autorizado. Ao ouvir a frase, abre o modo de voz.
 */
export function WakeListener() {
  const prefs = useVoicePrefs();
  const { route, go } = useNav();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  const on = prefs.wake && active && route.moduleId !== 'assistant' && voiceSupported();

  useEffect(() => {
    if (!on) return;
    let alive = true;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      // Nunca pede o microfone em segundo plano: a autorização dá-se ao ligar a opção.
      if (!(await hasMic()) || !recognitionAvailable()) return;
      let fails = 0;
      while (alive) {
        try {
          const t = await hear(900);
          fails = 0;
          const m = wakeMatch(t);
          if (m && alive) { go('assistant', 'voice', m.rest ? { q: m.rest } : {}); return; }
        } catch (e) {
          const code = errorCode(e);
          if (!alive || code === 'cancelled' || code === 'permission' || code === 'unavailable') return;
          if (code === 'empty') await sleep(200);
          else { fails += 1; await sleep(Math.min(30000, 1500 * 2 ** fails)); }
        }
      }
    })();
    return () => { alive = false; cancelListening(); };
  }, [on, go]);
  return null;
}

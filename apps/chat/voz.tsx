// Conversas: notas de voz.
// Gravar: tocar sem soltar no microfone. Deslizar para a esquerda cancela; deslizar para cima tranca e deixa
// gravar de mãos livres (depois toca em Enviar). A forma de onda é feita com os níveis de som do gravador.
// O ficheiro gravado é cifrado no telefone antes de subir, como qualquer anexo.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as FS from 'expo-file-system/legacy';
import { useTheme } from '@nothing/core/theme';
import { T, tap } from '@nothing/ui/componentes';
import { useReduceMotion } from '@nothing/ui/motion';
import { duration, levelFromDb, recordGesture, waveform, MAX_VOICE_SECONDS, type RecordGesture } from './anexos';
import { downloadAttachment, localCopy } from './media';
import { Waveform } from './pecas';
import type { Attachment } from './conteudo';
import { tChat } from './i18n';

export function VoiceRecorder({ onDone, onError }: { onDone: (v: { uri: string; size: number; seconds: number; bars: number[] }) => void; onError: (msg: string) => void }) {
  const { theme } = useTheme();
  const reduce = useReduceMotion();
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 100);
  const [mode, setMode] = useState<'idle' | 'holding' | 'locked'>('idle');
  const [gesture, setGesture] = useState<RecordGesture>('gravar');
  const levels = useRef<number[]>([]);
  const pulse = useRef(new Animated.Value(1)).current;
  const modeRef = useRef(mode); modeRef.current = mode;

  useEffect(() => { if (state.isRecording) levels.current.push(levelFromDb(state.metering)); }, [state.durationMillis]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (mode === 'idle' || reduce) { pulse.setValue(1); return; }
    const a = Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1.15, duration: 500, useNativeDriver: true }), Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [mode, reduce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (mode !== 'idle' && state.durationMillis / 1000 >= MAX_VOICE_SECONDS) finish(true); }, [state.durationMillis]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { onError('Sem acesso ao microfone. Esta versão da app pode não ter a autorização do microfone; actualize a app ou autorize nas definições do Android.'); setMode('idle'); return false; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      levels.current = [];
      await recorder.prepareToRecordAsync();
      recorder.record();
      tap('select');
      return true;
    } catch { onError('Não foi possível começar a gravar.'); setMode('idle'); return false; }
  };

  const finish = async (send: boolean) => {
    const secs = state.durationMillis / 1000;
    setMode('idle'); setGesture('gravar');
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (!send || !uri) { if (uri) FS.deleteAsync(uri, { idempotent: true }).catch(() => {}); return; }
      if (secs < 0.8) { onError('Toque sem soltar para gravar.'); FS.deleteAsync(uri, { idempotent: true }).catch(() => {}); return; }
      const info = await FS.getInfoAsync(uri);
      onDone({ uri, size: info.exists ? (info as { size?: number }).size ?? 0 : 0, seconds: secs, bars: waveform(levels.current) });
    } catch { onError('A gravação falhou.'); }
  };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: async () => { if (modeRef.current !== 'idle') return; setMode('holding'); await start(); },
    onPanResponderMove: (_, g) => {
      if (modeRef.current !== 'holding') return;
      const r = recordGesture(g.dx, g.dy);
      setGesture(r);
      if (r === 'trancar') { tap('select'); setMode('locked'); }
    },
    onPanResponderRelease: (_, g) => {
      if (modeRef.current === 'locked') return;
      const r = recordGesture(g.dx, g.dy);
      finish(r !== 'cancelar');
    },
    onPanResponderTerminate: () => { if (modeRef.current === 'holding') finish(false); },
  })).current;

  const secs = Math.floor(state.durationMillis / 1000);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {mode !== 'idle' && (
        <View style={{ position: 'absolute', right: 56, bottom: 4, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.bg, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 22, borderWidth: 1, borderColor: theme.line, minWidth: 220 }} accessibilityLiveRegion="polite">
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
          <T size={14} weight="700">{duration(secs)}</T>
          {mode === 'holding' ? (
            <T size={12} muted style={{ flex: 1 }}>{gesture === 'cancelar' ? tChat('voz.solte_cancelar') : tChat('voz.deslize_esquerda_cancelar_cima')}</T>
          ) : (
            <View style={{ flexDirection: 'row', gap: 12, flex: 1, justifyContent: 'flex-end' }}>
              <Pressable onPress={() => finish(false)} accessibilityRole="button"><T size={14} weight="700" muted>{tChat('voz.cancelar')}</T></Pressable>
              <Pressable onPress={() => finish(true)} accessibilityRole="button"><T size={14} weight="700" style={{ color: theme.accent }}>{tChat('voz.enviar')}</T></Pressable>
            </View>
          )}
        </View>
      )}
      <Animated.View {...pan.panHandlers} style={{ transform: [{ scale: pulse }] }}
        accessible accessibilityRole="button" accessibilityLabel={tChat('voz.gravar_nota_voz')} accessibilityHint={tChat('voz.toque_sem_soltar_gravar')}
        accessibilityActions={[{ name: 'activate', get label() { return tChat('voz.comecar_gravar_maos_livres'); } }]}
        onAccessibilityAction={async () => { if (mode === 'idle') { setMode('locked'); await start(); } }}>
        <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: mode !== 'idle' ? theme.accent : theme.card, borderWidth: 1, borderColor: theme.line }}>
          <View style={{ width: 12, height: 18, borderRadius: 6, borderWidth: 2, borderColor: mode !== 'idle' ? theme.accentInk : theme.ink }} />
          <View style={{ width: 16, height: 2, marginTop: 2, backgroundColor: mode !== 'idle' ? theme.accentInk : theme.ink }} />
        </View>
      </Animated.View>
    </View>
  );
}

export function VoicePlayer({ a, conversationId, color }: { a: Attachment; conversationId: string; color: string }) {
  const { theme } = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const player = useAudioPlayer(uri ? { uri } : null);
  const st = useAudioPlayerStatus(player);
  useEffect(() => { let live = true; localCopy(a).then((u) => live && u && setUri(u)); return () => { live = false; }; }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = async () => {
    if (!uri) {
      setBusy(true); setErr('');
      try { const u = await downloadAttachment(a, conversationId); setUri(u); setTimeout(() => player.play(), 300); }
      catch { setErr('Não foi possível descarregar.'); }
      finally { setBusy(false); }
      return;
    }
    if (st.playing) player.pause();
    else { if (st.didJustFinish || (st.duration && st.currentTime >= st.duration - 0.1)) player.seekTo(0); player.play(); }
  };
  const total = a.dur ?? st.duration ?? 0;
  const progress = total ? (st.currentTime ?? 0) / total : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 220 }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={st.playing ? tChat('voz.pausa') : tChat('voz.ouvir_nota_voz')} hitSlop={6} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.accent }}>
        <T size={14} weight="700" style={{ color: theme.accentInk }}>{busy ? '...' : st.playing ? 'II' : '▶'}</T>
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Waveform bars={a.onda ?? []} progress={progress} color={color} />
        <T size={11} style={{ color, opacity: 0.7 }}>{err || duration(st.playing ? st.currentTime : total)}</T>
      </View>
    </View>
  );
}

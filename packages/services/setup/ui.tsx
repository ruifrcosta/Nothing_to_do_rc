import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { SetupScreen } from '@nothing/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { isFrontRoot } from '@nothing/core/tasks';
import { Button, Card, Dot, Row, SectionTitle, T } from '@nothing/ui/componentes';
import {
  ITEMS, bannerVisible, deviceHints, finishMemory, importanceOf, markConfirmed, markSkipped, markTried, restrictedGuide,
  shouldAutoRun, stateLabel, wizardSteps, type GuideStep, type ItemState, type SetupId,
} from './logic';
import { openScreen, performStep, type StepResult } from './native';
import { currentView, loadMemory, onOpenSetup, openSetup, refreshSetup, updateMemory, useSetup } from './store';

/*
 * Ecrãs da configuração: o assistente (um passo por ecrã), o Estado das autorizações nas Definições,
 * o aviso discreto do início e o botão Configurar das funções que precisam de uma autorização.
 */

const RESULT_TEXT: Record<StepResult, string | null> = {
  opened: null,
  granted: null,
  denied: 'O Android não deu a autorização. Pode tentar de novo ou saltar este passo.',
  blocked: 'O Android já não pergunta. Abrimos as informações da app: em Autorizações, permita e volte aqui.',
  unavailable: 'Este telefone não abriu o ecrã. Procure o NOTHING nas Definições do Android.',
};

/** Ecrã de telefone desenhado em ponto pequeno, com a linha onde tocar realçada. */
function MiniScreen({ step, n }: { step: GuideStep; n: number }) {
  const { theme } = useTheme();
  const dots = step.tap.startsWith('Três pontos');
  return (
    <View style={{ width: 150, gap: 8 }}>
      <View style={{ borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, padding: 12, height: 168, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T size={12} weight="700" numberOfLines={1} style={{ flex: 1 }}>{step.screen}</T>
          {dots && (
            <View style={{ gap: 2, padding: 4, borderRadius: 10, borderWidth: 1.5, borderColor: theme.accent }}>
              {[0, 1, 2].map((i) => <View key={i} style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: theme.ink }} />)}
            </View>
          )}
        </View>
        {[0, 1, 2, 3].map((i) => {
          const hit = !dots && i === 1;
          return (
            <View key={i} style={{ height: 24, borderRadius: 8, justifyContent: 'center', paddingHorizontal: 8, backgroundColor: hit ? theme.bg : 'transparent', borderWidth: hit ? 1.5 : 0, borderColor: theme.accent }}>
              {hit ? <T size={11} weight="600" numberOfLines={1}>{step.tap}</T> : <View style={{ height: 4, width: `${60 - i * 8}%` as `${number}%`, borderRadius: 2, backgroundColor: theme.line }} />}
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <T size={12} weight="700" style={{ color: theme.accent }}>{n}</T>
        <T size={12} style={{ flex: 1 }}>{dots ? step.tap : `${step.screen}: ${step.tap}`}{step.note ? `. ${step.note}` : ''}</T>
      </View>
    </View>
  );
}

function Guide({ steps }: { steps: GuideStep[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
      {steps.map((s, i) => <MiniScreen key={i} step={s} n={i + 1} />)}
    </ScrollView>
  );
}

function StateDot({ state }: { state: ItemState | undefined }) {
  const { theme } = useTheme();
  const on = state === 'ok';
  return <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: theme.muted }} />;
}

type WizardProps = { start: SetupId | null; auto: boolean; onClose: () => void };

/** Assistente de configuração: um passo por ecrã, detecta sozinho quando a pessoa volta com o passo feito. */
export function SetupWizard({ start, auto, onClose }: WizardProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { go } = useNav();
  const v = useSetup();
  // A lista fica fixa enquanto o assistente está aberto, para os passos não mudarem de lugar.
  const [steps] = useState<SetupId[]>(() => {
    const now = currentView();
    const list = wizardSteps(now.items, now.states, now.memory, auto, now.app);
    if (start && now.items.includes(start) && !list.includes(start)) return [start, ...list];
    return list;
  });
  const [index, setIndex] = useState(() => Math.max(0, start ? steps.indexOf(start) : 0));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const waiting = useRef<SetupId | null>(null);
  const id = steps[index] as SetupId | undefined;
  const state = id ? v.states[id] : undefined;
  const done = index >= steps.length;

  const next = useCallback(() => { setMsg(null); waiting.current = null; setIndex((i) => i + 1); }, []);
  const prev = useCallback(() => { setMsg(null); waiting.current = null; setIndex((i) => Math.max(0, i - 1)); }, []);

  // Botão voltar do telefone: passo anterior, ou fechar no primeiro.
  useEffect(() => {
    // Só quando o launcher está à frente: com uma app na sua tarefa própria, o voltar é dela (docs/APPS-REAIS.md).
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (!isFrontRoot(null)) return false; if (index > 0 && !done) prev(); else onClose(); return true; });
    return () => sub.remove();
  }, [index, done, prev, onClose]);

  // Ao voltar das definições: relê e, se o passo ficou feito, avança; se não, regista a tentativa.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !waiting.current) return;
      const tried = waiting.current;
      refreshSetup().then(() => {
        const st = currentView().states[tried];
        if (st !== 'ok') updateMemory((m) => markTried(m, tried)).catch(() => {});
      }).catch(() => {});
    });
    return () => sub.remove();
  }, []);

  // Passo feito (por qualquer caminho): mostra Pronto um instante e segue.
  const wasOk = useRef(false);
  useEffect(() => {
    if (!id) return;
    const ok = state === 'ok';
    if (ok && !wasOk.current && waiting.current) {
      const t = setTimeout(next, 700);
      wasOk.current = ok;
      return () => clearTimeout(t);
    }
    wasOk.current = ok;
  }, [id, state, next]);
  useEffect(() => { wasOk.current = false; }, [id]);

  const run = async (what: SetupId, screen?: 'tentar') => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      if (screen === 'tentar') {
        const target: SetupId = v.facts.accessibilityComponent ? 'acessibilidade' : 'acesso_notificacoes';
        waiting.current = target;
        if (!openScreen(target)) setMsg(RESULT_TEXT.unavailable);
        return;
      }
      waiting.current = what;
      const r = await performStep(what, v.facts, { go });
      if (r !== 'opened') waiting.current = r === 'granted' ? what : null;
      setMsg(RESULT_TEXT[r]);
      if (r === 'granted' || r === 'denied' || r === 'blocked') await refreshSetup();
    } finally {
      setBusy(false);
    }
  };

  const skip = () => {
    if (id && importanceOf(id, v.app) === 'opcional') updateMemory((m) => markSkipped(m, id)).catch(() => {});
    next();
  };
  const confirm = () => { if (!id) return; updateMemory((m) => markConfirmed(m, id)).then(() => { refreshSetup().catch(() => {}); next(); }).catch(() => {}); };

  const body = () => {
    if (done || !id) {
      const h = v.health;
      return (
        <View style={{ gap: 16 }}>
          <Dot size={32}>{h.missing.length ? 'Quase pronto' : 'Tudo pronto'}</Dot>
          <T muted>{`${h.ready} de ${h.total} prontas.`}</T>
          <T>{h.missing.length
            ? `Falta ${h.missing.map((x) => ITEMS[x].title.toLowerCase()).join(', ')}. Pode acabar quando quiser em Definições, Estado das autorizações.`
            : 'O NOTHING tem o que precisa deste telefone.'}</T>
          <Button kind="accent" label="Começar" onPress={onClose} />
        </View>
      );
    }
    const def = ITEMS[id];
    const opt = importanceOf(id, v.app) === 'opcional';
    const hints = deviceHints(id, v.facts);
    const restricted = id === 'definicoes_restritas';
    const triedService = v.memory.tried.includes('acessibilidade') || v.memory.tried.includes('acesso_notificacoes') || v.status?.restricted === 'restricted';
    return (
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <StateDot state={state} />
          <T size={13} muted>{state ? stateLabel(state) : 'A ler'}{opt ? ', opcional' : ''}</T>
        </View>
        <Dot size={30} accessibilityRole="header">{def.title}</Dot>
        <T>{def.reason}</T>
        {restricted && <Guide steps={restrictedGuide(v.facts)} />}
        {id === 'acessibilidade' && v.facts.sideloaded && v.facts.sdk >= 33 && state !== 'ok' && (
          <T size={13} muted>Se o Android disser que é uma definição restrita, volte aqui: o passo anterior mostra onde a permitir.</T>
        )}
        {hints.map((h) => <T key={h} size={14} muted>{h}</T>)}
        {msg && <T size={14} style={{ color: theme.accent }}>{msg}</T>}
        <View style={{ gap: 12, marginTop: 4 }}>
          {state === 'ok' ? (
            <Button kind="accent" label="Seguinte" onPress={next} />
          ) : restricted ? (
            <>
              {triedService
                ? <Button kind="accent" label={def.action} disabled={busy} onPress={() => run(id)} />
                : <Button kind="accent" label={v.facts.accessibilityComponent ? 'Tentar ligar em Acessibilidade' : 'Tentar ligar em Acesso às notificações'} disabled={busy} onPress={() => run(id, 'tentar')} />}
              {!triedService && <Button kind="ghost" label={def.action} disabled={busy} onPress={() => run(id)} />}
              {v.facts.autoBlockerHint && <Button kind="ghost" label="Abrir Segurança e privacidade" onPress={() => { openScreen('bloqueio_automatico'); }} />}
              <Button kind="ghost" label="Já permiti" onPress={confirm} />
            </>
          ) : (
            <>
              <Button kind="accent" label={def.action} disabled={busy} onPress={() => run(id)} />
              {state === 'confirmar' && <Button kind="ghost" label="Já está feito" onPress={confirm} />}
            </>
          )}
          {state !== 'ok' && <Button kind="ghost" label={opt ? 'Saltar' : 'Agora não'} onPress={skip} />}
        </View>
      </View>
    );
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
      <View style={{ paddingHorizontal: 24, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T size={13} muted>{done ? 'Configurar o NOTHING' : `Passo ${index + 1} de ${steps.length}`}</T>
          <Button kind="ghost" label="Fechar" onPress={onClose} style={{ minHeight: 36, paddingHorizontal: 16 }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden>
          {steps.map((s, i) => (
            <View key={s} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i < index || v.states[s] === 'ok' ? theme.accent : theme.line }} />
          ))}
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 28, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        {body()}
      </ScrollView>
    </View>
  );
}

/**
 * Camada global do assistente: abre sozinho na primeira vez (ou depois de uma actualização com passos novos)
 * e sempre que uma função pede um passo com openSetup. Usada pelo launcher e pelas apps autónomas.
 */
export function SetupHost() {
  const v = useSetup();
  const [open, setOpen] = useState<{ start: SetupId | null; auto: boolean; at: number } | null>(null);
  // Relê o telefone antes de abrir: a lista de passos do assistente fica fixa a partir desse momento.
  useEffect(() => onOpenSetup((r) => { refreshSetup().catch(() => {}).finally(() => setOpen({ start: r.step, auto: false, at: r.at })); }), []);
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current || !v.ready) return;
    checked.current = true;
    let t: ReturnType<typeof setTimeout> | null = null;
    loadMemory().then(() => {
      const now = currentView();
      if (shouldAutoRun(now.items, now.states, now.memory, now.app)) {
        // Depois da abertura animada do NOTHING.
        t = setTimeout(() => setOpen((o) => o ?? { start: null, auto: true, at: Date.now() }), 1700);
      } else if (!now.memory.done || now.items.some((x) => !now.memory.seen.includes(x))) {
        updateMemory((m) => finishMemory(m, now.items)).catch(() => {});
      }
    }).catch(() => {});
    return () => { if (t) clearTimeout(t); };
  }, [v.ready]);
  const close = useCallback(() => {
    const items = currentView().items;
    updateMemory((m) => finishMemory(m, items)).catch(() => {});
    setOpen(null);
  }, []);
  if (!open) return null;
  return <SetupWizard key={open.at} start={open.start} auto={open.auto} onClose={close} />;
}

/** Botão Configurar: abre o assistente no passo certo, em vez de mostrar um erro. */
export function ConfigureButton({ id, label = 'Configurar', kind = 'accent', style }: { id: SetupId; label?: string; kind?: 'solid' | 'ghost' | 'accent'; style?: StyleProp<ViewStyle> }) {
  // Sem o assistente montado (não devia acontecer): abre o ecrã do passo, ou as informações da app.
  const fallback = () => { openScreen(SCREEN_OF[id] ?? 'app'); };
  return <Button kind={kind} label={label} style={style} onPress={() => { if (!openSetup(id)) fallback(); }} />;
}

const SCREEN_OF: Partial<Record<SetupId, SetupScreen>> = {
  ecra_inicial: 'ecra_inicial', notificacoes: 'notificacoes', definicoes_restritas: 'definicoes_restritas', acesso_notificacoes: 'acesso_notificacoes',
  acessibilidade: 'acessibilidade', bateria: 'bateria', arranque: 'arranque', utilizacao: 'utilizacao', alarmes: 'alarmes', instalar_apps: 'instalar_apps',
};

/** Estado das autorizações: x de y prontas, cada passo com o estado e um botão. Para as Definições. */
export function SetupStatusSection({ title = 'Estado das autorizações' }: { title?: string | null }) {
  const v = useSetup();
  const { theme } = useTheme();
  // Fora do Android só o ecrã próprio das Definições do launcher explica porquê; as apps autónomas não mostram nada.
  if (!v.facts.android) return v.ready && title === null ? <T muted>Disponível na app instalada no Android.</T> : null;
  if (!v.ready) return <T muted>A ler as autorizações do telefone.</T>;
  if (v.items.length === 0) return null;
  const h = v.health;
  return (
    <>
      {title && <SectionTitle>{title}</SectionTitle>}
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Dot size={34} color={h.missing.length ? theme.ink : theme.accent}>{`${h.ready}/${h.total}`}</Dot>
          <T muted>{h.missing.length ? `${h.ready} de ${h.total} prontas` : 'Todas prontas'}</T>
        </View>
        {h.missingEssential.length > 0 && (
          <T size={14}>{`Essencial por fazer: ${h.missingEssential.map((x) => ITEMS[x].title.toLowerCase()).join(', ')}.`}</T>
        )}
        {h.missing.length > 0 && <Button kind="accent" label="Configurar o que falta" onPress={() => openSetup(null)} />}
      </Card>
      <View>
        {v.items.map((id) => {
          const s = v.states[id];
          const opt = importanceOf(id, v.app) === 'opcional';
          return (
            <Row key={id} title={ITEMS[id].title}
              subtitle={s === 'ok' ? 'Pronto' : `${stateLabel(s ?? 'falta')}${opt ? ', opcional' : ''}. ${ITEMS[id].reason}`}
              left={<StateDot state={s} />}
              right={s === 'ok' ? undefined : <Button kind="ghost" label="Configurar" onPress={() => openSetup(id)} style={{ minHeight: 36, paddingHorizontal: 16 }} />}
              onPress={() => openSetup(id)} />
          );
        })}
      </View>
      {v.installer && (
        <T size={12} muted>{v.facts.sideloaded
          ? `Instalado fora de uma loja${v.installer.label ? `, por ${v.installer.label}` : ''}. No Android 13 ou superior, o Android pede que permita as definições restritas.`
          : `Instalado por ${v.installer.label ?? v.installer.pkg ?? 'uma loja'}.`}</T>
      )}
      {!!v.device && <T size={12} muted>{v.device}.</T>}
    </>
  );
}

/** Aviso discreto no início, só quando falta algo essencial; dispensado, volta passados 7 dias. */
export function SetupBanner() {
  const v = useSetup();
  const missing = v.health.missingEssential;
  const show = useMemo(() => v.ready && bannerVisible(v.health, v.memory), [v.ready, v.health, v.memory]);
  if (!show) return null;
  const names = missing.map((x) => ITEMS[x].title.toLowerCase());
  return (
    <Card>
      <T weight="600">Falta configurar</T>
      <T size={14} muted style={{ marginTop: 4 }}>{`${names.join(', ')}. Sem isto, parte do NOTHING não funciona.`}</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <View style={{ flex: 1 }}><Button kind="accent" label="Configurar" onPress={() => openSetup(missing[0] ?? null)} /></View>
        <View style={{ flex: 1 }}><Button kind="ghost" label="Agora não" onPress={() => { updateMemory((m) => ({ ...m, bannerDismissedAt: Date.now() })).catch(() => {}); }} /></View>
      </View>
    </Card>
  );
}

/**
 * Cartão para uma função sem a autorização de que precisa: diz porquê numa linha e oferece Configurar.
 * Devolve null quando o passo está feito ou não existe neste telefone.
 */
export function NeedsSetup({ id, why }: { id: SetupId; why?: string }) {
  const v = useSetup();
  if (!v.ready || !v.items.includes(id) || v.states[id] === 'ok') return null;
  return (
    <Card style={{ gap: 8 }}>
      <T weight="600">{ITEMS[id].title}</T>
      <T size={14} muted>{why ?? ITEMS[id].reason}</T>
      <ConfigureButton id={id} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

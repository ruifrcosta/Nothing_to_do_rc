import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { afterIdle } from '@nothing/ui/progressive';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { getModule, getModules } from '@nothing/core/registry';
import { usePlayerState } from '@nothing/core/player';
import { habitsNow, nextApps, onLearnChange } from '@nothing/core/learn';
import { listTools, onToolsChange } from '@nothing/services/agente/tools';
import { configOf, getCards, getConfigs, onProactiveChange, type AgentCard } from '@nothing/services/agente/proactivos';
import { PROACTIVE } from '../agentes/definicoes';
import { getInsights } from '@nothing/services/dados/insights';
import { todayISO } from '@nothing/services/productivity/shared';
import { getFasting } from '@nothing/app-saude/fasting/store';
import { getTasks } from '@nothing/app-tarefas/store';
import { readEvents } from '@nothing/app-agenda';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { actionWeights, candidateActions, emptySignals, glyphState, rankActions, snoozed, type HomeSignals, type NextAction } from '../agentico/contexto';
import { homeCards } from '../agentico/organizar';
import { dismissCard, getDismissedCards, openAgentPanel, recordActionFb, useActionFb, useAgentBusy } from '../agentico/store';
import { controlPoll, mediaPoll, usePoller } from './ecra/base';
import { tLauncher } from '../i18n';
import { formatTime } from '@nothing/core/i18n';

/*
 * O FDAIE no ecrã inicial: os sinais do momento (lidos depois de o início aparecer, nunca no primeiro desenho),
 * a fila de acções seguintes e os cartões dos agentes automáticos. Tocar numa acção corre a ferramenta no painel
 * do agente, com as regras de segurança; tocar sem largar dispensa-a por umas horas.
 */

const REFRESH_MS = 120000;

type Slow = Omit<HomeSignals, 'battery' | 'charging' | 'music'>;

// Leitura partilhada por todas as peças (início, painel do agente): uma só ida às fontes a cada 30 segundos no máximo.
let slowCache: Slow | null = null;
let slowAt = 0;
let slowBusy: Promise<void> | null = null;
const slowSubs = new Set<(s: Slow) => void>();

async function readSlow(force = false): Promise<void> {
  if (slowBusy) return slowBusy;
  if (!force && slowCache && Date.now() - slowAt < 30000) return;
  slowBusy = (async () => {
    const now = Date.now();
    const [fast, inbox, tasks, events, ins, next] = await Promise.all([
      getFasting().catch(() => null),
      // As Conversas carregam só aqui, depois de o início aparecer (ligação em tempo real fora do arranque).
      (require('@nothing/app-chat/backend') as typeof import('@nothing/app-chat/backend')).cachedInbox().catch(() => []),
      getTasks().catch(() => null),
      readEvents(2).catch(() => null),
      getInsights().catch(() => null),
      nextApps(4).catch(() => []),
    ]);
    const today = todayISO();
    const ev = events?.events?.find((x) => !x.allDay && x.start.getTime() > now - 5 * 60000 && x.start.toDateString() === new Date(now).toDateString());
    const amanha = new Date(now + 86400000).toDateString();
    const evAmanha = events?.events?.find((x) => !x.allDay && x.start.toDateString() === amanha);
    const top = ins?.list?.[0];
    slowCache = {
      now,
      fast: fast?.active ? { active: true, hours: (now - fast.active.start) / 3600000, goalHours: fast.active.targetH || null } : null,
      unread: (Array.isArray(inbox) ? inbox : []).filter((c) => !c.blocked).reduce((sum, c) => sum + (Number(c.unread) || 0), 0),
      tasksToday: (tasks?.tasks ?? []).filter((t) => !t.done && !!t.due && t.due <= today).length,
      overdue: (tasks?.tasks ?? []).filter((t) => !t.done && !!t.due && t.due < today).length,
      tomorrow: evAmanha ? { title: evAmanha.title, minute: evAmanha.start.getHours() * 60 + evAmanha.start.getMinutes() } : null,
      event: ev ? { title: ev.title, minutes: Math.round((ev.start.getTime() - now) / 60000), location: ev.location || null } : null,
      // O tipo de lugar (casa, trabalho) ainda não é lido: precisa de lugares guardados pela pessoa.
      place: null,
      insight: top ? { id: top.id, text: top.title || top.text, open: { module: 'dados', screen: 'metrica', params: { id: top.metricIds[0], outra: top.metricIds[1] ?? null } } } : null,
      habits: habitsNow(now),
      nextApps: next.filter((p) => !p.id.startsWith('app:')).map((p) => ({ id: p.id, label: getModule(p.id)?.title ?? '' })).filter((a) => !!a.label),
    };
    slowAt = now;
    slowSubs.forEach((f) => f(slowCache!));
  })();
  try { await slowBusy; } finally { slowBusy = null; }
}

/** Sinais do momento para as sugestões e para o anel de pontos. */
export function useHomeSignals(): HomeSignals {
  const control = usePoller(controlPoll);
  const media = usePoller(mediaPoll);
  const player = usePlayerState();
  const [slow, setSlow] = useState<Slow>(() => {
    if (slowCache) return slowCache;
    const e = emptySignals(Date.now());
    return { now: e.now, fast: null, unread: 0, tasksToday: 0, event: null, place: null, insight: null, habits: {}, nextApps: [] };
  });

  useEffect(() => {
    slowSubs.add(setSlow);
    // Depois de o início aparecer e o fio de JavaScript ficar livre: não atrasa o arranque.
    const cancel = afterIdle(() => { readSlow().catch(() => {}); }, 1200);
    const i = setInterval(() => { if (AppState.currentState === 'active') readSlow(true).catch(() => {}); }, REFRESH_MS);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') readSlow().catch(() => {}); });
    const off = onLearnChange(() => { readSlow().catch(() => {}); });
    return () => { slowSubs.delete(setSlow); cancel(); clearInterval(i); sub.remove(); off(); };
  }, []);

  return useMemo(() => ({
    ...slow,
    battery: typeof control?.battery === 'number' ? control.battery : null,
    charging: !!control?.charging,
    music: { playing: !!player.playing || !!(media?.playing), title: player.track?.title ?? media?.title ?? null },
  }), [slow, control?.battery, control?.charging, player.playing, player.track?.title, media?.playing, media?.title]);
}

/** Estado do anel de pontos a partir dos sinais e do agente. */
export function useGlyph(s: HomeSignals) {
  const busy = useAgentBusy();
  return useMemo(() => glyphState({ agentBusy: busy, charging: s.charging, battery: s.battery, musicPlaying: !!s.music?.playing, fast: s.fast }), [busy, s.charging, s.battery, s.music?.playing, s.fast]);
}

function useToolsVersion() {
  const [v, setV] = useState(0);
  useEffect(() => onToolsChange(() => setV((x) => x + 1)), []);
  return v;
}

/** De 3 a 5 acções para agora, ordenadas pelo momento e pelo que a pessoa tocou ou dispensou. */
export function useNextActions(s: HomeSignals, limit = 5): NextAction[] {
  const fb = useActionFb();
  const tv = useToolsVersion();
  return useMemo(() => {
    const now = Date.now();
    const tools = listTools().map((t) => ({ name: t.name, app: t.app, risk: t.risk, internal: t.internal }));
    const list = candidateActions(s, tools, getModules().map((m) => m.id));
    return rankActions(list, actionWeights(fb, now), snoozed(fb, now), { limit });
  }, [s, fb, tv, limit]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Corre uma acção seguinte: ferramenta no painel do agente, ou o ecrã indicado. */
export function useRunAction() {
  const { go } = useNav();
  return useCallback((a: NextAction) => {
    tap('light');
    if (a.tool) { openAgentPanel({ kind: 'passo', tool: a.tool, args: a.args ?? {}, label: a.label, feedbackId: a.id }); return; }
    if (a.open) {
      recordActionFb(a.id, 'toque').catch(() => {});
      try { go(a.open.module, a.open.screen ?? 'index', a.open.params ?? {}); } catch {}
    }
  }, [go]);
}

/**
 * Acções seguintes, em pílulas de traço fino. Toque sem largar para dispensar durante umas horas.
 * Ficam todas à vista, em até duas linhas: a fila que rolava cortava a terceira pílula na beira do ecrã e
 * parecia um erro. Num telefone mostram-se no máximo quatro.
 */
export const NextActionsRow = memo(function NextActionsRow({ actions, compact }: { actions: NextAction[]; compact?: boolean }) {
  const { theme } = useTheme();
  const run = useRunAction();
  const { width } = useWindowDimensions();
  const shown = actions.slice(0, width < 600 ? 4 : 5);
  if (!shown.length) return null;
  return (
    <View accessibilityLabel={tLauncher('accoes.accoes_sugeridas_agora')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {shown.map((a, i) => (
          <Pressable key={a.id} onPress={() => run(a)}
            onLongPress={() => { tap('warn'); recordActionFb(a.id, 'dispensa').catch(() => {}); }} delayLongPress={450}
            accessibilityRole="button" accessibilityLabel={a.label} accessibilityHint={tLauncher('accoes.toque_sem_largar_esconder', { reason: a.reason })}
            style={({ pressed }) => ({
              minHeight: 44, paddingHorizontal: compact ? 14 : 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 8,
              backgroundColor: i === 0 ? theme.invert : theme.card, borderWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line,
              opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
            })}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: a.risk === 'write' ? theme.accent : i === 0 ? theme.onInvert : theme.ink, opacity: a.open ? 0.4 : 1 }} />
            <T size={14} weight="600" numberOfLines={1} style={{ color: i === 0 ? theme.onInvert : theme.ink, maxWidth: width - 100 }}>{a.label}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
});

/** Cartões dos agentes automáticos que a pessoa ligou: pilha compacta, o mais recente por cima. */
export function AgentCardStack() {
  const { theme } = useTheme();
  const [cards, setCards] = useState<AgentCard[]>([]);
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => {
    const [all, gone, cfgs] = await Promise.all([getCards().catch(() => [] as AgentCard[]), getDismissedCards().catch(() => [] as string[]), getConfigs().catch(() => ({}))]);
    // Só os agentes ligados agora: desligar um agente tira os seus cartões do início.
    const enabled = new Set(PROACTIVE.filter((d) => configOf(cfgs, d.id, d.schedule).on).map((d) => d.id));
    setCards(homeCards(all, gone, Date.now(), { maxAgeHours: 12, limit: 3, enabled }));
  }, []);
  useEffect(() => {
    const cancel = afterIdle(() => { load().catch(() => {}); }, 1500);
    const off = onProactiveChange(() => { load().catch(() => {}); });
    return () => { cancel(); off(); };
  }, [load]);
  if (!cards.length) return null;
  const shown = open ? cards : cards.slice(0, 1);
  const dismiss = (c: AgentCard) => { tap('light'); setCards((l) => l.filter((x) => x.id !== c.id)); dismissCard(c.id).catch(() => {}); };
  return (
    <View style={{ gap: 8 }}>
      {shown.map((c, i) => (
        <View key={c.id} style={{ borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
            <T size={12} muted style={{ flex: 1 }} numberOfLines={1}>{`${c.title}, ${formatTime(new Date(c.at))}`}</T>
            {!open && cards.length > 1 && i === 0 && (
              <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={tLauncher('accoes.ver_cartoes', { cardsLength: cards.length })} hitSlop={8} style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
                <Dot size={14} color={theme.muted}>{`+${cards.length - 1}`}</Dot>
              </Pressable>
            )}
            <Pressable onPress={() => dismiss(c)} accessibilityRole="button" accessibilityLabel={tLauncher('accoes.dispensar_este_cartao')} hitSlop={8} style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
              <View style={{ width: 12, height: 12 }}>
                <View style={{ position: 'absolute', top: 5.4, width: 12, height: 1.2, backgroundColor: theme.muted, transform: [{ rotate: '45deg' }] }} />
                <View style={{ position: 'absolute', top: 5.4, width: 12, height: 1.2, backgroundColor: theme.muted, transform: [{ rotate: '-45deg' }] }} />
              </View>
            </Pressable>
          </View>
          <T size={14} numberOfLines={open ? 6 : 3} style={{ lineHeight: 20 }}>{c.text}</T>
          {c.outside && <T size={12} muted>{tLauncher('accoes.texto_fontes_externas_mostrado')}</T>}
          {c.suggestions.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
              {c.suggestions.slice(0, 2).map((s, k) => (
                <Pressable key={`${s.tool}-${k}`} onPress={() => { tap('light'); openAgentPanel({ kind: 'passo', tool: s.tool, args: s.args, label: s.label }); }}
                  accessibilityRole="button" accessibilityLabel={s.label}
                  style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                  <T size={13} weight="600" numberOfLines={1}>{s.label}</T>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

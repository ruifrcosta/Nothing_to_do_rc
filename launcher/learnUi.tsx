import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Ponto, type InstalledApp } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { getModules, type ModuleDefinition } from '@nothing/core/registry';
import { openInstalled, useInstalledApps, usePrefs } from '@nothing/core/launcher';
import { usePlayerState } from '@nothing/core/player';
import { setLearning } from '@nothing/core/usage';
import { readEvents } from '@nothing/app-agenda';
import {
  clearLearning, confirmFact, contextSuggestions, daysPhrase, exportJson, feedbackList, forgetTarget, habitsNow,
  learnedFacts, minuteText, nextApps, onLearnChange, refreshPatterns, rejectFact, setKeepQueryText, setPatternStatus, stats,
  type LearnStats, type LearnedFact, type Pattern, type Suggestion,
} from '@nothing/core/learn';
import { deleteFact, editFact, memory, removeLearned, acceptPattern, setMemory, type Fact } from './apps/assistant/agent';
import { AppIcon, useGridColumns } from './launcherUi';
import { PerfilSection } from './apps/assistant/PerfilSection';
import { forgetInterests, topInterests, useInterests } from '@nothing/services/ai';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, T, alerta, SwitchRow } from '@nothing/ui/componentes';
import { tLauncher } from './i18n';
import { formatDate } from '@nothing/core/i18n';

/*
 * Ecrãs e peças da aprendizagem do FDAIE: Próximas apps, Sugestões do FDAIE e o ecrã
 * "O que o FDAIE aprendeu" (ver, corrigir, apagar, pausar, exportar). Tudo fica no telefone.
 */

// ---- nomes

/** Nome de uma app ("app:pacote") ou módulo para mostrar. */
export function nameOf(id: string, apps: InstalledApp[]): string | null {
  if (id.startsWith('app:')) return apps.find((a) => a.package === id.slice(4))?.label ?? null;
  return getModules().find((m) => m.id === id)?.title ?? null;
}

/** Nome do que um padrão faz: a app ou o comando. */
export function labelFor(p: Pick<Pattern, 'kind' | 'target'>, apps: InstalledApp[]): string | null {
  return p.kind === 'open' ? nameOf(p.target, apps) : p.target;
}

/** Abre o mapa no local de um evento: primeiro resultado da pesquisa dos Mapas, ou a pesquisa global. */
export async function openMapFor(place: string, go: (m: string | null, s?: string, p?: Record<string, unknown>) => void) {
  const maps = getModules().find((m) => m.id === 'maps');
  try {
    const r = maps?.search ? await maps.search(place) : [];
    if (r[0]) { go(r[0].moduleId, r[0].screen, r[0].params ?? {}); return; }
  } catch {}
  go(null, 'search', { q: place });
}

// ---- sugestões do FDAIE

/** Sugestões que mudam com o contexto: hora, música a tocar, carregador e o próximo evento com local. */
export function useFdaieSuggestions(n = 4): Suggestion[] {
  const player = usePlayerState();
  const [list, setList] = useState<Suggestion[]>([]);
  const playing = !!player.playing;
  const compute = useCallback(async () => {
    let charging = false;
    let mediaActive = playing;
    try { charging = !!Ponto?.controlState().charging; } catch {}
    try { const m = Ponto?.media(); if (m?.active && m.playing) mediaActive = true; } catch {}
    let event: { title: string; location?: string; minutes: number } | null = null;
    try {
      const r = await readEvents(1);
      const now = Date.now();
      const e = r.events.find((x) => !x.allDay && x.start.getTime() > now && x.location);
      if (e) event = { title: e.title, location: e.location, minutes: Math.round((e.start.getTime() - now) / 60000) };
    } catch {}
    setList(contextSuggestions({ hour: new Date().getHours(), charging, headphones: null, mediaActive, event, feedback: feedbackList(), habits: habitsNow() }, n));
  }, [playing, n]);
  useEffect(() => {
    compute().catch(() => {});
    const i = setInterval(() => { compute().catch(() => {}); }, 60000);
    const off = onLearnChange(() => { compute().catch(() => {}); });
    return () => { clearInterval(i); off(); };
  }, [compute]);
  return list;
}

/** Fila de botões com as sugestões do FDAIE (abre o FDAIE com o pedido, ou o mapa). */
export function FdaieChips({ n = 4 }: { n?: number }) {
  const { go } = useNav();
  const list = useFdaieSuggestions(n);
  if (!list.length) return null;
  return (
    <Chips>
      {list.map((s) => (
        <Chip key={s.id} label={s.label} onPress={() => { if (s.map) openMapFor(s.map, go).catch(() => {}); else go('assistant', 'index', { q: s.say ?? s.label, from: `chip:${s.id}` }); }} />
      ))}
    </Chips>
  );
}

// ---- próximas apps

type Openable = { key: string; label: string; app?: InstalledApp; module?: ModuleDefinition };

/**
 * "Próximas apps": as quatro que a pessoa costuma abrir a esta hora e depois da última.
 * Na gaveta recebe as entradas e a função de abrir da própria gaveta; noutros sítios usa as apps instaladas.
 */
export function NextApps({ entries, onOpen, refreshKey, title = tLauncher('aprender.proximas_apps') }: { entries?: Openable[]; onOpen?: (e: Openable) => void; refreshKey?: unknown; title?: string }) {
  const { go } = useNav();
  const { apps } = useInstalledApps();
  const prefs = usePrefs();
  const { cols, cell, icon, labels } = useGridColumns();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    const run = () => nextApps(10).then((p) => { if (alive) setIds(p.map((x) => x.id)); }).catch(() => {});
    run();
    const off = onLearnChange(run);
    return () => { alive = false; off(); };
  }, [refreshKey]);
  const hidden = new Set(prefs.hidden);
  const items: Openable[] = [];
  for (const id of ids) {
    let e: Openable | undefined;
    if (entries) e = entries.find((x) => (id.startsWith('app:') ? x.app?.package === id.slice(4) && !x.key.startsWith('d:') : x.module?.id === id && !x.key.startsWith('d:')));
    else if (id.startsWith('app:')) { const a = apps.find((x) => x.package === id.slice(4)); if (a && !hidden.has(a.package)) e = { key: `a:${a.package}`, label: a.label, app: a }; }
    else { const m = getModules().find((x) => x.id === id); if (m && !hidden.has(`m:${m.id}`)) e = { key: `m:${m.id}`, label: m.title, module: m }; }
    if (e && !items.some((x) => x.key === e!.key)) items.push(e);
    if (items.length >= Math.min(4, cols)) break;
  }
  if (!items.length) return null;
  const open = (e: Openable) => {
    if (onOpen) return onOpen(e);
    if (e.app) openInstalled(e.app);
    else if (e.module) go(e.module.id);
  };
  return (
    <View accessibilityLabel={title}>
      <T size={13} muted>{title}</T>
      <View style={{ flexDirection: 'row', marginTop: 8, paddingBottom: 8 }}>
        {items.map((e) => (
          <AppIcon key={e.key} label={e.label} image={e.app?.icon} app={e.app ?? null} glyph={e.module?.glyph} moduleId={e.module?.id} accent={e.module?.id === 'assistant'}
            size={icon} width={cell} showLabel={labels} onPress={() => open(e)} />
        ))}
      </View>
    </View>
  );
}

/** Estado vazio da pesquisa: próximas apps e sugestões do FDAIE. */
export function LearnSearchEmpty() {
  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      <NextApps />
      <View style={{ gap: 8 }}>
        <T size={13} muted>{tLauncher('aprender.sugestoes_fdaie')}</T>
        <FdaieChips />
      </View>
    </View>
  );
}

/**
 * Widget do ecrã inicial "Próximas apps": a fila de apps previstas e, com espaço, as sugestões do FDAIE.
 * Recebe a altura disponível em pixels.
 */
export function LearnWidget({ height }: { height?: number }) {
  return (
    <View style={{ flex: 1, paddingHorizontal: 12, paddingTop: 12, gap: 8, justifyContent: 'center' }}>
      <NextApps title={tLauncher('aprender.proximas_apps')} />
      {(height ?? 0) > 170 && <FdaieChips n={3} />}
    </View>
  );
}

// ---- O que o FDAIE aprendeu

type Edit = { kind: 'fact' | 'pref'; id: string; text: string } | null;

export function LearnedScreen() {
  const { theme } = useTheme();
  const { apps } = useInstalledApps();
  const [facts, setFacts] = useState<Fact[]>([]);
  const [prefsL, setPrefsL] = useState<LearnedFact[]>([]);
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [st, setSt] = useState<LearnStats | null>(null);
  const [edit, setEdit] = useState<Edit>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const appsRef = React.useRef(apps);
  appsRef.current = apps;

  const refresh = useCallback(async () => {
    try {
      const names = (id: string) => nameOf(id, appsRef.current);
      const [f, p, pt, s] = await Promise.all([memory(), learnedFacts(names), refreshPatterns(), stats()]);
      setFacts(f); setPrefsL(p); setPatterns(pt.filter((x) => x.status !== 'recusado')); setSt(s);
    } catch {
      setMsg(tLauncher('aprender.nao_consegui_ler_foi'));
    }
    setLoading(false);
  }, []);
  useEffect(() => { refresh(); }, [refresh, apps.length]);

  const saveEdit = async () => {
    if (!edit) return;
    const t = edit.text.trim();
    if (!t) { setEdit(null); return; }
    if (edit.kind === 'fact') await editFact(edit.id, t);
    else await confirmFact(edit.id, t);
    setEdit(null);
    setMsg(tLauncher('aprender.corrigido'));
    refresh();
  };

  const doExport = async () => {
    try {
      const json = await exportJson({ factos: await memory() });
      const path = `${FileSystem.documentDirectory ?? ''}fdaie-aprendizagem.json`;
      await FileSystem.writeAsStringAsync(path, json);
      setMsg(tLauncher('aprender.exportado_ficheiro_fdaie_aprendizagem'));
    } catch {
      setMsg(tLauncher('aprender.nao_consegui_gravar_ficheiro'));
    }
  };
  const doShare = async () => {
    try { await Share.share({ message: await exportJson({ factos: await memory() }) }); } catch {}
  };

  const eraseAll = () => alerta(
    tLauncher('aprender.apagar_tudo_fdaie_aprendeu'),
    tLauncher('aprender.apaga_factos_lhe_disse'),
    [{ text: tLauncher('aprender.cancelar'), style: 'cancel' }, {
      text: tLauncher('aprender.apagar'), style: 'destructive', onPress: async () => {
        for (const p of patterns.filter((x) => x.status === 'aceite')) await removeLearned(p.id).catch(() => {});
        await clearLearning(false);
        await setMemory([]);
        setMsg(tLauncher('aprender.apagado_fdaie_comeca_aprender'));
        refresh();
      },
    }],
  );

  if (loading) return <Screen title={tLauncher('aprender.fdaie_aprendeu')}><Loading label={tLauncher('aprender.ler_foi_aprendido')} /></Screen>;
  const learning = st ? !st.paused : true;
  const since = st?.since ? formatDate(new Date(st.since), { day: 'numeric', month: 'long' }) : null;
  const editor = (
    <View style={{ gap: 8, paddingVertical: 8 }}>
      <Field value={edit?.text ?? ''} onChangeText={(t) => setEdit((e) => (e ? { ...e, text: t } : e))} autoFocus accessibilityLabel={tLauncher('aprender.corrigir_texto')} maxLength={300} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="accent" label={tLauncher('aprender.guardar')} onPress={saveEdit} />
        <Button kind="ghost" label={tLauncher('aprender.cancelar')} onPress={() => setEdit(null)} />
      </View>
    </View>
  );
  const tag = (s: string) => <T size={12} muted style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>{s}</T>;

  return (
    <Screen title={tLauncher('aprender.fdaie_aprendeu')} subtitle={tLauncher('aprender.fica_so_neste_telefone')}>
      <Card>
        <Dot size={28}>{learning ? tLauncher('aprender.aprender') : tLauncher('aprender.pausa')}</Dot>
        <T size={14} muted style={{ marginTop: 8 }}>
          {tLauncher('aprender.fdaie_aprende_apps_abre', { v: st && st.events ? tLauncher('aprender.registos', { events: st.events, v: since ? ` desde ${since}` : '' }) : tLauncher('aprender.ainda_sem_registos') })}</T>
      </Card>
      <Chips>
        <Chip label={tLauncher('aprender.aprender_2')} active={learning} onPress={async () => { await setLearning(true); refresh(); }} />
        <Chip label={tLauncher('aprender.pausar')} active={!learning} onPress={async () => { await setLearning(false); refresh(); }} />
      </Chips>
      <SwitchRow title={tLauncher('aprender.guardar_texto_pesquisas')} subtitle={st?.keepQueryText ? tLauncher('aprender.texto_fica_telefone') : tLauncher('aprender.guarda_so_codigo_categoria')}
        value={!!st?.keepQueryText} onValueChange={async (v) => { await setKeepQueryText(v); refresh(); }} />

      <PerfilSection />
      <SectionTitle>{tLauncher('aprender.factos_me_disse')}</SectionTitle>
      {!facts.length ? <T size={14} muted>{tLauncher('aprender.nenhum_diga_exemplo_meu')}</T> : facts.map((f) => (
        edit?.kind === 'fact' && edit.id === f.id ? <View key={f.id}>{editor}</View> : (
          <Row key={f.id} title={f.text} subtitle={tLauncher('aprender.toque_corrigir_toque_sem')}
            onPress={() => setEdit({ kind: 'fact', id: f.id, text: f.text })}
            onLongPress={() => alerta(tLauncher('aprender.apagar_este_facto'), f.text, [{ text: tLauncher('aprender.cancelar'), style: 'cancel' }, { text: tLauncher('aprender.apagar'), style: 'destructive', onPress: async () => { await deleteFact(f.id); refresh(); } }])} />
        )
      ))}

      <SectionTitle>{tLauncher('aprender.preferencias')}</SectionTitle>
      {!prefsL.length ? <T size={14} muted>{tLauncher('aprender.ainda_nao_ha_uso')}</T> : prefsL.map((p) => (
        edit?.kind === 'pref' && edit.id === p.id ? <View key={p.id}>{editor}</View> : (
          <View key={p.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T style={{ flex: 1 }}>{p.text}</T>
              {tag(p.status === 'confirmado' ? 'confirmada' : 'inferida')}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {p.status !== 'confirmado' && <Button kind="ghost" label={tLauncher('aprender.confirmar')} onPress={async () => { await confirmFact(p.id); refresh(); }} />}
              <Button kind="ghost" label={tLauncher('aprender.corrigir')} onPress={() => setEdit({ kind: 'pref', id: p.id, text: p.text })} />
              <Button kind="ghost" label={tLauncher('aprender.apagar')} onPress={async () => { await rejectFact(p.id); refresh(); }} />
            </View>
          </View>
        )
      ))}

      <SectionTitle>{tLauncher('aprender.rotinas_aprendidas')}</SectionTitle>
      {!patterns.length ? <T size={14} muted>{tLauncher('aprender.quando_repetir_algo_quase')}</T> : patterns.map((p) => {
        const label = labelFor(p, apps) ?? tLauncher('aprender.app_removida_2');
        const what = p.kind === 'open' ? tLauncher('aprender.abrir', { label }) : tLauncher('aprender.pedir', { label });
        return (
          <View key={p.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <T>{what}</T>
                <T size={13} muted>{tLauncher('aprender.volta_visto_dias', { v: daysPhrase(p.days), v2: minuteText(p.minute), n: p.n })}</T>
              </View>
              {tag(p.status === 'aceite' ? 'ligada' : 'proposta')}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {p.status === 'aceite'
                ? <Button kind="ghost" label={tLauncher('aprender.desligar')} onPress={async () => { await removeLearned(p.id); refresh(); }} />
                : <>
                    <Button kind="accent" label={tLauncher('aprender.ligar')} onPress={async () => { await acceptPattern(p, label); setMsg(tLauncher('aprender.rotina_ligada_corre_sozinha')); refresh(); }} />
                    <Button kind="ghost" label={tLauncher('aprender.recusar')} onPress={async () => { await setPatternStatus(p.id, 'recusado'); refresh(); }} />
                  </>}
            </View>
          </View>
        );
      })}

      <InterestsSection />
      <SectionTitle>{tLauncher('aprender.uso_nos_ultimos_30')}</SectionTitle>
      {!st?.top.length ? <EmptyState title={tLauncher('aprender.ainda_sem_dados')} hint={tLauncher('aprender.use_telefone_normalmente_apps')} /> : st.top.map((t) => (
        <Row key={t.id} title={nameOf(t.id, apps) ?? tLauncher('aprender.app_removida')} subtitle={`${t.n} ${t.n === 1 ? 'abertura' : 'aberturas'}`}
          right={<T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('aprender.esquecer')}</T>}
          onPress={() => alerta(tLauncher('aprender.esquecer_esta_app'), tLauncher('aprender.fdaie_deixa_prever_sugerir'), [{ text: tLauncher('aprender.cancelar'), style: 'cancel' }, { text: tLauncher('aprender.esquecer'), style: 'destructive', onPress: async () => { await forgetTarget(t.id); refresh(); } }])} />
      ))}
      {!!st && (
        <T size={14} muted>
          {tLauncher('aprender.ao_fdaie_resposta_util', { searches: st.searches, v: st.searches === 1 ? 'pesquisa' : 'pesquisas', commandsTotal: st.commands.total, v2: st.commands.total === 1 ? 'pedido' : 'pedidos', ok: st.commands.ok })}
          {st.artists.length ? tLauncher('aprender.musica_mais_ouvida', { v: st.artists.map((a) => a.name).join(', ') }) : ''}
        </T>
      )}
      <T size={13} muted>{tLauncher('aprender.botoes_util_nao_util')}</T>

      <SectionTitle>{tLauncher('aprender.seus_dados')}</SectionTitle>
      <Row title={tLauncher('aprender.exportar_json')} subtitle={tLauncher('aprender.grava_ficheiro_pasta_app')} onPress={doExport} />
      <Row title={tLauncher('aprender.partilhar_exportacao')} subtitle={tLauncher('aprender.escolhe_onde_enviar_texto')} onPress={doShare} />
      <Row title={tLauncher('aprender.apagar_tudo')} destructive subtitle={tLauncher('aprender.factos_preferencias_rotinas_aprendidas')} onPress={eraseAll} />
      {msg && <T size={13} muted>{msg}</T>}
    </Screen>
  );
}

/** Temas que as apps aprenderam (Notícias, Estudo, Calorias), com esquecimento. Cada tema pode ser apagado. */
function InterestsSection() {
  const m = useInterests();
  const top = topInterests(m, 12);
  return (
    <>
      <SectionTitle>{tLauncher('aprender.temas_interesse')}</SectionTitle>
      {top.length ? (
        <>
          <T size={13} muted>{tLauncher('aprender.le_estuda_regista_nas')}</T>
          <Chips>{top.map((t) => <Chip key={t} label={t} onPress={() => { forgetInterests(undefined, t).catch(() => {}); }} />)}</Chips>
          <Button kind="ghost" label={tLauncher('aprender.esquecer_todos_temas')} onPress={() => alerta(tLauncher('aprender.esquecer_temas'), tLauncher('aprender.apps_deixam_usar_temas'), [
            { text: tLauncher('aprender.cancelar'), style: 'cancel' },
            { text: tLauncher('aprender.esquecer'), style: 'destructive', onPress: () => { forgetInterests().catch(() => {}); } },
          ])} />
        </>
      ) : (
        <T size={13} muted>{tLauncher('aprender.ainda_sem_temas_medida')}</T>
      )}
    </>
  );
}

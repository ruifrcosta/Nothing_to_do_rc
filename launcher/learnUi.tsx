import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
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
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, T } from '@nothing/ui/kit';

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
export function NextApps({ entries, onOpen, refreshKey, title = 'Próximas apps' }: { entries?: Openable[]; onOpen?: (e: Openable) => void; refreshKey?: unknown; title?: string }) {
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
      <View style={{ flexDirection: 'row', marginTop: 6, paddingBottom: 8 }}>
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
      <View style={{ gap: 6 }}>
        <T size={13} muted>Sugestões do FDAIE</T>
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
    <View style={{ flex: 1, paddingHorizontal: 12, paddingTop: 10, gap: 8, justifyContent: 'center' }}>
      <NextApps title="Próximas apps" />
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
      setMsg('Não consegui ler o que foi aprendido. Tente de novo.');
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
    setMsg('Corrigido.');
    refresh();
  };

  const doExport = async () => {
    try {
      const json = await exportJson({ factos: await memory() });
      const path = `${FileSystem.documentDirectory ?? ''}fdaie-aprendizagem.json`;
      await FileSystem.writeAsStringAsync(path, json);
      setMsg('Exportado para o ficheiro fdaie-aprendizagem.json, na pasta da app neste telefone.');
    } catch {
      setMsg('Não consegui gravar o ficheiro. Verifique o espaço livre e tente de novo.');
    }
  };
  const doShare = async () => {
    try { await Share.share({ message: await exportJson({ factos: await memory() }) }); } catch {}
  };

  const eraseAll = () => Alert.alert(
    'Apagar tudo o que o FDAIE aprendeu?',
    'Apaga os factos que lhe disse, as preferências, as rotinas aprendidas e o registo de utilização deste telefone. Não se pode desfazer.',
    [{ text: 'Cancelar', style: 'cancel' }, {
      text: 'Apagar', style: 'destructive', onPress: async () => {
        for (const p of patterns.filter((x) => x.status === 'aceite')) await removeLearned(p.id).catch(() => {});
        await clearLearning(false);
        await setMemory([]);
        setMsg('Apagado. O FDAIE começa a aprender do zero.');
        refresh();
      },
    }],
  );

  if (loading) return <Screen title="O que o FDAIE aprendeu"><Loading label="A ler o que foi aprendido" /></Screen>;
  const learning = st ? !st.paused : true;
  const since = st?.since ? new Date(st.since).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) : null;
  const editor = (
    <View style={{ gap: 8, paddingVertical: 8 }}>
      <Field value={edit?.text ?? ''} onChangeText={(t) => setEdit((e) => (e ? { ...e, text: t } : e))} autoFocus accessibilityLabel="Corrigir o texto" maxLength={300} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="accent" label="Guardar" onPress={saveEdit} />
        <Button kind="ghost" label="Cancelar" onPress={() => setEdit(null)} />
      </View>
    </View>
  );
  const tag = (s: string) => <T size={12} muted style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>{s}</T>;

  return (
    <Screen title="O que o FDAIE aprendeu" subtitle="Fica só neste telefone">
      <Card>
        <Dot size={28}>{learning ? 'A aprender' : 'Em pausa'}</Dot>
        <T size={14} muted style={{ marginTop: 6 }}>
          {st && st.events ? `${st.events} registos${since ? ` desde ${since}` : ''}. ` : 'Ainda sem registos. '}
          O FDAIE aprende com as apps que abre, as pesquisas, os pedidos e a música, para prever a próxima app e sugerir rotinas. Nada disto sai do telefone.
        </T>
      </Card>
      <Chips>
        <Chip label="Aprender" active={learning} onPress={async () => { await setLearning(true); refresh(); }} />
        <Chip label="Pausar" active={!learning} onPress={async () => { await setLearning(false); refresh(); }} />
      </Chips>
      <Row title="Guardar o texto das pesquisas" subtitle={st?.keepQueryText ? 'Ligado: o texto fica no telefone' : 'Desligado: guarda só um código e a categoria'}
        right={<T size={14} weight="600" style={{ color: st?.keepQueryText ? theme.accent : theme.muted }}>{st?.keepQueryText ? 'Ligado' : 'Desligado'}</T>}
        onPress={async () => { await setKeepQueryText(!st?.keepQueryText); refresh(); }} />

      <PerfilSection />
      <SectionTitle>Factos que me disse</SectionTitle>
      {!facts.length ? <T size={14} muted>Nenhum. Diga, por exemplo, "o meu ginásio é o Kilamba Fitness" ou "prefiro respostas curtas".</T> : facts.map((f) => (
        edit?.kind === 'fact' && edit.id === f.id ? <View key={f.id}>{editor}</View> : (
          <Row key={f.id} title={f.text} subtitle="Toque para corrigir, toque sem largar para apagar"
            onPress={() => setEdit({ kind: 'fact', id: f.id, text: f.text })}
            onLongPress={() => Alert.alert('Apagar este facto?', f.text, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: async () => { await deleteFact(f.id); refresh(); } }])} />
        )
      ))}

      <SectionTitle>Preferências</SectionTitle>
      {!prefsL.length ? <T size={14} muted>Ainda não há uso suficiente para deduzir preferências.</T> : prefsL.map((p) => (
        edit?.kind === 'pref' && edit.id === p.id ? <View key={p.id}>{editor}</View> : (
          <View key={p.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T style={{ flex: 1 }}>{p.text}</T>
              {tag(p.status === 'confirmado' ? 'confirmada' : 'inferida')}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {p.status !== 'confirmado' && <Button kind="ghost" label="Confirmar" onPress={async () => { await confirmFact(p.id); refresh(); }} />}
              <Button kind="ghost" label="Corrigir" onPress={() => setEdit({ kind: 'pref', id: p.id, text: p.text })} />
              <Button kind="ghost" label="Apagar" onPress={async () => { await rejectFact(p.id); refresh(); }} />
            </View>
          </View>
        )
      ))}

      <SectionTitle>Rotinas aprendidas</SectionTitle>
      {!patterns.length ? <T size={14} muted>Quando repetir algo quase todos os dias à mesma hora, o FDAIE propõe fazê-lo sozinho.</T> : patterns.map((p) => {
        const label = labelFor(p, apps) ?? 'app removida';
        const what = p.kind === 'open' ? `Abrir ${label}` : `Pedir "${label}"`;
        return (
          <View key={p.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <T>{what}</T>
                <T size={13} muted>{`${daysPhrase(p.days)}, por volta das ${minuteText(p.minute)}. Visto em ${p.n} dias.`}</T>
              </View>
              {tag(p.status === 'aceite' ? 'ligada' : 'proposta')}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {p.status === 'aceite'
                ? <Button kind="ghost" label="Desligar" onPress={async () => { await removeLearned(p.id); refresh(); }} />
                : <>
                    <Button kind="accent" label="Ligar" onPress={async () => { await acceptPattern(p, label); setMsg('Rotina ligada. Corre sozinha à hora, quando o NOTHING estiver no ecrã.'); refresh(); }} />
                    <Button kind="ghost" label="Recusar" onPress={async () => { await setPatternStatus(p.id, 'recusado'); refresh(); }} />
                  </>}
            </View>
          </View>
        );
      })}

      <InterestsSection />
      <SectionTitle>Uso nos últimos 30 dias</SectionTitle>
      {!st?.top.length ? <EmptyState title="Ainda sem dados" hint="Use o telefone normalmente: as apps que abre aparecem aqui." /> : st.top.map((t) => (
        <Row key={t.id} title={nameOf(t.id, apps) ?? 'App removida'} subtitle={`${t.n} ${t.n === 1 ? 'abertura' : 'aberturas'}`}
          right={<T size={14} weight="600" style={{ color: theme.accent }}>Esquecer</T>}
          onPress={() => Alert.alert('Esquecer esta app?', 'O FDAIE deixa de a prever e de a sugerir até voltar a usá-la.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Esquecer', style: 'destructive', onPress: async () => { await forgetTarget(t.id); refresh(); } }])} />
      ))}
      {!!st && (
        <T size={14} muted>
          {`${st.searches} ${st.searches === 1 ? 'pesquisa' : 'pesquisas'}. ${st.commands.total} ${st.commands.total === 1 ? 'pedido' : 'pedidos'} ao FDAIE, ${st.commands.ok} com resposta útil ou acção feita.`}
          {st.artists.length ? ` Música mais ouvida: ${st.artists.map((a) => a.name).join(', ')}.` : ''}
        </T>
      )}
      <T size={13} muted>Os botões Útil e Não útil nas respostas do FDAIE mudam as sugestões que aparecem e o tom das respostas.</T>

      <SectionTitle>Os seus dados</SectionTitle>
      <Row title="Exportar em JSON" subtitle="Grava um ficheiro na pasta da app, neste telefone" onPress={doExport} />
      <Row title="Partilhar a exportação" subtitle="Escolhe para onde enviar o texto" onPress={doShare} />
      <Row title="Apagar tudo" subtitle="Factos, preferências, rotinas aprendidas e registo" onPress={eraseAll} />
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
      <SectionTitle>Temas de interesse</SectionTitle>
      {top.length ? (
        <>
          <T size={13} muted>O que lê, estuda e regista nas apps NOTHING ajusta a ordem das notícias, os artigos sugeridos e os alimentos frequentes. O peso de cada tema cai para metade a cada três semanas sem uso. Toque num tema para o esquecer.</T>
          <Chips>{top.map((t) => <Chip key={t} label={t} onPress={() => { forgetInterests(undefined, t).catch(() => {}); }} />)}</Chips>
          <Button kind="ghost" label="Esquecer todos os temas" onPress={() => Alert.alert('Esquecer os temas?', 'As apps deixam de usar os temas aprendidos até voltar a usá-las.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Esquecer', style: 'destructive', onPress: () => { forgetInterests().catch(() => {}); } },
          ])} />
        </>
      ) : (
        <T size={13} muted>Ainda sem temas. À medida que lê notícias, estuda ou regista refeições, os temas aparecem aqui.</T>
      )}
    </>
  );
}

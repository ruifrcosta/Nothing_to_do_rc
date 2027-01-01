import React, { useEffect, useMemo, useState } from 'react';
import { Image, View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { getJson } from '@nothing/core/http';
import { chat, useLlm } from '@nothing/core/llm';
import { load, save } from '@nothing/core/storage';
import { useResource } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, Loading, Row, Screen, SearchField, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { Group, Labeled, Line, fmtDay, isoOf, uid } from '@nothing/services/productivity/shared';
import { displayName, pickExercise, quickLog, removeLoggedSet, useWorkout, type ExKind, type ExRef, type PickTarget } from '../store';
import { recordsFor } from '../logica/progressao';
import { EQUIP, MUSCULOS } from '../logica/tipos';
import { tTreino } from '../i18n';

// Base completa do free-exercise-db: mais de 800 exercícios com duas imagens cada, domínio público (The Unlicense).
// Nomes e instruções em inglês (com tradução no telefone pelo modelo, quando existe). O catálogo em português
// (catalogo.ts) é a primeira escolha; esta base serve para o que lá não está.
const DB = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main';
export type FreeEx = {
  id: string; name: string; level: string; equipment: string | null; category: string;
  primaryMuscles: string[]; secondaryMuscles: string[]; instructions: string[]; images: string[];
};

const NIVEL: Record<string, string> = { beginner: 'Iniciante', intermediate: 'Intermédio', expert: 'Avançado' };
const CATEGORIA: Record<string, string> = { strength: 'Força', stretching: 'Alongamento', plyometrics: 'Pliometria', strongman: 'Força atlética', powerlifting: 'Levantamento de potência', cardio: 'Cardio', 'olympic weightlifting': 'Halterofilismo olímpico' };
const CASA = new Set<string | null>(['body only', 'bands', 'dumbbell', 'kettlebells', 'exercise ball', 'foam roll', null]);

export const loadExercises = () => getJson<FreeEx[]>(`${DB}/dist/exercises.json`, { ttlMs: 30 * 86400000, timeoutMs: 30000 });
const img = (path: string) => `${DB}/exercises/${path}`;
const musc = (m: string) => MUSCULOS[m] ?? m;
const TIMED = /plank|hold|wall sit|hang|carry|farmer|isometric/i;
/** Referência guardada a partir de um exercício da base completa. */
export function refOf(e: FreeEx): ExRef {
  const kind: ExKind = e.category === 'cardio' ? 'cardio' : TIMED.test(e.name) ? 'tempo' : 'forca';
  return { id: e.id, name: e.name, muscles: e.primaryMuscles, secondary: e.secondaryMuscles, equipment: e.equipment, image: e.images[0] ?? null, kind };
}

/** Demonstração animada: alterna as duas posições do exercício. */
function Demo({ ex, size }: { ex: FreeEx; size: number }) {
  const { theme } = useTheme();
  const [f, setF] = useState(0);
  useEffect(() => {
    if (ex.images.length < 2) return;
    const t = setInterval(() => setF((x) => (x + 1) % ex.images.length), 900);
    return () => clearInterval(t);
  }, [ex.images.length]);
  if (!ex.images.length) return null;
  return <Image source={{ uri: img(ex.images[f]) }} style={{ width: size, height: size * 0.66, borderRadius: 20, backgroundColor: theme.card }} resizeMode="cover" accessibilityLabel={tTreino('ui_base.demonstracao', { v: displayName(ex) })} />;
}

const PAGE = 80;
const FAVS = 'workout:favs';

/** Favoritos da biblioteca (ids do free-exercise-db), guardados no telefone. */
function useFavs() {
  const [favs, setFavs] = useState<string[]>([]);
  useEffect(() => { load<string[]>(FAVS, []).then(setFavs); }, []);
  const toggle = (id: string) => {
    setFavs((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
      save(FAVS, next);
      return next;
    });
  };
  return { favs, toggle };
}

export function BaseCompleta({ params }: ScreenProps) {
  const { go, back } = useNav();
  const w = useWorkout();
  const pick: PickTarget | undefined = params.pick;
  const [muscle, setMuscle] = useRouteState<string>('muscle', params.muscle ?? '');
  const [onde, setOnde] = useRouteState<'todos' | 'casa' | 'ginasio'>('onde', 'todos');
  const [soFavs, setSoFavs] = useRouteState<boolean>('favs', false);
  const [q, setQ] = useRouteState<string>('q', '');
  const [limit, setLimit] = useState(PAGE);
  const { favs } = useFavs();
  const r = useResource({ load: loadExercises, cacheUrl: `${DB}/dist/exercises.json` });
  const needle = q.toLowerCase();
  const all = useMemo(() => (r.data ?? []).filter((e) =>
    (!soFavs || favs.includes(e.id)) &&
    (!muscle || e.primaryMuscles.includes(muscle)) &&
    (onde === 'todos' || (onde === 'casa' ? CASA.has(e.equipment) : !CASA.has(e.equipment))) &&
    (!needle || e.name.toLowerCase().includes(needle) || displayName(e).toLowerCase().includes(needle))), [r.data, muscle, onde, needle, soFavs, favs]);
  useEffect(() => { setLimit(PAGE); }, [muscle, onde, q, soFavs]);
  const list = all.slice(0, limit);
  const choose = (ex: ExRef) => {
    if (!pick) return;
    pickExercise(pick, ex);
    tap('success');
    back();
  };
  return (
    <Screen title={pick ? tTreino('ui_base.escolher_exercicio') : tTreino('ui_base.base_completa')} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {pick && <T size={13} muted>{pick.kind === 'session' ? tTreino('ui_base.toque_num_exercicio_acrescentar') : tTreino('ui_base.toque_num_exercicio_acrescentar_2')}</T>}
      <SearchField placeholder={tTreino('ui_base.procurar_exercicio')} value={q} onChangeText={setQ} onSubmit={setQ} />
      <Chips>
        <Chip label={tTreino('ui_base.todos')} active={onde === 'todos'} onPress={() => setOnde('todos')} />
        <Chip label={tTreino('ui_base.casa')} active={onde === 'casa'} onPress={() => setOnde('casa')} />
        <Chip label={tTreino('ui_base.ginasio')} active={onde === 'ginasio'} onPress={() => setOnde('ginasio')} />
        <Chip label={favs.length ? tTreino('ui_base.favoritos', { favsLength: favs.length }) : tTreino('ui_base.favoritos_2')} active={soFavs} onPress={() => setSoFavs(!soFavs)} />
      </Chips>
      <Chips>
        <Chip label={tTreino('ui_base.todos_musculos')} active={!muscle} onPress={() => setMuscle('')} />
        {Object.entries(MUSCULOS).map(([k, v]) => <Chip key={k} label={v} active={muscle === k} onPress={() => setMuscle(k)} />)}
      </Chips>
      <SectionTitle>{tTreino('ui_base.biblioteca')}</SectionTitle>
      {r.status === 'loading' && !r.data && <Loading label={tTreino('ui_base.carregar_biblioteca')} />}
      {r.status === 'error' && <ErrorState message={r.error ? tTreino('ui_base.verifique_ligacao_tente_novo', { error: r.error }) : tTreino('ui_base.nao_foi_possivel_carregar')} onRetry={r.reload} />}
      {r.data && all.length > 0 && <T size={13} muted>{all.length === 1 ? tTreino('ui_base.1_exercicio') : tTreino('ui_base.exercicios', { allLength: all.length })}</T>}
      {r.data && all.length === 0 && (soFavs && !favs.length
        ? <EmptyState title={tTreino('ui_base.ainda_sem_favoritos')} hint={tTreino('ui_base.abra_exercicio_toque_favorito')} action={{ get label() { return tTreino('ui_base.ver_todos'); }, onPress: () => setSoFavs(false) }} />
        : <EmptyState title={tTreino('ui_base.nenhum_exercicio_encontrado')} hint={tTreino('ui_base.experimente_outro_nome_ou')} action={{ get label() { return tTreino('ui_base.limpar_filtros'); }, onPress: () => { setQ(''); setMuscle(''); setOnde('todos'); setSoFavs(false); } }} />)}
      {list.map((e) => (
        <Row key={e.id} left={e.images[0] ? <Image source={{ uri: img(e.images[0]) }} style={{ width: 56, height: 40, borderRadius: 10 }} /> : undefined}
          title={favs.includes(e.id) ? tTreino('ui_base.favorito', { v: displayName(e) }) : displayName(e)} subtitle={[e.primaryMuscles.map(musc).join(', '), EQUIP[e.equipment ?? ''] ?? '', NIVEL[e.level] ?? ''].filter(Boolean).join(', ')}
          onPress={() => (pick ? choose(refOf(e)) : go('workout', 'livre', { ex: e }))} />
      ))}
      {all.length > list.length && <Button kind="ghost" label={tTreino('ui_base.mostrar_mais_restantes', { v: all.length - list.length })} onPress={() => setLimit(limit + PAGE)} />}
      <Attribution>{tTreino('ui_base.exercicios_imagens_free_exercise')}</Attribution>
    </Screen>
  );
}

type LegacySerie = { id?: string; at: string; reps: number; kg: number };

/** Instruções traduzidas no telefone com o modelo do FDAIE, guardadas para a próxima vez. */
function useTranslation(ex: FreeEx | undefined) {
  const llm = useLlm();
  const [pt, setPt] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = `workout:tr:${ex?.id ?? ''}`;
  useEffect(() => { if (ex) load<string[] | null>(key, null).then(setPt); }, [key, ex]);
  const run = async () => {
    if (!ex) return;
    setBusy(true); setErr(null);
    const out: string[] = [];
    try {
      for (const line of ex.instructions) {
        const t = await chat([
          { role: 'system', content: 'Traduz instruções de exercício físico para português de Portugal, com termos de ginásio correntes. Responde só com a tradução, sem comentários.' },
          { role: 'user', content: line },
        ]);
        out.push(t.trim());
        setPt([...out]);
      }
      save(key, out);
    } catch {
      setErr('A tradução falhou. Tente de novo dentro de instantes.');
      setPt(out.length ? out : null);
    } finally {
      setBusy(false);
    }
  };
  return { ready: llm.status === 'ready', pt, busy, err, run };
}

export function ExercicioLivre({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, go } = useNav();
  const { width } = useWindowDimensions();
  const w = useWorkout();
  const ex: FreeEx | undefined = params.ex;
  const [legacy, setLegacy] = useState<LegacySerie[]>([]);
  const [reps, setReps] = useState('10');
  const [kg, setKg] = useState('0');
  const [routinePick, setRoutinePick] = useState(false);
  const { favs, toggle } = useFavs();
  const tr = useTranslation(ex);
  const key = `workout:log:${ex?.id ?? ''}`;
  useEffect(() => { if (ex) load<LegacySerie[]>(key, []).then(setLegacy); }, [key, ex]);
  if (!ex) {
    return (
      <Screen title={tTreino('ui_base.exercicio')}>
        <EmptyState title={tTreino('ui_base.exercicio_nao_encontrado')} hint={tTreino('ui_base.volte_biblioteca_escolha_outro')} action={{ get label() { return tTreino('ui_base.voltar'); }, onPress: back }} />
      </Screen>
    );
  }
  const ref = refOf(ex);
  const records = recordsFor(ex.id, w.sessions);
  const logged = w.sessions.flatMap((s) => s.exercises.filter((e) => e.ex.id === ex.id).flatMap((e) => e.sets.map((st, i) => ({ s, e, st, i })))).reverse();
  const add = () => {
    const r = Math.max(0, parseInt(reps, 10) || 0);
    const k = Math.max(0, parseFloat(kg.replace(',', '.')) || 0);
    if (!r) { alerta(tTreino('ui_base.faltam_repeticoes'), tTreino('ui_base.escreva_quantas_repeticoes_fez')); return; }
    const pr = quickLog(ref, { reps: r, kg: k, seconds: 0, km: 0 });
    tap('success');
    if (pr) alerta(tTreino('ui_base.novo_recorde'), tTreino('ui_base.repeticoes', { v: displayName(ex), r, v2: k ? tTreino('ui_base.kg', { v: String(k).replace('.', ',') }) : '' }));
  };
  const fav = favs.includes(ex.id);
  const toSession = () => { pickExercise({ kind: 'session' }, ref); go('workout', 'agora'); };
  return (
    <Screen title={tTreino('ui_base.exercicio')}>
      <Demo ex={ex} size={Math.min(width - 40, 560)} />
      <Dot size={26}>{displayName(ex)}</Dot>
      {displayName(ex) !== ex.name && <T size={13} muted>{tTreino('ui_base.nome_original', { exName: ex.name })}</T>}
      <T muted>{[ex.primaryMuscles.map(musc).join(', '), EQUIP[ex.equipment ?? ''] ?? '', NIVEL[ex.level] ?? '', CATEGORIA[ex.category] ?? ''].filter(Boolean).join(', ')}</T>
      {!!ex.secondaryMuscles.length && <T size={13} muted>{tTreino('ui_base.tambem_trabalha', { v: ex.secondaryMuscles.map(musc).join(', ') })}</T>}
      <Button label={w.active ? tTreino('ui_base.juntar_ao_treino_curso') : tTreino('ui_base.comecar_treino_este')} onPress={toSession} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label={tTreino('ui_base.numa_rotina')} onPress={() => (w.routines.length ? setRoutinePick(true) : alerta(tTreino('ui_base.sem_rotinas'), tTreino('ui_base.crie_primeiro_rotina_separador')))} style={{ flex: 1 }} />
        <Button kind="ghost" label={fav ? tTreino('ui_base.tirar_favoritos') : tTreino('ui_base.favorito_2')} onPress={() => toggle(ex.id)} style={{ flex: 1 }} />
      </View>
      <Card>
        <Dot size={18}>{tTreino('ui_base.registar_serie')}</Dot>
        <T size={12} muted style={{ marginTop: 4 }}>{tTreino('ui_base.fica_treino_livre_hoje')}</T>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
          <View style={{ flex: 1 }}><T size={12} muted>{tTreino('ui_base.repeticoes_2')}</T><Field value={reps} onChangeText={setReps} keyboardType="number-pad" accessibilityLabel={tTreino('ui_base.repeticoes_2')} /></View>
          <View style={{ flex: 1 }}><T size={12} muted>{tTreino('ui_base.carga_kg')}</T><Field value={kg} onChangeText={setKg} keyboardType="decimal-pad" accessibilityLabel={tTreino('ui_base.carga_quilos')} /></View>
        </View>
        <Button kind="accent" label={tTreino('ui_base.guardar_serie')} onPress={add} style={{ marginTop: 12 }} />
        {(records.kg > 0 || records.reps > 0) && <T size={13} muted style={{ marginTop: 12 }}>{records.kg ? tTreino('ui_base.melhor_carga_kg', { v: String(records.kg).replace('.', ','), v2: records.rm ? tTreino('ui_base.1rm_estimado_kg', { v: String(Math.round(records.rm * 10) / 10).replace('.', ',') }) : '' }) : tTreino('ui_base.mais_repeticoes', { reps: records.reps })}</T>}
      </Card>
      {logged.length > 0 && (
        <>
          <SectionTitle action={<Button kind="ghost" label={tTreino('ui_base.evolucao')} onPress={() => go('workout', 'exercicio', { id: ref.id, ex: ref })} />}>{tTreino('ui_base.series_registadas')}</SectionTitle>
          <Group>
            {logged.slice(0, 10).map(({ s, e, st, i }, n, arr) => (
              <Line key={`${s.id}-${e.uid}-${i}`} last={n === arr.length - 1} title={tTreino('ui_base.repeticoes_3', { reps: st.reps, v: st.kg ? tTreino('ui_base.kg_2', { v: String(st.kg).replace('.', ',') }) : '' })} subtitle={`${fmtDay(isoOf(new Date(s.startedAt)))}, ${s.name}`}
                right={st.pr ? <T size={12} weight="700" style={{ color: theme.accent }}>recorde</T> : undefined}
                onLongPress={() => alerta(tTreino('ui_base.apagar_esta_serie'), tTreino('ui_base.sai_historico_recordes'), [{ text: tTreino('ui_base.cancelar'), style: 'cancel' }, { text: tTreino('ui_base.apagar'), style: 'destructive', onPress: () => removeLoggedSet(s.id, e.uid, i) }])} />
            ))}
          </Group>
          <T size={12} muted>{tTreino('ui_base.mantenha_serie_premida_apagar')}</T>
        </>
      )}
      {legacy.length > 0 && (
        <>
          <SectionTitle>{tTreino('ui_base.registos_antigos')}</SectionTitle>
          <Group>
            {legacy.slice(0, 8).map((s, i, arr) => <Line key={s.id ?? s.at} last={i === arr.length - 1} title={tTreino('ui_base.repeticoes_3', { reps: s.reps, v: s.kg ? tTreino('ui_base.kg_3', { kg: s.kg }) : '' })} subtitle={fmtDay(isoOf(new Date(s.at)))} />)}
          </Group>
        </>
      )}
      <SectionTitle>{tTreino('ui_base.instrucoes')}</SectionTitle>
      {tr.pt ? (
        tr.pt.map((t, i) => <T key={i} size={16} style={{ lineHeight: 26 }}>{`${i + 1}. ${t}`}</T>)
      ) : (
        <>
          <T size={12} muted>{tr.ready ? tTreino('ui_base.instrucoes_originais_ingles_pode') : tTreino('ui_base.instrucoes_originais_ingles_traduzir')}</T>
          {ex.instructions.map((t, i) => <T key={i} size={15} muted>{`${i + 1}. ${t}`}</T>)}
        </>
      )}
      {tr.ready && (!tr.pt?.length || !!tr.err) && !tr.busy && <Button kind="ghost" label={tr.err ? tTreino('ui_base.traduzir_novo') : tTreino('ui_base.traduzir')} onPress={tr.run} />}
      {tr.busy && <T size={12} muted>{tr.pt?.length ? tTreino('ui_base.traduzir_resto_instrucoes') : tTreino('ui_base.traduzir_telefone')}</T>}
      {!!tr.err && <T size={13} style={{ color: theme.accent }}>{tr.err}</T>}
      {!!tr.pt?.length && !tr.busy && <T size={12} muted>{tTreino('ui_base.traducao_automatica_feita_telefone')}</T>}
      <Sheet visible={routinePick} onClose={() => setRoutinePick(false)}>
        <Dot size={22}>{tTreino('ui_base.numa_rotina')}</Dot>
        {w.routines.map((r) => (
          <Button key={r.id} kind="ghost" label={r.name} onPress={() => { pickExercise({ kind: 'routine', routineId: r.id }, ref); setRoutinePick(false); tap('success'); }} />
        ))}
      </Sheet>
    </Screen>
  );
}

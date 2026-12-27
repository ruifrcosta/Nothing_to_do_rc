import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { getJson } from '@nothing/core/http';
import { chat, useLlm } from '@nothing/core/llm';
import { load, save } from '@nothing/core/storage';
import { useResource } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, Loading, Row, Screen, SearchField, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { Group, Labeled, Line, fmtDay, isoOf, uid } from '@nothing/services/productivity/shared';
import {
  KIND_LABEL, PT_NAMES, displayName, pickExercise, quickLog, recordsFor, refOf, removeCustom, removeLoggedSet, saveCustom, useWorkout,
  type ExKind, type ExRef, type PickTarget,
} from './store';

// free-exercise-db: mais de 800 exercícios com duas imagens cada, domínio público (The Unlicense).
const DB = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main';
export type FreeEx = {
  id: string; name: string; level: string; equipment: string | null; category: string;
  primaryMuscles: string[]; secondaryMuscles: string[]; instructions: string[]; images: string[];
};

export const MUSCULOS: Record<string, string> = {
  abdominals: 'Abdominais', chest: 'Peito', quadriceps: 'Quadríceps', hamstrings: 'Posteriores da coxa', glutes: 'Glúteos',
  shoulders: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps', lats: 'Dorsais', 'middle back': 'Meio das costas',
  'lower back': 'Lombar', calves: 'Gémeos', forearms: 'Antebraços', traps: 'Trapézio', neck: 'Pescoço', adductors: 'Adutores', abductors: 'Abdutores',
};
export const EQUIP: Record<string, string> = {
  'body only': 'Peso corporal', dumbbell: 'Halteres', barbell: 'Barra', machine: 'Máquina', cable: 'Cabo', kettlebells: 'Kettlebell',
  bands: 'Elásticos', 'medicine ball': 'Bola medicinal', 'exercise ball': 'Bola de pilates', 'foam roll': 'Rolo', 'e-z curl bar': 'Barra EZ', other: 'Outro',
};
const NIVEL: Record<string, string> = { beginner: 'Iniciante', intermediate: 'Intermédio', expert: 'Avançado' };
const CATEGORIA: Record<string, string> = { strength: 'Força', stretching: 'Alongamento', plyometrics: 'Pliometria', strongman: 'Força atlética', powerlifting: 'Levantamento de potência', cardio: 'Cardio', 'olympic weightlifting': 'Halterofilismo olímpico' };
const CASA = new Set<string | null>(['body only', 'bands', 'dumbbell', 'kettlebells', 'exercise ball', 'foam roll', null]);

export const loadExercises = () => getJson<FreeEx[]>(`${DB}/dist/exercises.json`, { ttlMs: 30 * 86400000, timeoutMs: 30000 });
const img = (path: string) => `${DB}/exercises/${path}`;
const musc = (m: string) => MUSCULOS[m] ?? m;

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
  return <Image source={{ uri: img(ex.images[f]) }} style={{ width: size, height: size * 0.66, borderRadius: 20, backgroundColor: theme.card }} resizeMode="cover" accessibilityLabel={`Demonstração de ${displayName(ex)}`} />;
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

/** Folha para criar ou editar um exercício próprio. */
function CustomSheet({ visible, onClose, initial }: { visible: boolean; onClose: () => void; initial?: ExRef | null }) {
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState('chest');
  const [kind, setKind] = useState<ExKind>('forca');
  const [equip, setEquip] = useState<string>('body only');
  const [desc, setDesc] = useState('');
  useEffect(() => {
    if (!visible) return;
    setName(initial?.name ?? ''); setMuscle(initial?.muscles[0] ?? 'chest'); setKind(initial?.kind ?? 'forca'); setEquip(initial?.equipment ?? 'body only'); setDesc(initial?.description ?? '');
  }, [visible, initial]);
  const commit = () => {
    if (!name.trim()) { Alert.alert('Falta o nome', 'Dê um nome ao exercício.'); return; }
    saveCustom({ id: initial?.id ?? `custom-${uid()}`, name: name.trim(), muscles: [muscle], equipment: equip, kind, custom: true, description: desc.trim(), image: null });
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Dot size={22}>{initial ? 'Exercício próprio' : 'Novo exercício'}</Dot>
      <Field value={name} onChangeText={setName} placeholder="Nome do exercício" accessibilityLabel="Nome do exercício" />
      <Labeled label="Músculo principal"><Chips>{Object.entries(MUSCULOS).map(([k, v]) => <Chip key={k} label={v} active={muscle === k} onPress={() => setMuscle(k)} />)}</Chips></Labeled>
      <Labeled label="Registo"><Chips>{(Object.keys(KIND_LABEL) as ExKind[]).map((k) => <Chip key={k} label={KIND_LABEL[k]} active={kind === k} onPress={() => setKind(k)} />)}</Chips></Labeled>
      <Labeled label="Equipamento"><Chips>{Object.entries(EQUIP).map(([k, v]) => <Chip key={k} label={v} active={equip === k} onPress={() => setEquip(k)} />)}</Chips></Labeled>
      <Field value={desc} onChangeText={setDesc} placeholder="Descrição (opcional)" multiline style={{ minHeight: 70 }} accessibilityLabel="Descrição" />
      <Button kind="accent" label="Guardar" onPress={commit} />
      {initial && <Button kind="ghost" label="Apagar exercício" onPress={() => { removeCustom(initial.id); onClose(); }} />}
    </Sheet>
  );
}

export function Biblioteca({ params }: ScreenProps) {
  const { go, back } = useNav();
  const w = useWorkout();
  const pick: PickTarget | undefined = params.pick;
  const [muscle, setMuscle] = useRouteState<string>('muscle', params.muscle ?? '');
  const [onde, setOnde] = useRouteState<'todos' | 'casa' | 'ginasio'>('onde', 'todos');
  const [soFavs, setSoFavs] = useRouteState<boolean>('favs', false);
  const [q, setQ] = useRouteState<string>('q', '');
  const [limit, setLimit] = useState(PAGE);
  const [custom, setCustom] = useState<ExRef | null | undefined>(undefined);
  const { favs } = useFavs();
  const r = useResource({ load: loadExercises, cacheUrl: `${DB}/dist/exercises.json` });
  const needle = q.toLowerCase();
  const all = useMemo(() => (r.data ?? []).filter((e) =>
    (!soFavs || favs.includes(e.id)) &&
    (!muscle || e.primaryMuscles.includes(muscle)) &&
    (onde === 'todos' || (onde === 'casa' ? CASA.has(e.equipment) : !CASA.has(e.equipment))) &&
    (!needle || e.name.toLowerCase().includes(needle) || (PT_NAMES[e.id] ?? '').toLowerCase().includes(needle))), [r.data, muscle, onde, needle, soFavs, favs]);
  const mine = w.custom.filter((e) => (!muscle || e.muscles.includes(muscle)) && (!needle || e.name.toLowerCase().includes(needle)));
  useEffect(() => { setLimit(PAGE); }, [muscle, onde, q, soFavs]);
  const list = all.slice(0, limit);
  const choose = (ex: ExRef) => {
    if (!pick) return;
    pickExercise(pick, ex);
    tap('success');
    back();
  };
  return (
    <Screen title={pick ? 'Escolher exercício' : 'Exercícios'} onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
      {pick && <T size={13} muted>{pick.kind === 'session' ? 'Toque num exercício para o acrescentar ao treino em curso.' : 'Toque num exercício para o acrescentar à rotina.'}</T>}
      <SearchField placeholder="Procurar exercício" value={q} onChangeText={setQ} onSubmit={setQ} />
      <Chips>
        <Chip label="Todos" active={onde === 'todos'} onPress={() => setOnde('todos')} />
        <Chip label="Em casa" active={onde === 'casa'} onPress={() => setOnde('casa')} />
        <Chip label="Ginásio" active={onde === 'ginasio'} onPress={() => setOnde('ginasio')} />
        <Chip label={favs.length ? `Favoritos (${favs.length})` : 'Favoritos'} active={soFavs} onPress={() => setSoFavs(!soFavs)} />
      </Chips>
      <Chips>
        <Chip label="Todos os músculos" active={!muscle} onPress={() => setMuscle('')} />
        {Object.entries(MUSCULOS).map(([k, v]) => <Chip key={k} label={v} active={muscle === k} onPress={() => setMuscle(k)} />)}
      </Chips>
      <SectionTitle action={<Button kind="ghost" label="Criar" onPress={() => setCustom(null)} />}>Exercícios próprios</SectionTitle>
      {mine.length ? (
        <Group>
          {mine.map((e, i) => (
            <Line key={e.id} last={i === mine.length - 1} title={e.name} subtitle={[e.muscles.map(musc).join(', '), EQUIP[e.equipment ?? ''] ?? '', KIND_LABEL[e.kind]].filter(Boolean).join(', ')}
              onPress={() => (pick ? choose(e) : go('workout', 'evolucao', { ex: e }))} onLongPress={() => setCustom(e)} />
          ))}
        </Group>
      ) : <T size={13} muted>Crie exercícios que não estão na biblioteca. Mantenha um premido para o editar.</T>}
      <SectionTitle>Biblioteca</SectionTitle>
      {r.status === 'loading' && !r.data && <Loading label="A carregar a biblioteca" />}
      {r.status === 'error' && <ErrorState message={r.error ? `${r.error} Verifique a ligação e tente de novo.` : 'Não foi possível carregar a biblioteca. Verifique a ligação e tente de novo.'} onRetry={r.reload} />}
      {r.data && all.length > 0 && <T size={13} muted>{all.length === 1 ? '1 exercício' : `${all.length} exercícios`}</T>}
      {r.data && all.length === 0 && (soFavs && !favs.length
        ? <EmptyState title="Ainda sem favoritos" hint="Abra um exercício e toque em Favorito." action={{ label: 'Ver todos', onPress: () => setSoFavs(false) }} />
        : <EmptyState title="Nenhum exercício encontrado" hint="Experimente outro nome ou retire um filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setMuscle(''); setOnde('todos'); setSoFavs(false); } }} />)}
      {list.map((e) => (
        <Row key={e.id} left={e.images[0] ? <Image source={{ uri: img(e.images[0]) }} style={{ width: 56, height: 40, borderRadius: 10 }} /> : undefined}
          title={favs.includes(e.id) ? `${displayName(e)}, favorito` : displayName(e)} subtitle={[e.primaryMuscles.map(musc).join(', '), EQUIP[e.equipment ?? ''] ?? '', NIVEL[e.level] ?? ''].filter(Boolean).join(', ')}
          onPress={() => (pick ? choose(refOf(e)) : go('workout', 'livre', { ex: e }))} />
      ))}
      {all.length > list.length && <Button kind="ghost" label={`Mostrar mais (${all.length - list.length} restantes)`} onPress={() => setLimit(limit + PAGE)} />}
      <Attribution>Exercícios e imagens: free-exercise-db, domínio público. Os nomes dos exercícios menos comuns ficam como na base original. Consulte um profissional de saúde antes de começar um plano novo.</Attribution>
      <CustomSheet visible={custom !== undefined} initial={custom} onClose={() => setCustom(undefined)} />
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
      <Screen title="Exercício">
        <EmptyState title="Exercício não encontrado" hint="Volte à biblioteca e escolha outro exercício." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  const ref = refOf(ex);
  const records = recordsFor(ex.id, w.sessions);
  const logged = w.sessions.flatMap((s) => s.exercises.filter((e) => e.ex.id === ex.id).flatMap((e) => e.sets.map((st, i) => ({ s, e, st, i })))).reverse();
  const add = () => {
    const r = Math.max(0, parseInt(reps, 10) || 0);
    const k = Math.max(0, parseFloat(kg.replace(',', '.')) || 0);
    if (!r) { Alert.alert('Faltam as repetições', 'Escreva quantas repetições fez.'); return; }
    const pr = quickLog(ref, { reps: r, kg: k, seconds: 0, km: 0 });
    tap('success');
    if (pr) Alert.alert('Novo recorde', `${displayName(ex)}: ${r} repetições${k ? ` com ${String(k).replace('.', ',')} kg` : ''}.`);
  };
  const fav = favs.includes(ex.id);
  const toSession = () => { pickExercise({ kind: 'session' }, ref); go('workout', 'agora'); };
  return (
    <Screen title="Exercício">
      <Demo ex={ex} size={Math.min(width - 40, 560)} />
      <Dot size={26}>{displayName(ex)}</Dot>
      {!!PT_NAMES[ex.id] && <T size={13} muted>{`Nome original: ${ex.name}`}</T>}
      <T muted>{[ex.primaryMuscles.map(musc).join(', '), EQUIP[ex.equipment ?? ''] ?? '', NIVEL[ex.level] ?? '', CATEGORIA[ex.category] ?? ''].filter(Boolean).join(', ')}</T>
      {!!ex.secondaryMuscles.length && <T size={13} muted>{`Também trabalha: ${ex.secondaryMuscles.map(musc).join(', ')}`}</T>}
      <Button label={w.active ? 'Juntar ao treino em curso' : 'Começar treino com este'} onPress={toSession} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Pôr numa rotina" onPress={() => (w.routines.length ? setRoutinePick(true) : Alert.alert('Sem rotinas', 'Crie primeiro uma rotina na página do Treino.'))} style={{ flex: 1 }} />
        <Button kind="ghost" label={fav ? 'Tirar dos favoritos' : 'Favorito'} onPress={() => toggle(ex.id)} style={{ flex: 1 }} />
      </View>
      <Card>
        <Dot size={18}>Registar série</Dot>
        <T size={12} muted style={{ marginTop: 4 }}>Fica no treino livre de hoje, com o histórico e os recordes.</T>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <View style={{ flex: 1 }}><T size={12} muted>Repetições</T><Field value={reps} onChangeText={setReps} keyboardType="number-pad" accessibilityLabel="Repetições" /></View>
          <View style={{ flex: 1 }}><T size={12} muted>Carga (kg)</T><Field value={kg} onChangeText={setKg} keyboardType="decimal-pad" accessibilityLabel="Carga em quilos" /></View>
        </View>
        <Button kind="accent" label="Guardar série" onPress={add} style={{ marginTop: 10 }} />
        {(records.kg > 0 || records.reps > 0) && <T size={13} muted style={{ marginTop: 10 }}>{records.kg ? `Melhor carga: ${String(records.kg).replace('.', ',')} kg${records.rm ? `, 1RM estimado ${String(Math.round(records.rm * 10) / 10).replace('.', ',')} kg` : ''}` : `Mais repetições: ${records.reps}`}</T>}
      </Card>
      {logged.length > 0 && (
        <>
          <SectionTitle action={<Button kind="ghost" label="Evolução" onPress={() => go('workout', 'evolucao', { ex: ref })} />}>Séries registadas</SectionTitle>
          <Group>
            {logged.slice(0, 10).map(({ s, e, st, i }, n, arr) => (
              <Line key={`${s.id}-${e.uid}-${i}`} last={n === arr.length - 1} title={`${st.reps} repetições${st.kg ? `, ${String(st.kg).replace('.', ',')} kg` : ''}`} subtitle={`${fmtDay(isoOf(new Date(s.startedAt)))}, ${s.name}`}
                right={st.pr ? <T size={12} weight="700" style={{ color: theme.accent }}>recorde</T> : undefined}
                onLongPress={() => Alert.alert('Apagar esta série?', 'Sai do histórico e dos recordes.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => removeLoggedSet(s.id, e.uid, i) }])} />
            ))}
          </Group>
          <T size={12} muted>Mantenha uma série premida para a apagar.</T>
        </>
      )}
      {legacy.length > 0 && (
        <>
          <SectionTitle>Registos antigos</SectionTitle>
          <Group>
            {legacy.slice(0, 8).map((s, i, arr) => <Line key={s.id ?? s.at} last={i === arr.length - 1} title={`${s.reps} repetições${s.kg ? `, ${s.kg} kg` : ''}`} subtitle={fmtDay(isoOf(new Date(s.at)))} />)}
          </Group>
        </>
      )}
      <SectionTitle>Instruções</SectionTitle>
      {tr.pt ? (
        tr.pt.map((t, i) => <T key={i} size={16} style={{ lineHeight: 26 }}>{`${i + 1}. ${t}`}</T>)
      ) : (
        <>
          <T size={12} muted>{tr.ready ? 'Instruções originais em inglês. Pode traduzi-las no telefone, sem enviar nada para fora.' : 'Instruções originais em inglês. Para as traduzir no telefone, descarregue o modelo no FDAIE.'}</T>
          {ex.instructions.map((t, i) => <T key={i} size={15} muted>{`${i + 1}. ${t}`}</T>)}
        </>
      )}
      {tr.ready && (!tr.pt?.length || !!tr.err) && !tr.busy && <Button kind="ghost" label={tr.err ? 'Traduzir de novo' : 'Traduzir'} onPress={tr.run} />}
      {tr.busy && <T size={12} muted>{tr.pt?.length ? 'A traduzir o resto das instruções.' : 'A traduzir no telefone.'}</T>}
      {!!tr.err && <T size={13} style={{ color: theme.accent }}>{tr.err}</T>}
      {!!tr.pt?.length && !tr.busy && <T size={12} muted>Tradução automática feita no telefone. Pode ter imprecisões.</T>}
      <Sheet visible={routinePick} onClose={() => setRoutinePick(false)}>
        <Dot size={22}>Pôr numa rotina</Dot>
        {w.routines.map((r) => (
          <Button key={r.id} kind="ghost" label={r.name} onPress={() => { pickExercise({ kind: 'routine', routineId: r.id }, ref); setRoutinePick(false); tap('success'); }} />
        ))}
      </Sheet>
    </Screen>
  );
}

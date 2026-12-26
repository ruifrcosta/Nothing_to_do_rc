import React, { useEffect, useMemo, useState } from 'react';
import { Image, View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '../../core/registry';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useNav, useRouteState } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, Loading, Row, Screen, SearchField, SectionTitle, T } from '../../ui/kit';
import { useUndo } from './undo';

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
const EQUIP: Record<string, string> = {
  'body only': 'Peso corporal', dumbbell: 'Halteres', barbell: 'Barra', machine: 'Máquina', cable: 'Cabo', kettlebells: 'Kettlebell',
  bands: 'Elásticos', 'medicine ball': 'Bola medicinal', 'exercise ball': 'Bola de pilates', 'foam roll': 'Rolo', 'e-z curl bar': 'Barra EZ', other: 'Outro',
};
const NIVEL: Record<string, string> = { beginner: 'Iniciante', intermediate: 'Intermédio', expert: 'Avançado' };
const CASA = new Set(['body only', 'bands', 'dumbbell', 'kettlebells', 'exercise ball', 'foam roll', null as any]);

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
  return <Image source={{ uri: img(ex.images[f]) }} style={{ width: size, height: size * 0.66, borderRadius: 20, backgroundColor: theme.card }} resizeMode="cover" accessibilityLabel={`Demonstração de ${ex.name}`} />;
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

export function Biblioteca({ params }: ScreenProps) {
  const { go } = useNav();
  const [muscle, setMuscle] = useRouteState<string>('muscle', params.muscle ?? '');
  const [onde, setOnde] = useRouteState<'todos' | 'casa' | 'ginasio'>('onde', 'todos');
  const [soFavs, setSoFavs] = useRouteState<boolean>('favs', false);
  const [q, setQ] = useRouteState<string>('q', '');
  const [limit, setLimit] = useState(PAGE);
  const { favs } = useFavs();
  const r = useResource({ load: loadExercises, cacheUrl: `${DB}/dist/exercises.json` });
  const all = useMemo(() => (r.data ?? []).filter((e) =>
    (!soFavs || favs.includes(e.id)) &&
    (!muscle || e.primaryMuscles.includes(muscle)) &&
    (onde === 'todos' || (onde === 'casa' ? CASA.has(e.equipment as any) : !CASA.has(e.equipment as any))) &&
    (!q || e.name.toLowerCase().includes(q.toLowerCase()))), [r.data, muscle, onde, q, soFavs, favs]);
  useEffect(() => { setLimit(PAGE); }, [muscle, onde, q, soFavs]);
  const list = all.slice(0, limit);
  return (
    <Screen title="Exercícios" onRefresh={r.reload} refreshing={r.status === 'loading' && !!r.data}>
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
      {r.status === 'loading' && !r.data && <Loading label="A carregar a biblioteca" />}
      {r.status === 'error' && <ErrorState message={r.error ? `${r.error} Verifique a ligação e tente de novo.` : 'Não foi possível carregar a biblioteca. Verifique a ligação e tente de novo.'} onRetry={r.reload} />}
      {r.data && all.length > 0 && <T size={13} muted>{all.length === 1 ? '1 exercício' : `${all.length} exercícios`}</T>}
      {r.data && all.length === 0 && (soFavs && !favs.length
        ? <EmptyState title="Ainda sem favoritos" hint="Abra um exercício e toque em Adicionar aos favoritos." action={{ label: 'Ver todos', onPress: () => setSoFavs(false) }} />
        : <EmptyState title="Nenhum exercício encontrado" hint="Experimente outro nome ou retire um filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setMuscle(''); setOnde('todos'); setSoFavs(false); } }} />)}
      {list.map((e) => (
        <Row key={e.id} left={e.images[0] ? <Image source={{ uri: img(e.images[0]) }} style={{ width: 56, height: 40, borderRadius: 10 }} /> : undefined}
          title={favs.includes(e.id) ? `${e.name}, favorito` : e.name} subtitle={[e.primaryMuscles.map(musc).join(', '), EQUIP[e.equipment ?? ''] ?? '', NIVEL[e.level] ?? ''].filter(Boolean).join(', ')}
          onPress={() => go('workout', 'livre', { ex: e })} />
      ))}
      {all.length > list.length && <Button kind="ghost" label={`Mostrar mais (${all.length - list.length} restantes)`} onPress={() => setLimit(limit + PAGE)} />}
      <Attribution>Exercícios e imagens: free-exercise-db, domínio público. Instruções em inglês, como na base original. Consulte um profissional de saúde antes de começar um plano novo.</Attribution>
    </Screen>
  );
}

type Serie = { id?: string; at: string; reps: number; kg: number };
const serieKey = (s: Serie) => s.id ?? s.at;

export function ExercicioLivre({ params }: ScreenProps) {
  const { back } = useNav();
  const { width } = useWindowDimensions();
  const ex: FreeEx | undefined = params.ex;
  const [log, setLog] = useState<Serie[]>([]);
  const [reps, setReps] = useState('10');
  const [kg, setKg] = useState('0');
  const { favs, toggle } = useFavs();
  const undo = useUndo();
  const key = `workout:log:${ex?.id ?? ''}`;
  useEffect(() => { if (ex) load<Serie[]>(key, []).then(setLog); }, [key, ex]);
  if (!ex) {
    return (
      <Screen title="Exercício">
        <EmptyState title="Exercício não encontrado" hint="Volte à biblioteca e escolha outro exercício." action={{ label: 'Voltar', onPress: back }} />
      </Screen>
    );
  }
  const store = (next: Serie[]) => { setLog(next); save(key, next); };
  const add = () => {
    const s: Serie = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString(), reps: Math.max(0, parseInt(reps, 10) || 0), kg: Math.max(0, parseFloat(kg.replace(',', '.')) || 0) };
    store([s, ...log].slice(0, 100));
  };
  const remove = (s: Serie) => {
    const before = log;
    store(log.filter((x) => serieKey(x) !== serieKey(s)));
    undo.show('Série apagada.', () => store(before));
  };
  const best = log.reduce((m, s) => Math.max(m, s.kg), 0);
  const fav = favs.includes(ex.id);
  return (
    <Screen title="Exercício">
      <Demo ex={ex} size={Math.min(width - 40, 560)} />
      <Dot size={24}>{ex.name}</Dot>
      <T muted>{[ex.primaryMuscles.map(musc).join(', '), EQUIP[ex.equipment ?? ''] ?? '', NIVEL[ex.level] ?? ''].filter(Boolean).join(', ')}</T>
      {!!ex.secondaryMuscles.length && <T size={13} muted>{`Também trabalha: ${ex.secondaryMuscles.map(musc).join(', ')}`}</T>}
      <Button kind="ghost" label={fav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} onPress={() => toggle(ex.id)} />
      <Card>
        <Dot size={18}>Registar série</Dot>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <View style={{ flex: 1 }}><T size={12} muted>Repetições</T><Field value={reps} onChangeText={setReps} keyboardType="number-pad" accessibilityLabel="Repetições" /></View>
          <View style={{ flex: 1 }}><T size={12} muted>Carga (kg)</T><Field value={kg} onChangeText={setKg} keyboardType="decimal-pad" accessibilityLabel="Carga em quilos" /></View>
        </View>
        <Button kind="accent" label="Guardar série" onPress={add} style={{ marginTop: 10 }} />
      </Card>
      {undo.bar}
      {log.length > 0 && (
        <>
          <SectionTitle>{`Séries, melhor carga ${best} kg`}</SectionTitle>
          <T size={12} muted>Mantenha uma série premida para a apagar.</T>
          {log.slice(0, 12).map((s) => <Row key={serieKey(s)} title={`${s.reps} repetições${s.kg ? `, ${s.kg} kg` : ''}`} subtitle={new Date(s.at).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} onLongPress={() => remove(s)} />)}
        </>
      )}
      <SectionTitle>Instruções</SectionTitle>
      <T size={12} muted>A fonte só tem instruções em inglês. São mostradas como no original.</T>
      {ex.instructions.map((t, i) => <T key={i} size={15}>{`${i + 1}. ${t}`}</T>)}
    </Screen>
  );
}

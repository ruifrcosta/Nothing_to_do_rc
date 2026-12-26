import React, { useEffect, useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import type { ScreenProps } from '../../core/registry';
import { getJson } from '../../core/http';
import { load, save } from '../../core/storage';
import { useResource } from '../../core/useResource';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, ErrorState, Field, Loading, Row, Screen, SectionTitle, T } from '../../ui/kit';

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

export function Biblioteca({ params }: ScreenProps) {
  const { go } = useNav();
  const [muscle, setMuscle] = useState<string>(params.muscle ?? '');
  const [onde, setOnde] = useState<'todos' | 'casa' | 'ginasio'>('todos');
  const [q, setQ] = useState('');
  const r = useResource({ load: loadExercises, cacheUrl: `${DB}/dist/exercises.json` });
  const list = useMemo(() => (r.data ?? []).filter((e) =>
    (!muscle || e.primaryMuscles.includes(muscle)) &&
    (onde === 'todos' || (onde === 'casa' ? CASA.has(e.equipment as any) : !CASA.has(e.equipment as any))) &&
    (!q || e.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 80), [r.data, muscle, onde, q]);
  return (
    <Screen title="Exercícios">
      <Field placeholder="Procurar exercício" value={q} onChangeText={setQ} />
      <Chips>
        <Chip label="Todos" active={onde === 'todos'} onPress={() => setOnde('todos')} />
        <Chip label="Em casa" active={onde === 'casa'} onPress={() => setOnde('casa')} />
        <Chip label="Ginásio" active={onde === 'ginasio'} onPress={() => setOnde('ginasio')} />
      </Chips>
      <Chips>
        <Chip label="Todos os músculos" active={!muscle} onPress={() => setMuscle('')} />
        {Object.entries(MUSCULOS).map(([k, v]) => <Chip key={k} label={v} active={muscle === k} onPress={() => setMuscle(k)} />)}
      </Chips>
      {r.status === 'loading' && <Loading label="A carregar a biblioteca" />}
      {r.status === 'error' && <ErrorState message={r.error ?? ''} onRetry={r.reload} />}
      {r.data && <T size={13} muted>{`${list.length === 80 ? 'Mais de 80' : list.length} exercícios`}</T>}
      {list.map((e) => (
        <Row key={e.id} left={e.images[0] ? <Image source={{ uri: img(e.images[0]) }} style={{ width: 56, height: 40, borderRadius: 10 }} /> : undefined}
          title={e.name} subtitle={[e.primaryMuscles.map(musc).join(', '), EQUIP[e.equipment ?? ''] ?? '', NIVEL[e.level] ?? ''].filter(Boolean).join(', ')}
          onPress={() => go('workout', 'livre', { ex: e })} />
      ))}
      <Attribution>Exercícios e imagens: free-exercise-db, domínio público. Instruções em inglês, como na base original. Consulte um profissional de saúde antes de começar um plano novo.</Attribution>
    </Screen>
  );
}

type Serie = { at: string; reps: number; kg: number };

export function ExercicioLivre({ params }: ScreenProps) {
  const ex: FreeEx = params.ex;
  const [log, setLog] = useState<Serie[]>([]);
  const [reps, setReps] = useState('10');
  const [kg, setKg] = useState('0');
  const key = `workout:log:${ex.id}`;
  useEffect(() => { load<Serie[]>(key, []).then(setLog); }, [key]);
  const add = async () => {
    const s = { at: new Date().toISOString(), reps: Math.max(0, parseInt(reps, 10) || 0), kg: Math.max(0, parseFloat(kg.replace(',', '.')) || 0) };
    const next = [s, ...log].slice(0, 100);
    setLog(next);
    await save(key, next);
  };
  const best = log.reduce((m, s) => Math.max(m, s.kg), 0);
  return (
    <Screen title="Exercício">
      <Demo ex={ex} size={340} />
      <Dot size={24}>{ex.name}</Dot>
      <T muted>{[ex.primaryMuscles.map(musc).join(', '), EQUIP[ex.equipment ?? ''] ?? '', NIVEL[ex.level] ?? ''].filter(Boolean).join(', ')}</T>
      {!!ex.secondaryMuscles.length && <T size={13} muted>{`Também trabalha: ${ex.secondaryMuscles.map(musc).join(', ')}`}</T>}
      <Card>
        <Dot size={18}>Registar série</Dot>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <View style={{ flex: 1 }}><T size={12} muted>Repetições</T><Field value={reps} onChangeText={setReps} keyboardType="number-pad" accessibilityLabel="Repetições" /></View>
          <View style={{ flex: 1 }}><T size={12} muted>Carga (kg)</T><Field value={kg} onChangeText={setKg} keyboardType="decimal-pad" accessibilityLabel="Carga em quilos" /></View>
        </View>
        <Button kind="accent" label="Guardar série" onPress={add} style={{ marginTop: 10 }} />
      </Card>
      {log.length > 0 && (
        <>
          <SectionTitle>{`Séries, melhor carga ${best} kg`}</SectionTitle>
          {log.slice(0, 12).map((s, i) => <Row key={i} title={`${s.reps} repetições${s.kg ? `, ${s.kg} kg` : ''}`} subtitle={new Date(s.at).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} />)}
        </>
      )}
      <SectionTitle>Instruções</SectionTitle>
      {ex.instructions.map((t, i) => <T key={i} size={15}>{`${i + 1}. ${t}`}</T>)}
    </Screen>
  );
}

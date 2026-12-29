// Biblioteca em português (catálogo próprio), escolha de exercícios para treinos e rotinas, e ficha do exercício.
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Chip, Chips, Dot, EmptyState, Field, Screen, SearchField, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { uid } from '@nothing/services/productivity/shared';
import { CATALOGO, PADRAO_LABEL, catById, fitsPlace, fold, refOfCat, type CatEx, type Padrao } from '../catalogo';
import { displayName, pickExercise, quickLog, removeCustom, saveCustom, useWorkout, type ExKind, type ExRef, type PickTarget } from '../store';
import { recordsFor, rmSeries } from '../logica/progressao';
import { EQUIP, KIND_LABEL, LOCAL_LABEL, MUSCULOS, musclesPt, type Local } from '../logica/tipos';
import { BigButton, ExImage, Label, Num, Pill, Stepper, fmtKg } from './estilo';
import { DotColumns } from './graficos';
import { HealthNote } from './comum';

const NIVEL = ['', 'Iniciante', 'Intermédio', 'Avançado'];
const ORDER: Padrao[] = ['peito', 'costas-v', 'costas-h', 'ombros', 'bracos', 'joelho', 'anca', 'gemeos', 'core', 'potencia', 'cardio', 'corrida', 'luta', 'mobilidade'];

function useFiltered(q: string, muscle: string, local: Local | '') {
  return useMemo(() => {
    const n = fold(q.trim());
    return CATALOGO.filter((e) => (!muscle || e.musc.includes(muscle) || (muscle === 'luta' && e.padrao === 'luta'))
      && (!local || fitsPlace(e, local))
      && (!n || fold(e.nome).includes(n) || fold(e.id.replace(/_/g, ' ')).includes(n) || e.musc.some((m) => fold(MUSCULOS[m] ?? m).includes(n))));
  }, [q, muscle, local]);
}

/** Linha de exercício: imagem, nome e músculos. */
function ExRow({ e, onPress, right, first }: { e: CatEx | ExRef; onPress: () => void; right?: React.ReactNode; first?: boolean }) {
  const { theme } = useTheme();
  const cat = 'nome' in e;
  const name = cat ? (e as CatEx).nome : displayName(e as ExRef);
  const musc = cat ? (e as CatEx).musc : (e as ExRef).muscles;
  const equip = cat ? (e as CatEx).equip : (e as ExRef).equipment;
  const img = cat ? (e as CatEx).img?.[0] : (e as ExRef).image;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${name}, ${musclesPt(musc)}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
      <ExImage images={[img]} seed={e.id} size={52} radius={12} />
      <View style={{ flex: 1 }}>
        <T size={15} weight="600" numberOfLines={1}>{name}</T>
        <T size={12} muted numberOfLines={1}>{[musclesPt(musc.slice(0, 2)), EQUIP[equip ?? ''] ?? ''].filter(Boolean).join(', ')}</T>
      </View>
      {right}
    </Pressable>
  );
}

/** Lista com pesquisa e filtros, usada no separador e na escolha. */
function Library({ onPick, pickLabel, swapFor, initialMuscle = '', basePick }: { onPick: (e: CatEx | ExRef) => void; pickLabel?: string; swapFor?: string; initialMuscle?: string; basePick?: PickTarget }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const [q, setQ] = useRouteState<string>('q', '');
  const [muscle, setMuscle] = useRouteState<string>('muscle', initialMuscle);
  const [local, setLocal] = useRouteState<Local | ''>('local', w.perfil.feito ? w.perfil.local === 'ginasio' ? '' : w.perfil.local : '');
  const [custom, setCustom] = useState<ExRef | null | undefined>(undefined);
  const list = useFiltered(q, muscle, local);
  const mine = w.custom.filter((e) => (!muscle || e.muscles.includes(muscle)) && (!q || fold(e.name).includes(fold(q))));
  const alternatives = useMemo(() => {
    if (!swapFor) return [];
    const base = catById(swapFor);
    if (!base) return [];
    return CATALOGO.filter((e) => e.id !== base.id && e.padrao === base.padrao && e.musc.some((m) => base.musc.includes(m))).slice(0, 6);
  }, [swapFor]);
  const grouped = !q && !muscle;
  return (
    <View style={{ gap: 12 }}>
      <SearchField placeholder="Procurar por nome ou músculo" value={q} onChangeText={setQ} onSubmit={setQ} />
      <Chips>
        <Chip label="Todos os locais" active={!local} onPress={() => setLocal('')} />
        {(Object.keys(LOCAL_LABEL) as Local[]).map((l) => <Chip key={l} label={LOCAL_LABEL[l]} active={local === l} onPress={() => setLocal(l)} />)}
      </Chips>
      <Chips>
        <Chip label="Todos os músculos" active={!muscle} onPress={() => setMuscle('')} />
        <Chip label="Judo e jiu-jitsu" active={muscle === 'luta'} onPress={() => setMuscle('luta')} />
        {Object.entries(MUSCULOS).map(([k, v]) => <Chip key={k} label={v} active={muscle === k} onPress={() => setMuscle(k)} />)}
      </Chips>
      {alternatives.length > 0 && (
        <>
          <SectionTitle>Alternativas para o mesmo músculo</SectionTitle>
          <View>{alternatives.map((e, i) => <ExRow key={e.id} e={e} first={i === 0} onPress={() => onPick(e)} right={pickLabel ? <Pill label={pickLabel} /> : undefined} />)}</View>
        </>
      )}
      {mine.length > 0 && (
        <>
          <SectionTitle action={<Pressable onPress={() => setCustom(null)} hitSlop={8} accessibilityRole="button"><T size={14} weight="600" style={{ color: theme.accent }}>Criar</T></Pressable>}>Os seus exercícios</SectionTitle>
          <View>{mine.map((e, i) => <ExRow key={e.id} e={e} first={i === 0} onPress={() => onPick(e)} right={!pickLabel ? <Pill label="Editar" onPress={() => setCustom(e)} /> : <Pill label={pickLabel} />} />)}</View>
        </>
      )}
      {!list.length && !mine.length ? (
        <EmptyState title="Nenhum exercício encontrado" hint="Experimente outro nome ou retire um filtro." action={{ label: 'Limpar filtros', onPress: () => { setQ(''); setMuscle(''); setLocal(''); } }} />
      ) : grouped ? (
        ORDER.map((p) => {
          const items = list.filter((e) => e.padrao === p);
          if (!items.length) return null;
          return (
            <View key={p} style={{ gap: 2 }}>
              <SectionTitle>{PADRAO_LABEL[p]}</SectionTitle>
              {items.map((e, i) => <ExRow key={e.id} e={e} first={i === 0} onPress={() => onPick(e)} right={pickLabel ? <Pill label={pickLabel} /> : undefined} />)}
            </View>
          );
        })
      ) : (
        <View>
          <Label style={{ marginBottom: 4 }}>{`${list.length} ${list.length === 1 ? 'exercício' : 'exercícios'}`}</Label>
          {list.map((e, i) => <ExRow key={e.id} e={e} first={i === 0} onPress={() => onPick(e)} right={pickLabel ? <Pill label={pickLabel} /> : undefined} />)}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        {!mine.length && <BigButton kind="ghost" label="Criar exercício" onPress={() => setCustom(null)} style={{ flex: 1 }} />}
        <BigButton kind="ghost" label="Base completa" sub="mais de 800, em inglês" onPress={() => go('workout', 'base', basePick ? { pick: basePick } : {})} style={{ flex: 1 }} />
      </View>
      <T size={12} muted>Imagens: free-exercise-db, domínio público. Instruções escritas para o NOTHING.</T>
      <CustomSheet visible={custom !== undefined} initial={custom} onClose={() => setCustom(undefined)} />
    </View>
  );
}

/** Separador Exercícios. */
export function Exercicios() {
  const { go } = useNav();
  return <Library onPick={(e) => go('workout', 'exercicio', { id: e.id, ex: 'nome' in e ? undefined : e })} />;
}

/** Escolher um exercício para o treino em curso, uma rotina ou para trocar. */
export function Biblioteca({ params }: ScreenProps) {
  const { back } = useNav();
  const w = useWorkout();
  const pick: PickTarget | undefined = params.pick;
  const swapUid = pick?.kind === 'swap' ? pick.exUid : null;
  const swapEx = swapUid ? w.active?.exercises.find((e) => e.uid === swapUid)?.ex : null;
  const choose = (e: CatEx | ExRef) => {
    const ref: ExRef = 'nome' in e ? refOfCat(e as CatEx) : (e as ExRef);
    if (pick) { pickExercise(pick, ref); tap('success'); back(); }
  };
  const title = pick?.kind === 'swap' ? 'Trocar exercício' : pick?.kind === 'routine' ? 'Juntar à rotina' : pick ? 'Juntar ao treino' : 'Exercícios';
  return (
    <Screen title={title}>
      {swapEx && <T size={14} muted>{`Em vez de ${displayName(swapEx)}. As séries já feitas ficam guardadas.`}</T>}
      <Library onPick={choose} pickLabel={pick ? (pick.kind === 'swap' ? 'Trocar' : 'Juntar') : undefined} swapFor={swapEx?.id} initialMuscle={params.muscle ?? ''} basePick={pick} />
    </Screen>
  );
}

/** Ficha do exercício: demonstração, passos, recordes e evolução. */
export function ExercicioScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const { width } = useWindowDimensions();
  const w = useWorkout();
  const cat = catById(params.id ?? params.ex?.id ?? '');
  const ref: ExRef | null = cat ? refOfCat(cat) : (params.ex as ExRef) ?? null;
  const [routinePick, setRoutinePick] = useState(false);
  const [log, setLog] = useState<{ reps: number; kg: number } | null>(null);
  if (!ref) return <Screen title="Exercício"><EmptyState title="Exercício não encontrado" hint="Volte à lista e escolha outro." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const rec = recordsFor(ref.id, w.sessions);
  const series = rmSeries(ref.id, w.sessions).slice(-12);
  const history = w.sessions.filter((s) => s.exercises.some((e) => e.ex.id === ref.id)).length;
  const toSession = () => { pickExercise({ kind: 'session' }, ref); tap('success'); go('workout', 'agora'); };
  return (
    <Screen title="Exercício">
      <ExImage images={cat?.img ?? [ref.image]} seed={ref.id} size={Math.min(width - 40, 560)} radius={theme.r.l} animate label={`Demonstração de ${displayName(ref)}`} />
      <Dot size={30} accessibilityRole="header">{displayName(ref)}</Dot>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {ref.muscles.map((m) => <Pill key={m} tone="ink" label={MUSCULOS[m] ?? m} />)}
        {(ref.secondary ?? []).slice(0, 3).map((m) => <Pill key={m} label={MUSCULOS[m] ?? m} />)}
        {!!ref.equipment && <Pill label={EQUIP[ref.equipment] ?? ref.equipment} />}
        {cat && <Pill label={NIVEL[cat.nivel]} />}
      </View>

      {cat ? (
        <View style={{ gap: 12, marginTop: 4 }}>
          <Label>Como se faz</Label>
          {cat.passos.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 14 }}>
              <Dot size={20} color={theme.accent}>{String(i + 1)}</Dot>
              <T size={16} style={{ flex: 1, lineHeight: 24 }}>{p}</T>
            </View>
          ))}
          {!!cat.dica && <T size={14} muted>{cat.dica}</T>}
        </View>
      ) : !!ref.description && <T size={15}>{ref.description}</T>}

      {history > 0 && (
        <View style={{ gap: 12, marginTop: 8 }}>
          <Label>Os seus números</Label>
          <View style={{ flexDirection: 'row', gap: 22, flexWrap: 'wrap' }}>
            {rec.kg > 0 && <Num value={fmtKg(rec.kg)} unit="kg" size={34} label="Melhor carga" />}
            {rec.rm > 0 && <Num value={fmtKg(Math.round(rec.rm))} unit="kg" size={34} label="1RM estimado" color={theme.accent} />}
            {rec.kg === 0 && rec.reps > 0 && <Num value={String(rec.reps)} size={34} label="Mais repetições" />}
            {rec.seconds > 0 && ref.kind !== 'forca' && <Num value={String(rec.seconds)} unit="s" size={34} label="Mais tempo" />}
            <Num value={String(history)} size={34} label="Treinos" />
          </View>
          {series.length > 1 && series.some((s) => s.rm > 0) && (
            <View style={{ gap: 6 }}>
              <Label>1RM estimado por treino</Label>
              <DotColumns values={series.map((s) => s.rm)} labels={series.map((s) => { const d = new Date(s.t); return `${d.getDate()}/${d.getMonth() + 1}`; })} format={(v) => `${fmtKg(Math.round(v))} kg`} />
            </View>
          )}
        </View>
      )}

      <BigButton label={w.active ? 'Juntar ao treino em curso' : 'Começar um treino com este'} onPress={toSession} style={{ marginTop: 8 }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <BigButton kind="ghost" label="Pôr numa rotina" onPress={() => (w.routines.length ? setRoutinePick(true) : Alert.alert('Sem rotinas', 'Crie primeiro uma rotina no separador Planos.'))} style={{ flex: 1 }} />
        {ref.kind === 'forca' && <BigButton kind="ghost" label="Registar série" onPress={() => setLog({ reps: 10, kg: rec.kg || 0 })} style={{ flex: 1 }} />}
      </View>
      <HealthNote />
      <Sheet visible={routinePick} onClose={() => setRoutinePick(false)}>
        <Dot size={22}>Pôr numa rotina</Dot>
        {w.routines.map((r) => <BigButton key={r.id} kind="ghost" label={r.name} onPress={() => { pickExercise({ kind: 'routine', routineId: r.id }, ref); setRoutinePick(false); tap('success'); }} />)}
      </Sheet>
      <Sheet visible={!!log} onClose={() => setLog(null)}>
        <Dot size={22}>Registar série</Dot>
        <T size={13} muted>Fica no treino livre de hoje, com o histórico e os recordes.</T>
        {log && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Stepper label="Carga" value={log.kg} step={2.5} unit="kg" onChange={(v) => setLog({ ...log, kg: v })} />
            <Stepper label="Repetições" value={log.reps} step={1} decimals={false} onChange={(v) => setLog({ ...log, reps: v })} />
          </View>
        )}
        <BigButton label="Guardar" onPress={() => {
          if (!log || !log.reps) return;
          const pr = quickLog(ref, { reps: log.reps, kg: log.kg, seconds: 0, km: 0 });
          tap('success'); setLog(null);
          if (pr) Alert.alert('Novo recorde', `${displayName(ref)}: ${log.reps} repetições${log.kg ? ` com ${fmtKg(log.kg)} kg` : ''}.`);
        }} />
      </Sheet>
    </Screen>
  );
}

const NONE = {};
/** Criar ou editar um exercício próprio. */
function CustomSheet({ visible, onClose, initial }: { visible: boolean; onClose: () => void; initial?: ExRef | null }) {
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState('chest');
  const [kind, setKind] = useState<ExKind>('forca');
  const [equip, setEquip] = useState('body only');
  const [desc, setDesc] = useState('');
  const [seen, setSeen] = useState<unknown>(NONE);
  if (visible && seen !== initial) {
    setSeen(initial);
    setName(initial?.name ?? ''); setMuscle(initial?.muscles[0] ?? 'chest'); setKind(initial?.kind ?? 'forca'); setEquip(initial?.equipment ?? 'body only'); setDesc(initial?.description ?? '');
  }
  const commit = () => {
    if (!name.trim()) { Alert.alert('Falta o nome', 'Dê um nome ao exercício.'); return; }
    saveCustom({ id: initial?.id ?? `custom-${uid()}`, name: name.trim(), muscles: [muscle], equipment: equip, kind, custom: true, description: desc.trim(), image: null });
    setSeen(NONE);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={() => { setSeen(NONE); onClose(); }}>
      <Dot size={22}>{initial ? 'Exercício próprio' : 'Novo exercício'}</Dot>
      <Field value={name} onChangeText={setName} placeholder="Nome do exercício" accessibilityLabel="Nome do exercício" />
      <Label>Músculo principal</Label>
      <Chips>{Object.entries(MUSCULOS).map(([k, v]) => <Chip key={k} label={v} active={muscle === k} onPress={() => setMuscle(k)} />)}</Chips>
      <Label>Registo</Label>
      <Chips>{(Object.keys(KIND_LABEL) as ExKind[]).map((k) => <Chip key={k} label={KIND_LABEL[k]} active={kind === k} onPress={() => setKind(k)} />)}</Chips>
      <Label>Equipamento</Label>
      <Chips>{Object.entries(EQUIP).map(([k, v]) => <Chip key={k} label={v} active={equip === k} onPress={() => setEquip(k)} />)}</Chips>
      <Field value={desc} onChangeText={setDesc} placeholder="Como se faz (opcional)" multiline accessibilityLabel="Descrição" />
      <BigButton label="Guardar" onPress={commit} />
      {initial && <BigButton kind="ghost" label="Apagar exercício" onPress={() => { removeCustom(initial.id); setSeen(NONE); onClose(); }} />}
    </Sheet>
  );
}

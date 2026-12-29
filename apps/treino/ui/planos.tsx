// Separador Planos, programas por objectivo e plano semanal.
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Dot, Field, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { PLANS } from '@nothing/services/offline';
import { DIAS, Group, Line, addDays, fmtDay, todayISO, uid } from '@nothing/services/productivity/shared';
import { adoptProgram, createFromTemplate, displayName, duplicateRoutine, plannedFor, removeRoutine, saveRoutine, setOverride, setPlanDay, templateNames, useWorkout, type Routine } from '../store';
import { gerarPrograma, OBJECTIVOS } from '../logica/planos';
import { LOCAL_LABEL, NIVEL_LABEL, OBJECTIVO_LABEL, musclesPt, type Local, type Nivel, type Objectivo, type Perfil } from '../logica/tipos';
import { BigButton, Choice, Label, Panel, Pill, Seg } from './estilo';
import { HealthNote, useStart } from './comum';
import { estimateMin } from './hoje';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PITCH: Record<Objectivo, string> = {
  hipertrofia: '8 a 12 repetições, progressão dupla', forca: 'Compostos pesados, progressão linear', perda: 'Circuitos de corpo inteiro', resistencia: 'Circuitos com muitas repetições',
  artes: 'Força, pega e condição para o tatami', corrida: 'Corridas fáceis, séries e força', mobilidade: 'Posições lentas e amplitude',
};

const musclesOf = (r: Routine) => {
  const m: string[] = [];
  for (const it of r.items) for (const x of it.ex.muscles) if (!m.includes(x)) m.push(x);
  return musclesPt(m.slice(0, 3));
};

export function Planos() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const start = useStart();
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [menu, setMenu] = useState<Routine | null>(null);
  const today = todayISO();
  const hasPlan = Object.values(w.plan.days).some(Boolean);

  const createEmpty = () => {
    const r: Routine = { id: uid(), name: name.trim() || 'Rotina nova', items: [], progression: 'dupla', step: 2.5, createdAt: Date.now() };
    saveRoutine(r);
    setNewOpen(false); setName('');
    go('workout', 'rotina', { id: r.id });
  };

  return (
    <View style={{ gap: 18 }}>
      {/* O plano da semana, numa linha. */}
      <Panel onPress={() => go('workout', 'plano')} label="Editar o plano semanal">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>{hasPlan ? 'O seu plano semanal' : 'Plano semanal'}</Label>
          <T size={13} muted>Editar</T>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 14 }}>
          {WEEK.map((d) => {
            const date = addDays(today, ((d - new Date().getDay()) + 7) % 7);
            const r = plannedFor(date, w);
            const isToday = d === new Date().getDay();
            return (
              <View key={d} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <T size={11} weight={isToday ? '700' : '400'} style={{ color: isToday ? theme.ink : theme.muted }}>{SHORT[d]}</T>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: r ? (isToday ? theme.accent : theme.invert) : 'transparent', borderWidth: r ? 0 : 1, borderColor: theme.line }}>
                  <T size={13} weight="700" style={{ color: r ? (isToday ? theme.accentInk : theme.onInvert) : theme.muted }}>{r ? r.name.trim().charAt(0).toUpperCase() : ''}</T>
                </View>
              </View>
            );
          })}
        </View>
        {!hasPlan && <T size={13} muted style={{ marginTop: 12 }}>Escolha um programa abaixo, ou ponha as suas rotinas nos dias que quiser.</T>}
      </Panel>

      <SectionTitle action={<Pressable onPress={() => { tap(); setNewOpen(true); }} hitSlop={10} accessibilityRole="button"><T size={14} weight="600" style={{ color: theme.accent }}>Nova</T></Pressable>}>Rotinas</SectionTitle>
      {!w.routines.length ? (
        <T size={14} muted>Ainda sem rotinas. Comece por um programa, ou crie uma rotina e junte exercícios.</T>
      ) : (
        <View>
          {w.routines.map((r, i) => (
            <Pressable key={r.id} onPress={() => { tap(); go('workout', 'rotina', { id: r.id }); }} onLongPress={() => { tap('warn'); setMenu(r); }} accessibilityRole="button" accessibilityHint="Toque longo para mais opções"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ flex: 1, gap: 2 }}>
                <T size={16} weight="700" numberOfLines={1}>{r.name}</T>
                <T size={13} muted numberOfLines={1}>{r.items.length ? `${r.items.length} exercícios, ${estimateMin(r.items)} min. ${musclesOf(r)}` : 'Sem exercícios'}</T>
              </View>
              {r.items.length > 0 && <Pill label="Começar" tone="ink" onPress={() => start(r)} />}
            </Pressable>
          ))}
        </View>
      )}

      <SectionTitle>Programas por objectivo</SectionTitle>
      <View>
        {OBJECTIVOS.map((o, i) => (
          <Pressable key={o} onPress={() => { tap(); go('workout', 'programa', { objectivo: o }); }} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: w.perfil.objectivo === o ? theme.accent : theme.line }} />
            <View style={{ flex: 1 }}>
              <T size={16} weight="600">{OBJECTIVO_LABEL[o]}</T>
              <T size={13} muted>{PITCH[o]}</T>
            </View>
            <View style={{ width: 8, height: 8, borderRightWidth: 2, borderTopWidth: 2, borderColor: theme.muted, transform: [{ rotate: '45deg' }] }} />
          </Pressable>
        ))}
      </View>

      <SectionTitle>Circuitos guiados</SectionTitle>
      <Group>
        {PLANS.map((p, i) => (
          <Line key={p.id} last={i === PLANS.length - 1} title={p.name} subtitle={`${p.minutes} min, ${p.level}, ${p.rounds} voltas de ${p.items.length} exercícios`} onPress={() => go('workout', 'session', { planId: p.id })} />
        ))}
      </Group>

      <Sheet visible={newOpen} onClose={() => setNewOpen(false)}>
        <Dot size={22}>Nova rotina</Dot>
        <Field value={name} onChangeText={setName} placeholder="Nome, por exemplo Peito e costas" accessibilityLabel="Nome da rotina" />
        <BigButton label="Criar e juntar exercícios" onPress={createEmpty} />
        <Label>Ou comece com um modelo</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {templateNames().map((n) => <Pill key={n} label={n} onPress={() => { const r = createFromTemplate(n); setNewOpen(false); if (r) go('workout', 'rotina', { id: r.id }); }} />)}
        </View>
      </Sheet>
      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        <Dot size={22}>{menu?.name ?? ''}</Dot>
        <BigButton kind="solid" label="Começar" onPress={() => { const r = menu; setMenu(null); if (r) start(r); }} />
        <BigButton kind="ghost" label="Duplicar" onPress={() => { const r = menu && duplicateRoutine(menu.id); setMenu(null); if (r) go('workout', 'rotina', { id: r.id }); }} />
        <BigButton kind="ghost" label="Apagar rotina" onPress={() => {
          const r = menu; setMenu(null);
          if (r) Alert.alert('Apagar rotina', `${r.name} sai das rotinas e do plano. Os treinos feitos ficam no histórico.`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => removeRoutine(r.id) }]);
        }} />
      </Sheet>
    </View>
  );
}

/** Programa de um objectivo: ajustes, pré-visualização e adopção. */
export function ProgramaScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back } = useNav();
  const w = useWorkout();
  const start = useStart();
  const [p, setP] = useState<Perfil>({ ...w.perfil, objectivo: (params.objectivo as Objectivo) ?? w.perfil.objectivo });
  const prog = useMemo(() => { let i = 0; return gerarPrograma(p, () => `pre${i++}`); }, [p]);
  const set = (x: Partial<Perfil>) => setP((c) => ({ ...c, ...x }));
  const use = (startNow: boolean) => {
    const run = () => { const res = adoptProgram(p); if (startNow) start(res.today ?? res.routines[0] ?? null); else back(); };
    if (Object.values(w.plan.days).some(Boolean)) {
      Alert.alert('Trocar de plano', 'O plano semanal passa a ser este. As rotinas antigas e o histórico ficam.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Trocar', onPress: run }]);
    } else run();
  };
  return (
    <Screen title={OBJECTIVO_LABEL[p.objectivo]}>
      <T size={15} muted>{prog.descricao}</T>
      <Label>Onde</Label>
      <View style={{ gap: 8 }}>{(Object.keys(LOCAL_LABEL) as Local[]).map((l) => <Choice key={l} title={LOCAL_LABEL[l]} on={p.local === l} onPress={() => set({ local: l })} />)}</View>
      <Label>Dias por semana</Label>
      <Seg value={String(p.dias) as any} options={['2', '3', '4', '5', '6'].map((k) => ({ key: k, label: k }))} onChange={(k) => set({ dias: parseInt(k, 10) })} />
      <Label>Experiência</Label>
      <Seg value={p.nivel} options={(Object.keys(NIVEL_LABEL) as Nivel[]).map((k) => ({ key: k, label: NIVEL_LABEL[k] }))} onChange={(k) => set({ nivel: k })} />
      <Label>Minutos</Label>
      <Seg value={String(p.minutos) as any} options={['30', '45', '60', '75'].map((k) => ({ key: k, label: k }))} onChange={(k) => set({ minutos: parseInt(k, 10) })} />
      <SectionTitle>{`${prog.routines.length} ${prog.routines.length === 1 ? 'rotina' : 'rotinas'}`}</SectionTitle>
      {prog.routines.map((r) => (
        <View key={r.id} style={{ gap: 6, paddingVertical: 10, borderTopWidth: 1, borderColor: theme.line }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T size={16} weight="700">{r.name}</T>
            <T size={13} muted>{`${estimateMin(r.items)} min`}</T>
          </View>
          {r.items.map((it) => (
            <View key={it.uid} style={{ flexDirection: 'row', gap: 8 }}>
              {it.group ? <View style={{ width: 2, backgroundColor: theme.accent, borderRadius: 1 }} /> : <View style={{ width: 2 }} />}
              <T size={14} style={{ flex: 1 }} numberOfLines={1}>{displayName(it.ex)}</T>
              <T size={13} muted>{it.ex.kind === 'forca' ? `${it.sets} x ${it.reps}${it.repsMax ? ` a ${it.repsMax}` : ''}` : it.seconds >= 120 ? `${Math.round(it.seconds / 60)} min` : `${it.sets} x ${it.seconds} s`}</T>
            </View>
          ))}
        </View>
      ))}
      <HealthNote />
      <BigButton label="Usar este plano e começar" onPress={() => use(true)} />
      <BigButton kind="ghost" label="Só guardar o plano" onPress={() => use(false)} />
    </Screen>
  );
}

/** Plano semanal: rotina por dia da semana e trocas só para um dia (sem mudar o plano). */
export function PlanoScreen() {
  const { theme } = useTheme();
  const w = useWorkout();
  const [pick, setPick] = useState<{ kind: 'day'; d: number } | { kind: 'date'; date: string } | null>(null);
  const today = todayISO();
  const next7 = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const choose = (id: string | null) => {
    if (!pick) return;
    if (pick.kind === 'day') setPlanDay(pick.d, id); else setOverride(pick.date, id);
    setPick(null);
  };
  const nameOf = (id: string | null | undefined) => (id ? w.routines.find((r) => r.id === id)?.name ?? 'Descanso' : 'Descanso');
  return (
    <Screen title="Plano semanal">
      <SectionTitle>Todas as semanas</SectionTitle>
      <Group>
        {WEEK.map((d, i) => <Line key={d} last={i === 6} title={DIAS[d].charAt(0).toUpperCase() + DIAS[d].slice(1)} subtitle={nameOf(w.plan.days[String(d)])} onPress={() => setPick({ kind: 'day', d })} />)}
      </Group>
      <SectionTitle>Só nos próximos dias</SectionTitle>
      <T size={13} muted>Mude um treino de dia sem mexer no plano: por exemplo, passar o de hoje para amanhã.</T>
      <Group>
        {next7.map((date, i) => {
          const o = date in w.plan.overrides;
          const r = plannedFor(date, w);
          return <Line key={date} last={i === 6} title={fmtDay(date)} subtitle={`${r ? r.name : 'Descanso'}${o ? ', trocado' : ''}`} onPress={() => setPick({ kind: 'date', date })} right={o ? <Pill label="Repor" onPress={() => setOverride(date, undefined)} /> : undefined} />;
        })}
      </Group>
      <Sheet visible={!!pick} onClose={() => setPick(null)}>
        <Dot size={22}>{pick?.kind === 'day' ? DIAS[pick.d] : pick ? fmtDay(pick.date) : ''}</Dot>
        <View style={{ gap: 8 }}>
          <Choice title="Descanso" on={false} onPress={() => choose(null)} />
          {w.routines.map((r) => <Choice key={r.id} title={r.name} sub={`${r.items.length} exercícios`} on={false} onPress={() => choose(r.id)} />)}
        </View>
        {!w.routines.length && <T size={14} muted>Crie primeiro uma rotina no separador Planos.</T>}
        <View style={{ height: 8, backgroundColor: theme.bg }} />
      </Sheet>
    </Screen>
  );
}

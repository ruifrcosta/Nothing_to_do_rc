// Separador Planos, programas por objectivo e plano semanal.
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Dot, Field, Screen, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { PLANS } from '@nothing/services/offline';
import { DIAS, Group, Line, addDays, fmtDay, todayISO, uid } from '@nothing/services/productivity/shared';
import { adoptProgram, createFromTemplate, displayName, duplicateRoutine, plannedFor, removeRoutine, saveRoutine, setOverride, setPlanDay, templateNames, useWorkout, type Routine } from '../store';
import { gerarPrograma, OBJECTIVOS } from '../logica/planos';
import { LOCAL_LABEL, NIVEL_LABEL, OBJECTIVO_LABEL, musclesPt, type Local, type Nivel, type Objectivo, type Perfil } from '../logica/tipos';
import { BigButton, Choice, Label, Panel, Pill, Seg } from './estilo';
import { HealthNote, useStart } from './comum';
import { estimateMin } from './hoje';
import { tTreino } from '../i18n';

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
    <View style={{ gap: 20 }}>
      {/* O plano da semana, numa linha. */}
      <Panel onPress={() => go('workout', 'plano')} label={tTreino('ui_planos.editar_plano_semanal')}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>{hasPlan ? tTreino('ui_planos.seu_plano_semanal') : tTreino('ui_planos.plano_semanal')}</Label>
          <T size={13} muted>{tTreino('ui_planos.editar')}</T>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          {WEEK.map((d) => {
            const date = addDays(today, ((d - new Date().getDay()) + 7) % 7);
            const r = plannedFor(date, w);
            const isToday = d === new Date().getDay();
            return (
              <View key={d} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
                <T size={11} weight={isToday ? '700' : '400'} style={{ color: isToday ? theme.ink : theme.muted }}>{SHORT[d]}</T>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: r ? (isToday ? theme.accent : theme.invert) : 'transparent', borderWidth: r ? 0 : 1, borderColor: theme.line }}>
                  <T size={13} weight="700" style={{ color: r ? (isToday ? theme.accentInk : theme.onInvert) : theme.muted }}>{r ? r.name.trim().charAt(0).toUpperCase() : ''}</T>
                </View>
              </View>
            );
          })}
        </View>
        {!hasPlan && <T size={13} muted style={{ marginTop: 12 }}>{tTreino('ui_planos.escolha_programa_abaixo_ou')}</T>}
      </Panel>

      <SectionTitle action={<Pressable onPress={() => { tap(); setNewOpen(true); }} hitSlop={10} accessibilityRole="button"><T size={14} weight="600" style={{ color: theme.accent }}>{tTreino('ui_planos.nova')}</T></Pressable>}>{tTreino('ui_planos.rotinas')}</SectionTitle>
      {!w.routines.length ? (
        <T size={14} muted>{tTreino('ui_planos.ainda_sem_rotinas_comece')}</T>
      ) : (
        <View>
          {w.routines.map((r, i) => (
            <Pressable key={r.id} onPress={() => { tap(); go('workout', 'rotina', { id: r.id }); }} onLongPress={() => { tap('warn'); setMenu(r); }} accessibilityRole="button" accessibilityHint={tTreino('ui_planos.toque_longo_mais_opcoes')}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderTopWidth: i ? 1 : 0, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ flex: 1, gap: 2 }}>
                <T size={16} weight="700" numberOfLines={1}>{r.name}</T>
                <T size={13} muted numberOfLines={1}>{r.items.length ? tTreino('ui_planos.exercicios_min', { itemsLength: r.items.length, v: estimateMin(r.items), v2: musclesOf(r) }) : tTreino('ui_planos.sem_exercicios')}</T>
              </View>
              {r.items.length > 0 && <Pill label={tTreino('ui_planos.comecar')} tone="ink" onPress={() => start(r)} />}
            </Pressable>
          ))}
        </View>
      )}

      <SectionTitle>{tTreino('ui_planos.programas_objectivo')}</SectionTitle>
      <View>
        {OBJECTIVOS.map((o, i) => (
          <Pressable key={o} onPress={() => { tap(); go('workout', 'programa', { objectivo: o }); }} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderTopWidth: i ? 1 : 0, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: w.perfil.objectivo === o ? theme.accent : theme.line }} />
            <View style={{ flex: 1 }}>
              <T size={16} weight="600">{OBJECTIVO_LABEL[o]}</T>
              <T size={13} muted>{PITCH[o]}</T>
            </View>
            <View style={{ width: 8, height: 8, borderRightWidth: 2, borderTopWidth: 2, borderColor: theme.muted, transform: [{ rotate: '45deg' }] }} />
          </Pressable>
        ))}
      </View>

      <SectionTitle>{tTreino('ui_planos.circuitos_guiados')}</SectionTitle>
      <Group>
        {PLANS.map((p, i) => (
          <Line key={p.id} last={i === PLANS.length - 1} title={p.name} subtitle={tTreino('ui_planos.min_voltas_exercicios', { minutes: p.minutes, level: p.level, rounds: p.rounds, itemsLength: p.items.length })} onPress={() => go('workout', 'session', { planId: p.id })} />
        ))}
      </Group>

      <Sheet visible={newOpen} onClose={() => setNewOpen(false)}>
        <Dot size={22}>{tTreino('ui_planos.nova_rotina')}</Dot>
        <Field value={name} onChangeText={setName} placeholder={tTreino('ui_planos.nome_exemplo_peito_costas')} accessibilityLabel={tTreino('ui_planos.nome_rotina')} />
        <BigButton label={tTreino('ui_planos.criar_juntar_exercicios')} onPress={createEmpty} />
        <Label>{tTreino('ui_planos.ou_comece_modelo')}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {templateNames().map((n) => <Pill key={n} label={n} onPress={() => { const r = createFromTemplate(n); setNewOpen(false); if (r) go('workout', 'rotina', { id: r.id }); }} />)}
        </View>
      </Sheet>
      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        <Dot size={22}>{menu?.name ?? ''}</Dot>
        <BigButton kind="solid" label={tTreino('ui_planos.comecar')} onPress={() => { const r = menu; setMenu(null); if (r) start(r); }} />
        <BigButton kind="ghost" label={tTreino('ui_planos.duplicar')} onPress={() => { const r = menu && duplicateRoutine(menu.id); setMenu(null); if (r) go('workout', 'rotina', { id: r.id }); }} />
        <BigButton kind="ghost" label={tTreino('ui_planos.apagar_rotina')} onPress={() => {
          const r = menu; setMenu(null);
          if (r) alerta(tTreino('ui_planos.apagar_rotina'), tTreino('ui_planos.sai_rotinas_plano_treinos', { rName: r.name }), [{ text: tTreino('ui_planos.cancelar'), style: 'cancel' }, { text: tTreino('ui_planos.apagar'), style: 'destructive', onPress: () => removeRoutine(r.id) }]);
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
      alerta(tTreino('ui_planos.trocar_plano'), tTreino('ui_planos.plano_semanal_passa_ser'), [{ text: tTreino('ui_planos.cancelar'), style: 'cancel' }, { text: tTreino('ui_planos.trocar'), onPress: run }]);
    } else run();
  };
  return (
    <Screen title={OBJECTIVO_LABEL[p.objectivo]}>
      <T size={15} muted>{prog.descricao}</T>
      <Label>{tTreino('ui_planos.onde')}</Label>
      <View style={{ gap: 8 }}>{(Object.keys(LOCAL_LABEL) as Local[]).map((l) => <Choice key={l} title={LOCAL_LABEL[l]} on={p.local === l} onPress={() => set({ local: l })} />)}</View>
      <Label>{tTreino('ui_planos.dias_semana')}</Label>
      <Seg value={String(p.dias) as any} options={['2', '3', '4', '5', '6'].map((k) => ({ key: k, label: k }))} onChange={(k) => set({ dias: parseInt(k, 10) })} />
      <Label>{tTreino('ui_planos.experiencia')}</Label>
      <Seg value={p.nivel} options={(Object.keys(NIVEL_LABEL) as Nivel[]).map((k) => ({ key: k, label: NIVEL_LABEL[k] }))} onChange={(k) => set({ nivel: k })} />
      <Label>{tTreino('ui_planos.minutos')}</Label>
      <Seg value={String(p.minutos) as any} options={['30', '45', '60', '75'].map((k) => ({ key: k, label: k }))} onChange={(k) => set({ minutos: parseInt(k, 10) })} />
      <SectionTitle>{`${prog.routines.length} ${prog.routines.length === 1 ? 'rotina' : 'rotinas'}`}</SectionTitle>
      {prog.routines.map((r) => (
        <View key={r.id} style={{ gap: 8, paddingVertical: 12, borderTopWidth: 1, borderColor: theme.line }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T size={16} weight="700">{r.name}</T>
            <T size={13} muted>{`${estimateMin(r.items)} min`}</T>
          </View>
          {r.items.map((it) => (
            <View key={it.uid} style={{ flexDirection: 'row', gap: 8 }}>
              {it.group ? <View style={{ width: 2, backgroundColor: theme.accent, borderRadius: 1 }} /> : <View style={{ width: 2 }} />}
              <T size={14} style={{ flex: 1 }} numberOfLines={1}>{displayName(it.ex)}</T>
              <T size={13} muted>{it.ex.kind === 'forca' ? `${it.sets} x ${it.reps}${it.repsMax ? ` a ${it.repsMax}` : ''}` : it.seconds >= 120 ? `${Math.round(it.seconds / 60)} min` : tTreino('ui_planos.x_s', { sets: it.sets, seconds: it.seconds })}</T>
            </View>
          ))}
        </View>
      ))}
      <HealthNote />
      <BigButton label={tTreino('ui_planos.usar_este_plano_comecar')} onPress={() => use(true)} />
      <BigButton kind="ghost" label={tTreino('ui_planos.so_guardar_plano')} onPress={() => use(false)} />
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
    <Screen title={tTreino('ui_planos.plano_semanal')}>
      <SectionTitle>{tTreino('ui_planos.todas_semanas')}</SectionTitle>
      <Group>
        {WEEK.map((d, i) => <Line key={d} last={i === 6} title={DIAS[d].charAt(0).toUpperCase() + DIAS[d].slice(1)} subtitle={nameOf(w.plan.days[String(d)])} onPress={() => setPick({ kind: 'day', d })} />)}
      </Group>
      <SectionTitle>{tTreino('ui_planos.so_nos_proximos_dias')}</SectionTitle>
      <T size={13} muted>{tTreino('ui_planos.mude_treino_dia_sem')}</T>
      <Group>
        {next7.map((date, i) => {
          const o = date in w.plan.overrides;
          const r = plannedFor(date, w);
          return <Line key={date} last={i === 6} title={fmtDay(date)} subtitle={`${r ? r.name : 'Descanso'}${o ? ', trocado' : ''}`} onPress={() => setPick({ kind: 'date', date })} right={o ? <Pill label={tTreino('ui_planos.repor')} onPress={() => setOverride(date, undefined)} /> : undefined} />;
        })}
      </Group>
      <Sheet visible={!!pick} onClose={() => setPick(null)}>
        <Dot size={22}>{pick?.kind === 'day' ? DIAS[pick.d] : pick ? fmtDay(pick.date) : ''}</Dot>
        <View style={{ gap: 8 }}>
          <Choice title={tTreino('ui_planos.descanso')} on={false} onPress={() => choose(null)} />
          {w.routines.map((r) => <Choice key={r.id} title={r.name} sub={`${r.items.length} exercícios`} on={false} onPress={() => choose(r.id)} />)}
        </View>
        {!w.routines.length && <T size={14} muted>{tTreino('ui_planos.crie_primeiro_rotina_separador')}</T>}
        <View style={{ height: 8, backgroundColor: theme.bg }} />
      </Sheet>
    </Screen>
  );
}

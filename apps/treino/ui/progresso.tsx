// Separador Progresso, peso e medidas, histórico com calendário, detalhe e resumo de um treino.
import React, { useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { withAlpha } from '@nothing/core/temas/cor';
import { Dot, EmptyState, Field, Screen, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { LineChart, MESES, todayISO } from '@nothing/services/productivity/shared';
import { useBodyNumbersAllowed } from '@nothing/services/treino/ponte';
import { addBody, addMeasure, displayName, removeBody, removeMeasure, removeSession, restoreSession, setPrefs, updateSession, useWorkout, type Measure, type WorkoutSession } from '../store';
import { dayKey, monthGrid, personalRecords, prsIn, trainingDays, weekStart, weeklyStreak } from '../logica/registos';
import { mapLevels, muscleSets, sessionMinutes, sessionSets, sessionVolume, untrained } from '../logica/volume';
import { workSets } from '../logica/progressao';
import { MEASURE_LABEL, SET_SHORT, musclePt } from '../logica/tipos';
import { BigButton, Hair, Label, Num, Pill, Seg, Stepper, fmtInt, fmtKg, parseNum } from './estilo';
import { BodyMap, DotColumns } from './graficos';
import { shareSession } from './partilhar';
import { sessoesCsv } from '../logica/exportar';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';
import { tTreino } from '../i18n';
import { formatDate } from '@nothing/core/i18n';

const DAY = 86400000;
const LETTERS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

export function Progresso() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const [period, setPeriod] = useState<'semana' | 'mes' | 'tudo'>('semana');
  const now = Date.now();
  const days = useMemo(() => trainingDays(w.sessions, w.circuits), [w.sessions, w.circuits]);
  const streak = weeklyStreak(days, w.prefs.weeklyTarget ?? 3);
  const from = period === 'semana' ? new Date(weekStart(now) + 'T00:00').getTime() : period === 'mes' ? now - 30 * DAY : 0;
  const weeks = period === 'semana' ? 1 : period === 'mes' ? 30 / 7 : Math.max(1, (now - (w.sessions[0]?.startedAt ?? now)) / (7 * DAY));
  const sets = useMemo(() => muscleSets(w.sessions, from), [w.sessions, from]);
  const levels = useMemo(() => mapLevels(sets, weeks), [sets, weeks]);
  const prs = useMemo(() => personalRecords(w.sessions).slice(0, 6), [w.sessions]);
  const left = untrained(muscleSets(w.sessions, now - 14 * DAY));
  // Volume das últimas 8 semanas.
  const weekVol = useMemo(() => {
    const out: number[] = [];
    const labels: string[] = [];
    for (let i = 7; i >= 0; i--) {
      const ws = new Date(weekStart(now - i * 7 * DAY) + 'T00:00').getTime();
      out.push(w.sessions.filter((s) => s.startedAt >= ws && s.startedAt < ws + 7 * DAY).reduce((a, s) => a + sessionVolume(s), 0));
      const d = new Date(ws);
      labels.push(`${d.getDate()}/${d.getMonth() + 1}`);
    }
    return { out, labels };
  }, [w.sessions]);
  const monthCount = [...days.keys()].filter((d) => d >= todayISO().slice(0, 8) + '01').length;
  const prs30 = w.sessions.filter((s) => s.startedAt >= now - 30 * DAY).reduce((a, s) => a + prsIn(s), 0);

  if (!w.sessions.length && !w.circuits.length) {
    return (
      <View style={{ gap: 16 }}>
        <Dot size={36}>{tTreino('ui_progresso.ainda_sem_treinos')}</Dot>
        <T size={15} muted>{tTreino('ui_progresso.depois_primeiro_treino_aparecem')}</T>
        <BigButton kind="ghost" label={tTreino('ui_progresso.peso_medidas')} onPress={() => go('workout', 'corpo')} />
      </View>
    );
  }

  return (
    <View style={{ gap: 24 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Num value={String(monthCount)} label={tTreino('ui_progresso.dias_este_mes')} size={40} />
        <Num value={String(streak.weeks)} label={streak.weeks === 1 ? tTreino('ui_progresso.semana_cumprida') : tTreino('ui_progresso.semanas_seguidas')} size={40} />
        <Num value={String(prs30)} label={tTreino('ui_progresso.recordes_30_dias')} size={40} color={prs30 ? theme.accent : undefined} />
      </View>
      <T size={13} muted>{tTreino('ui_progresso.semana_conta_quando_faz', { target: streak.target })}</T>

      <SectionTitle>{tTreino('ui_progresso.mapa_corpo')}</SectionTitle>
      <Seg value={period} options={[{ key: 'semana', get label() { return tTreino('ui_progresso.semana'); } }, { key: 'mes', get label() { return tTreino('ui_progresso.30_dias'); } }, { key: 'tudo', get label() { return tTreino('ui_progresso.tudo'); } }]} onChange={setPeriod} />
      <BodyMap levels={levels} size={7} />
      <View style={{ gap: 4 }}>
        {Object.entries(sets).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([m, v]) => (
          <View key={m} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
            <T size={14}>{musclePt(m)}</T>
            <T size={14} muted>{tTreino('ui_progresso.series_semana', { v: String(Math.round((v / weeks) * 10) / 10).replace('.', ',') })}</T>
          </View>
        ))}
      </View>
      {left.length > 0 && <T size={13} muted>{tTreino('ui_progresso.sem_treino_nas_ultimas', { v: left.map(musclePt).join(', ') })}</T>}

      <SectionTitle>{tTreino('ui_progresso.volume_semana')}</SectionTitle>
      <DotColumns values={weekVol.out} labels={weekVol.labels} format={(v) => `${fmtInt(v)} kg`} />

      <SectionTitle action={<Pressable onPress={() => go('workout', 'historico')} hitSlop={8} accessibilityRole="button"><T size={14} weight="600" style={{ color: theme.accent }}>{tTreino('ui_progresso.historico')}</T></Pressable>}>{tTreino('ui_progresso.calendario')}</SectionTitle>
      <MonthDots days={days} />

      {prs.length > 0 && (
        <>
          <SectionTitle action={<Pressable onPress={() => go('workout', 'recordes')} hitSlop={8} accessibilityRole="button"><T size={14} weight="600" style={{ color: theme.accent }}>{tTreino('ui_progresso.todos')}</T></Pressable>}>{tTreino('ui_progresso.recordes')}</SectionTitle>
          <View>
            {prs.map((p, i) => (
              <Pressable key={p.ex.id} onPress={() => { tap(); go('workout', 'exercicio', { id: p.ex.id, ex: p.ex }); }} accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.line, gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <T size={15} weight="600" numberOfLines={1}>{displayName(p.ex)}</T>
                  <T size={12} muted>{p.rm ? tTreino('ui_progresso.1rm_estimado_kg', { v: fmtKg(Math.round(p.rm)) }) : `${p.sessions} treinos`}</T>
                </View>
                <Dot size={22}>{p.kg ? `${fmtKg(p.kg)} x ${p.reps}` : p.seconds && !p.reps ? `${p.seconds} s` : `${p.reps}`}</Dot>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Hair />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <BigButton kind="ghost" label={tTreino('ui_progresso.peso_medidas')} onPress={() => go('workout', 'corpo')} style={{ flex: 1 }} />
        <BigButton kind="ghost" label={tTreino('ui_progresso.historico')} onPress={() => go('workout', 'historico')} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** Calendário do mês em pontos: dias com treino na cor de destaque. */
function MonthDots({ days }: { days: Map<string, number> }) {
  const { theme } = useTheme();
  const [offset, setOffset] = useState(0);
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  const grid = monthGrid(d.getFullYear(), d.getMonth());
  const today = todayISO();
  const count = grid.flat().filter((x) => x && days.has(x)).length;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={() => { tap('select'); setOffset(offset - 1); }} hitSlop={12} accessibilityRole="button" accessibilityLabel={tTreino('ui_progresso.mes_anterior')} style={{ width: 44, height: 36, justifyContent: 'center' }}>
          <View style={{ width: 9, height: 9, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginLeft: 8 }} />
        </Pressable>
        <T size={15} weight="600">{tTreino('ui_progresso.de', { v: MESES[d.getMonth()], d: d.getFullYear(), count, v2: count === 1 ? 'dia' : 'dias' })}</T>
        <Pressable onPress={() => { if (offset < 0) { tap('select'); setOffset(offset + 1); } }} hitSlop={12} accessibilityRole="button" accessibilityLabel={tTreino('ui_progresso.mes_seguinte')} style={{ width: 44, height: 36, justifyContent: 'center', alignItems: 'flex-end', opacity: offset < 0 ? 1 : 0.3 }}>
          <View style={{ width: 9, height: 9, borderRightWidth: 2, borderTopWidth: 2, borderColor: theme.ink, transform: [{ rotate: '45deg' }], marginRight: 8 }} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>{LETTERS.map((l, i) => <T key={i} size={11} muted style={{ flex: 1, textAlign: 'center' }}>{l}</T>)}</View>
      {grid.map((wk, i) => (
        <View key={i} style={{ flexDirection: 'row' }}>
          {wk.map((x, j) => (
            <View key={j} style={{ flex: 1, alignItems: 'center', height: 34, justifyContent: 'center' }} accessibilityLabel={x ? `${x}${days.has(x) ? ', treinou' : ''}` : undefined}>
              {x && <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: days.has(x) ? theme.accent : 'transparent', borderWidth: x === today ? 1.5 : 0, borderColor: theme.ink }}>
                <T size={11} style={{ color: days.has(x) ? theme.accentInk : x > today ? withAlpha(theme.ink, 0.3) : theme.muted }}>{String(parseInt(x.slice(8), 10))}</T>
              </View>}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Todos os recordes pessoais. */
export function RecordesScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const prs = useMemo(() => personalRecords(w.sessions), [w.sessions]);
  return (
    <Screen title={tTreino('ui_progresso.recordes')}>
      {!prs.length ? <EmptyState title={tTreino('ui_progresso.ainda_sem_recordes')} hint={tTreino('ui_progresso.recordes_aparecem_depois_primeiro')} /> : prs.map((p, i) => (
        <Pressable key={p.ex.id} onPress={() => go('workout', 'exercicio', { id: p.ex.id, ex: p.ex })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.line, gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T size={15} weight="600">{displayName(p.ex)}</T>
            <T size={12} muted>{`${formatDate(new Date(p.at), { day: 'numeric', month: 'long', year: 'numeric' })}${p.rm ? `, 1RM estimado ${fmtKg(Math.round(p.rm))} kg` : ''}`}</T>
          </View>
          <Dot size={20}>{p.kg ? `${fmtKg(p.kg)} x ${p.reps}` : p.seconds && !p.reps ? `${p.seconds} s` : `${p.reps}`}</Dot>
        </Pressable>
      ))}
    </Screen>
  );
}

/** Peso corporal e medidas. Com a perturbação alimentar marcada na Saúde, mostra só os registos sem tendências nem metas. */
export function CorpoScreen() {
  const { theme } = useTheme();
  const w = useWorkout();
  const allowed = useBodyNumbersAllowed();
  const last = w.body[w.body.length - 1];
  const [kg, setKg] = useState<number>(last?.kg ?? 70);
  const [mOpen, setMOpen] = useState(false);
  const [m, setM] = useState<Measure>({ date: todayISO() });
  const series = w.body.slice(-20);
  const goal = w.prefs.goalWeight;
  if (!allowed) {
    return (
      <Screen title={tTreino('ui_progresso.peso_medidas')}>
        <T size={15}>{tTreino('ui_progresso.escolheu_saude_nao_ver')}</T>
        <T size={13} muted>{tTreino('ui_progresso.precisar_apoio_fale_profissional')}</T>
      </Screen>
    );
  }
  return (
    <Screen title={tTreino('ui_progresso.peso_medidas')}>
      {last ? (
        <View style={{ gap: 8 }}>
          <Num value={fmtKg(last.kg)} unit="kg" size={56} label={tTreino('ui_progresso.ultimo_registo', { v: formatDate(new Date(last.date + 'T12:00'), { day: 'numeric', month: 'long', year: 'numeric' }) })} />
        </View>
      ) : <T size={15} muted>{tTreino('ui_progresso.registe_peso_quando_quiser')}</T>}
      {series.length > 1 && <LineChart values={series.map((b) => b.kg)} labels={[series[0].date.slice(5).split('-').reverse().join('/'), series[series.length - 1].date.slice(5).split('-').reverse().join('/')]} goal={goal} format={(v) => `${fmtKg(Math.round(v * 10) / 10)} kg`} />}
      <Stepper label={tTreino('ui_progresso.peso_hoje')} value={kg} step={0.1} unit="kg" onChange={setKg} />
      <BigButton label={tTreino('ui_progresso.registar')} onPress={() => { addBody(kg); tap('success'); }} />
      <SectionTitle>{tTreino('ui_progresso.meta_opcional')}</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <T size={14} style={{ flex: 1 }}>{goal ? tTreino('ui_progresso.meta_kg', { v: fmtKg(goal) }) : tTreino('ui_progresso.sem_meta_linha_grafico')}</T>
        {goal ? <Pill label={tTreino('ui_progresso.tirar')} onPress={() => setPrefs({ goalWeight: null })} /> : <Pill label={tTreino('ui_progresso.usar_peso_actual')} onPress={() => setPrefs({ goalWeight: kg })} />}
      </View>
      <SectionTitle action={<Pressable onPress={() => { setM({ date: todayISO() }); setMOpen(true); }} hitSlop={8} accessibilityRole="button"><T size={14} weight="600" style={{ color: theme.accent }}>{tTreino('ui_progresso.registar')}</T></Pressable>}>{tTreino('ui_progresso.medidas')}</SectionTitle>
      {!w.measures.length ? <T size={13} muted>{tTreino('ui_progresso.cintura_peito_anca_braco')}</T> : (
        [...w.measures].reverse().slice(0, 8).map((x, i) => (
          <Pressable key={x.date} onLongPress={() => alerta(tTreino('ui_progresso.apagar_medidas'), tTreino('ui_progresso.apagar_medidas_deste_dia'), [{ text: tTreino('ui_progresso.cancelar'), style: 'cancel' }, { text: tTreino('ui_progresso.apagar'), style: 'destructive', onPress: () => removeMeasure(x.date) }])}
            style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.line }}>
            <T size={14} weight="600">{formatDate(new Date(x.date + 'T12:00'), { day: 'numeric', month: 'long', year: 'numeric' })}</T>
            <T size={13} muted>{(Object.keys(MEASURE_LABEL) as (keyof typeof MEASURE_LABEL)[]).filter((k) => x[k]).map((k) => `${MEASURE_LABEL[k].split(' (')[0]} ${fmtKg(x[k]!)}`).join(', ')}</T>
          </Pressable>
        ))
      )}
      {w.body.length > 0 && (
        <>
          <SectionTitle>{tTreino('ui_progresso.registos_peso')}</SectionTitle>
          {[...w.body].reverse().slice(0, 10).map((b, i) => (
            <Pressable key={b.date} onLongPress={() => alerta(tTreino('ui_progresso.apagar_registo'), tTreino('ui_progresso.apagar_peso', { date: b.date }), [{ text: tTreino('ui_progresso.cancelar'), style: 'cancel' }, { text: tTreino('ui_progresso.apagar'), style: 'destructive', onPress: () => removeBody(b.date) }])}
              style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.line }}>
              <T size={14}>{formatDate(new Date(b.date + 'T12:00'), { day: 'numeric', month: 'long', year: 'numeric' })}</T>
              <T size={14} weight="600">{`${fmtKg(b.kg)} kg`}</T>
            </Pressable>
          ))}
          <T size={12} muted>{tTreino('ui_progresso.mantenha_registo_premido_apagar')}</T>
        </>
      )}
      <Sheet visible={mOpen} onClose={() => setMOpen(false)}>
        <Dot size={22}>{tTreino('ui_progresso.medidas_hoje')}</Dot>
        {(Object.keys(MEASURE_LABEL) as (keyof typeof MEASURE_LABEL)[]).map((k) => (
          <Field key={k} label={MEASURE_LABEL[k]} keyboardType="decimal-pad" value={m[k] ? String(m[k]).replace('.', ',') : ''} onChangeText={(t) => setM({ ...m, [k]: parseNum(t) || undefined })} />
        ))}
        <BigButton label={tTreino('ui_progresso.guardar')} onPress={() => { addMeasure(m); setMOpen(false); tap('success'); }} />
      </Sheet>
    </Screen>
  );
}

/** Histórico por mês. */
export function HistoricoScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const w = useWorkout();
  const groups = useMemo(() => {
    const m = new Map<string, WorkoutSession[]>();
    for (const s of [...w.sessions].reverse()) { const k = dayKey(s.startedAt).slice(0, 7); m.set(k, [...(m.get(k) ?? []), s]); }
    return [...m.entries()];
  }, [w.sessions]);
  const exportCsv = () => { Share.share({ get title() { return tTreino('ui_progresso.treinos_fdaie'); }, message: sessoesCsv(w.sessions, displayName) }).catch(() => {}); };
  return (
    <Screen title={tTreino('ui_progresso.historico')} right={w.sessions.length ? <AccaoTopo icon="share" label={tTreino('ui_progresso.exportar_historico_csv')} onPress={exportCsv} /> : undefined}>
      {!groups.length && <EmptyState title={tTreino('ui_progresso.ainda_sem_treinos')} hint={tTreino('ui_progresso.treinos_terminados_ficam_aqui')} />}
      {groups.map(([k, list]) => (
        <View key={k} style={{ gap: 2 }}>
          <SectionTitle>{`${MESES[parseInt(k.slice(5), 10) - 1]} de ${k.slice(0, 4)}`}</SectionTitle>
          {list.map((s, i) => (
            <Pressable key={s.id} onPress={() => { tap(); go('workout', 'treino', { id: s.id }); }} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.line }}>
              <View style={{ width: 40, alignItems: 'center' }}>
                <Dot size={22}>{String(new Date(s.startedAt).getDate())}</Dot>
                <T size={10} muted>{formatDate(new Date(s.startedAt), { weekday: 'short' })}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T size={15} weight="600" numberOfLines={1}>{s.name}</T>
                <T size={12} muted>{tTreino('ui_progresso.min_series_kg', { v: sessionMinutes(s), v2: sessionSets(s), v3: fmtInt(sessionVolume(s)) })}</T>
              </View>
              {prsIn(s) > 0 && <Pill tone="accent" label={String(prsIn(s))} />}
            </Pressable>
          ))}
        </View>
      ))}
    </Screen>
  );
}

/** Detalhe de um treino terminado, com partilha, edição do nome e apagar com desfazer. */
export function SessionDetail({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back, go } = useNav();
  const w = useWorkout();
  const s = w.sessions.find((x) => x.id === params.id);
  if (!s) return <Screen title={tTreino('ui_progresso.treino')}><EmptyState title={tTreino('ui_progresso.treino_nao_encontrado')} hint={tTreino('ui_progresso.pode_ter_sido_apagado')} action={{ get label() { return tTreino('ui_progresso.voltar'); }, onPress: back }} /></Screen>;
  const remove = () => alerta(tTreino('ui_progresso.apagar_treino'), tTreino('ui_progresso.sai_historico_recordes'), [
    { text: tTreino('ui_progresso.cancelar'), style: 'cancel' },
    { text: tTreino('ui_progresso.apagar'), style: 'destructive', onPress: () => {
      const old = removeSession(s.id); back();
      if (old) setTimeout(() => alerta(tTreino('ui_progresso.treino_apagado'), tTreino('ui_progresso.foi_apagado', { oldName: old.name }), [{ text: tTreino('ui_progresso.desfazer'), onPress: () => restoreSession(old) }, { text: tTreino('ui_progresso.fechar') }]), 300);
    } },
  ]);
  return (
    <Screen title={tTreino('ui_progresso.treino')} right={<AccaoTopo icon="apagar" label={tTreino('ui_progresso.apagar_este_treino')} onPress={remove} />}>
      <SessionBody s={s} />
      <BigButton label={tTreino('ui_progresso.partilhar_imagem')} onPress={() => shareSession(s, theme)} />
      {s.routineId && w.routines.some((r) => r.id === s.routineId) && <BigButton kind="ghost" label={tTreino('ui_progresso.abrir_rotina')} onPress={() => go('workout', 'rotina', { id: s.routineId })} />}
    </Screen>
  );
}

/** Resumo logo a seguir a terminar: números, recordes, como se sentiu e partilha. */
export function SessionSummary({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { back } = useNav();
  const w = useWorkout();
  const s = w.sessions.find((x) => x.id === params.id);
  if (!s) return <Screen title={tTreino('ui_progresso.resumo')}><EmptyState title={tTreino('ui_progresso.treino_guardado')} action={{ get label() { return tTreino('ui_progresso.voltar'); }, onPress: back }} /></Screen>;
  const prs = prsIn(s);
  return (
    <Screen title={tTreino('ui_progresso.resumo')}>
      <Label color={theme.accent}>{tTreino('ui_progresso.treino_terminado')}</Label>
      <SessionBody s={s} big />
      <View style={{ gap: 12 }}>
        <Label>{tTreino('ui_progresso.como_sentiu')}</Label>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {['Esgotado', 'Cansado', 'Normal', 'Bem', 'Muito bem'].map((l, i) => (
            <Pressable key={l} onPress={() => { tap('select'); updateSession({ ...s, feel: i + 1 }); }} accessibilityRole="radio" accessibilityState={{ checked: s.feel === i + 1 }} accessibilityLabel={l}
              style={{ flex: 1, alignItems: 'center', gap: 8 }}>
              <View style={{ width: 14 + i * 3, height: 14 + i * 3, borderRadius: 20, backgroundColor: s.feel === i + 1 ? theme.accent : withAlpha(theme.ink, 0.15) }} />
              <T size={10} muted numberOfLines={1}>{l}</T>
            </Pressable>
          ))}
        </View>
      </View>
      {prs > 0 && <T size={15} weight="600" style={{ color: theme.accent }}>{tTreino('ui_progresso.numeros_sobem_consistencia_nao', { prs, v: prs === 1 ? tTreino('ui_progresso.recorde_novo') : tTreino('ui_progresso.recordes_novos') })}</T>}
      <BigButton label={tTreino('ui_progresso.partilhar_imagem')} onPress={() => shareSession(s, theme)} />
      <BigButton kind="ghost" label={tTreino('ui_progresso.fechar')} onPress={back} />
    </Screen>
  );
}

function SessionBody({ s, big }: { s: WorkoutSession; big?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 16 }}>
      <Dot size={big ? 40 : 32} numberOfLines={2}>{s.name}</Dot>
      <T size={13} muted>{formatDate(new Date(s.startedAt), { weekday: 'long', day: 'numeric', month: 'long' })}</T>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Num value={String(sessionMinutes(s))} unit="min" size={big ? 40 : 30} label={tTreino('ui_progresso.tempo')} />
        <Num value={fmtInt(sessionVolume(s))} unit="kg" size={big ? 40 : 30} label={tTreino('ui_progresso.volume')} />
        <Num value={String(sessionSets(s))} size={big ? 40 : 30} label={tTreino('ui_progresso.series')} />
      </View>
      {s.exercises.map((e) => (
        <View key={e.uid} style={{ gap: 4, paddingTop: 12, borderTopWidth: 1, borderColor: theme.line }}>
          <T size={15} weight="700">{displayName(e.ex)}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {e.sets.map((st, i) => (
              <View key={i} style={{ paddingHorizontal: 12, height: 28, borderRadius: theme.r.pill, borderWidth: 1, borderColor: st.pr ? theme.accent : theme.line, justifyContent: 'center' }}>
                <T size={12} style={{ color: st.pr ? theme.accent : theme.ink }}>{`${st.type && st.type !== 'normal' ? `${SET_SHORT[st.type]} ` : ''}${e.ex.kind === 'forca' ? `${st.kg ? `${fmtKg(st.kg)} x ` : ''}${st.reps}` : e.ex.kind === 'cardio' ? `${Math.round(st.seconds / 60)} min` : `${st.seconds} s`}`}</T>
              </View>
            ))}
          </View>
          {!!e.note && <T size={12} muted>{e.note}</T>}
        </View>
      ))}
      {!!s.note && <T size={14} muted>{s.note}</T>}
    </View>
  );
}

/** Rota antiga 'progresso' (versão 1, com { tab }): abre o ecrã equivalente. */
export function ProgressoAntigo({ params }: ScreenProps) {
  const t = params.tab;
  if (t === 'corpo') return <CorpoScreen />;
  if (t === 'historico') return <HistoricoScreen />;
  if (t === 'recordes') return <RecordesScreen />;
  return <Screen title={tTreino('ui_progresso.progresso')}><Progresso /></Screen>;
}

export { workSets };

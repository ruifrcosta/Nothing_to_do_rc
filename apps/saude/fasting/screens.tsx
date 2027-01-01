import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Loading, Screen, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
import { Group, Line, Stat } from '@nothing/services/productivity/shared';
import { useUndo } from '@nothing/services/undo';
import { Bars, Stepper } from '../wellbeing/charts';
import { createReminder, removeReminder } from '../wellbeing/reminders';
import { WEEKDAY_ABBR, fmtDay, parseDay } from '../wellbeing/store';
import { fmtMl } from '../wellbeing/water';
import { useKcal, useNow, useWaterToday } from './hooks';
import {
  CUSTOM_MAX, CUSTOM_MIN, FLAG_LABEL, LEVELS, MEDICAL_NOTE, NO_FLAGS, PLANS, POINTS, STAGES, STAGES_NOTE, bestStreak, dayKey, daySeries,
  fmtHours, hoursBetween, isComplete, kcalSeries, levelOf, mayOfferPlans, mayShowPoints, planOf, pointsByDay, seriesStats, shiftDay, stageIndex,
  streak, totalPoints, waterSeries, weeklySummary, type Flags, type PlanId,
} from './logic';
import { askPermission, permission, type Permission } from './notify';
import { removeFast, resyncNotifications, saveFast, setFiveTwoDays, setFlags, setPlan, setPrefs, setReminder, useFasting, wipeFasting } from './store';
import { Meter, PrefSwitch } from './ui';
import { tSaude } from '../i18n';

const pad = (n: number) => String(n).padStart(2, '0');

/** Linha com caixa de marcar, para as perguntas de segurança. */
function CheckLine({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onToggle(); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56, paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: on ? 0 : 1.5, borderColor: theme.line, backgroundColor: on ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on && <View style={{ width: 11, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: theme.accentInk, transform: [{ rotate: '-45deg' }], marginTop: -2 }} />}
      </View>
      <T size={16} style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
}

/** Pergunta de segurança, feita uma vez antes de propor planos. */
export function SafetyScreen({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { back, replace } = useNav();
  const s = useFasting();
  const [flags, setF] = useState<Flags>(s.checked ? s.flags : NO_FLAGS);
  const toggle = (k: keyof Flags) => setF((f) => ({ ...f, [k]: !f[k] }));
  const done = () => {
    setFlags(flags);
    tap('success');
    if (params?.fromSettings) back(); else replace('fasting', 'index');
  };
  return (
    <Screen title={tSaude('fasting_screens.antes_comecar')} subtitle={tSaude('fasting_screens.verificacao_rapida_so_primeira')}>
      <T size={16} style={{ lineHeight: 25 }}>{tSaude('fasting_screens.jejum_intermitente_nao_indicado')}</T>
      <Card style={{ paddingVertical: 4 }}>
        {(Object.keys(FLAG_LABEL) as (keyof Flags)[]).map((k) => <CheckLine key={k} label={FLAG_LABEL[k]} on={flags[k]} onToggle={() => toggle(k)} />)}
      </Card>
      <T size={13} muted>{tSaude('fasting_screens.toma_medicacao_regular_tem')}</T>
      <Button kind="accent" label={Object.values(flags).some(Boolean) ? tSaude('fasting_screens.continuar') : tSaude('fasting_screens.nenhuma_aplica_continuar')} onPress={done} />
      <T size={12} muted style={{ color: theme.muted }}>{tSaude('fasting_screens.informacao_geral_nao_substitui')}</T>
    </Screen>
  );
}

/** Mensagem quando o jejum não é indicado: sem planos, sem pontos nem sequências, com sugestão de falar com um profissional. */
export function CareScreen() {
  const { go } = useNav();
  const s = useFasting();
  const why = (Object.keys(FLAG_LABEL) as (keyof Flags)[]).filter((k) => s.flags[k]);
  return (
    <Screen title={tSaude('fasting_screens.jejum')}>
      <Card style={{ paddingVertical: 28, gap: 12 }}>
        <Dot size={28}>{tSaude('fasting_screens.cuide_si_primeiro')}</Dot>
        <T size={16} style={{ lineHeight: 25 }}>
          {s.flags.eatingDisorder
            ? tSaude('fasting_screens.obrigado_partilhar_nesta_situacao')
            : tSaude('fasting_screens.obrigado_partilhar_nesta_situacao_2')}
        </T>
        <T size={16} style={{ lineHeight: 25 }}>{tSaude('fasting_screens.fale_medico_nutricionista_ou')}</T>
      </Card>
      {why.length > 0 && <T size={13} muted>{tSaude('fasting_screens.respondeu', { v: why.map((k) => FLAG_LABEL[k].toLowerCase()).join('; ') })}</T>}
      <SectionTitle>{tSaude('fasting_screens.pode_continuar_usar')}</SectionTitle>
      <Group>
        <Line title={tSaude('fasting_screens.agua')} subtitle={tSaude('fasting_screens.registo_meta_diaria_bem')} onPress={() => go('wellbeing', 'agua')} />
        <Line title={tSaude('fasting_screens.sono')} subtitle={tSaude('fasting_screens.horas_qualidade_sono')} onPress={() => go('wellbeing', 'sono')} />
        <Line last title={tSaude('fasting_screens.respiracao')} subtitle={tSaude('fasting_screens.exercicios_curtos_acalmar')} onPress={() => go('wellbeing', 'respirar')} />
      </Group>
      <Button kind="ghost" label={tSaude('fasting_screens.mudar_respostas')} onPress={() => go('fasting', 'seguranca', { fromSettings: true })} />
    </Screen>
  );
}

/** Escolha do plano. Planos avançados ficam visíveis mas com aviso. */
export function PlansScreen() {
  const { theme } = useTheme();
  const { back } = useNav();
  const s = useFasting();
  const [customH, setCustomH] = useState(s.customH);
  const pick = (id: PlanId) => {
    const p = planOf(id, customH);
    const apply = () => { setPlan(id, id === 'custom' ? customH : undefined); tap('success'); back(); };
    if (p.level === 'Avançado') {
      alerta(tSaude('fasting_screens.plano_avancado'), tSaude('fasting_screens.sentir_tonturas_fraqueza_ou', { hint: p.hint }), [
        { text: tSaude('fasting_screens.cancelar'), style: 'cancel' }, { text: tSaude('fasting_screens.escolher'), onPress: apply },
      ]);
    } else apply();
  };
  if (!mayOfferPlans(s.flags)) return <CareScreen />;
  return (
    <Screen title={tSaude('fasting_screens.planos')}>
      {s.active && <T size={13} muted>{tSaude('fasting_screens.jejum_curso_mantem_meta')}</T>}
      <Group>
        {PLANS.filter((p) => p.id !== 'custom').map((p, i, arr) => (
          <Line key={p.id} last={i === arr.length - 1} title={`${p.name}, ${p.level.toLowerCase()}`} subtitle={p.hint} onPress={() => pick(p.id)}
            right={s.plan === p.id ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} accessibilityLabel={tSaude('fasting_screens.plano_actual')} /> : undefined} />
        ))}
      </Group>
      {s.plan === '5:2' && (
        <>
          <SectionTitle>{tSaude('fasting_screens.dias_5_2')}</SectionTitle>
          <T size={14} muted>{tSaude('fasting_screens.escolha_dois_dias_nao')}</T>
          <Chips>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = s.fiveTwoDays.includes(d);
              return <Chip key={d} label={WEEKDAY_ABBR[d]} active={on} onPress={() => setFiveTwoDays(on ? s.fiveTwoDays.filter((x) => x !== d) : [...s.fiveTwoDays, d].slice(-2))} />;
            })}
          </Chips>
        </>
      )}
      <SectionTitle>{tSaude('fasting_screens.medida')}</SectionTitle>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Stepper value={customH} onChange={setCustomH} min={CUSTOM_MIN} max={CUSTOM_MAX} format={(v) => `${v} h`} label={tSaude('fasting_screens.horas_jejum')} />
        <Button kind={s.plan === 'custom' ? 'solid' : 'ghost'} label={tSaude('fasting_screens.usar', { customH, v: 24 - customH })} onPress={() => pick('custom')} />
      </View>
      <T size={12} muted>{tSaude('fasting_screens.jejuns_mais_24_horas')}</T>
    </Screen>
  );
}

/** Fases do jejum, com a fase actual marcada e a hora a que cada uma começa no jejum em curso. */
export function StagesScreen() {
  const { theme } = useTheme();
  const s = useFasting();
  const now = useNow(!!s.active, 30000);
  const a = s.active;
  const h = a ? hoursBetween(a.start, now) : -1;
  const cur = h >= 0 ? stageIndex(h) : -1;
  return (
    <Screen title={tSaude('fasting_screens.fases_jejum')}>
      <T size={14} muted>{STAGES_NOTE()}</T>
      {STAGES.map((st, i) => {
        const on = i === cur;
        const at = a ? a.start + st.from * 3600000 : null;
        const range = st.to === null ? `A partir das ${st.from} horas` : `Das ${st.from} às ${st.to} horas`;
        return (
          <Card key={st.id} accessibilityLabel={`${range}: ${st.title}${on ? ', fase actual' : ''}`} style={on ? { gap: 8, borderColor: theme.accent, borderWidth: 1.5 } : { gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : i < cur ? theme.ink : theme.line }} />
              <T size={12} muted weight="600" style={{ flex: 1 }}>{range}{on ? tSaude('fasting_screens.fase_actual') : ''}</T>
              {a && at && i > cur && st.from <= a.targetH && <T size={12} muted>{tSaude('fasting_screens.as', { v: pad(new Date(at).getHours()), v2: pad(new Date(at).getMinutes()) })}</T>}
            </View>
            <Dot size={20}>{st.title}</Dot>
            <T size={15} style={{ lineHeight: 23 }}>{st.text}</T>
            <T size={14} muted style={{ lineHeight: 21 }}>{st.tip}</T>
          </Card>
        );
      })}
      <T size={13} muted style={{ lineHeight: 20 }}>{MEDICAL_NOTE()}</T>
    </Screen>
  );
}

/** Histórico com gráficos de 7 ou 30 dias (horas, água e calorias) e a lista de jejuns, com apagar e desfazer. */
export function HistoryScreen() {
  const { theme } = useTheme();
  const s = useFasting();
  const undo = useUndo();
  const water = useWaterToday();
  const kcal = useKcal();
  const now = useNow(!!s.active, 60000);
  const [days, setDays] = useState<7 | 30>(7);
  const plan = planOf(s.plan, s.customH);
  const showStreak = mayShowPoints(s.flags, s.prefs.points);

  if (!s.ready) return <Screen title={tSaude('fasting_screens.historico')}><Loading /></Screen>;

  const series = daySeries(s.history, now, days, s.active);
  const st = seriesStats(series);
  const label = (k: string, i: number) => (days === 7 ? WEEKDAY_ABBR[parseDay(k).getDay()] : i % 5 === 4 || i === days - 1 ? String(parseDay(k).getDate()) : '');
  const ws = waterSeries(water.log, now, days);
  const ks = kcalSeries(kcal.byDay, now, days);
  const hasKcal = kcal.visible && ks.some((d) => d.kcal > 0);
  const list = [...s.history].sort((a, b) => b.end - a.end).slice(0, 120);
  const wDays = ws.filter((d) => d.ml > 0);
  const kDays = ks.filter((d) => d.kcal > 0);

  return (
    <Screen title={tSaude('fasting_screens.historico')}>
      {undo.bar}
      <Chips>
        <Chip label={tSaude('fasting_screens.7_dias')} active={days === 7} onPress={() => setDays(7)} />
        <Chip label={tSaude('fasting_screens.30_dias')} active={days === 30} onPress={() => setDays(30)} />
      </Chips>

      <SectionTitle>{tSaude('fasting_screens.horas_jejum_dia')}</SectionTitle>
      {st.daysWithFast === 0 && !s.active ? (
        <EmptyState title={tSaude('fasting_screens.ainda_sem_jejuns_neste')} hint={tSaude('fasting_screens.cada_jejum_terminado_aparece')} />
      ) : (
        <>
          <Bars data={series.map((d, i) => ({ label: label(d.day, i), value: d.hours, highlight: d.today }))} goal={plan.fastHours} format={(v) => fmtHours(v)} />
          <T size={12} muted>{tSaude('fasting_screens.maior_jejum_terminado_cada', { fastHours: plan.fastHours })}</T>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginTop: 4 }}>
            <Stat value={st.daysWithFast ? fmtHours(st.avgH) : '0 h'} label={tSaude('fasting_screens.media')} />
            <Stat value={fmtHours(st.longestH)} label={tSaude('fasting_screens.mais_longo')} />
            <Stat value={`${st.daysDone}/${days}`} label={tSaude('fasting_screens.dias_meta')} accent />
          </View>
          {showStreak && (
            <T size={13} muted>{tSaude('fasting_screens.sequencia_actual_dias_melhor', { v: streak(s.history, now), v2: bestStreak(s.history) })}</T>
          )}
        </>
      )}

      <SectionTitle>{tSaude('fasting_screens.agua_dia')}</SectionTitle>
      <Bars data={ws.map((d, i) => ({ label: label(d.day, i), value: d.ml, highlight: d.today }))} goal={water.goal} format={fmtMl} />
      <T size={12} muted>{wDays.length ? tSaude('fasting_screens.media_dias_registo_linha', { v: fmtMl(wDays.reduce((a, d) => a + d.ml, 0) / wDays.length), v2: fmtMl(water.goal) }) : tSaude('fasting_screens.sem_agua_registada_neste')}</T>

      {hasKcal && (
        <>
          <SectionTitle>{tSaude('fasting_screens.calorias_dia')}</SectionTitle>
          <Bars data={ks.map((d, i) => ({ label: label(d.day, i), value: d.kcal, highlight: d.today }))} format={(v) => `${Math.round(v)} kcal`} />
          <T size={12} muted>{tSaude('fasting_screens.diario_calorias_media_dias', { Math: Math.round(kDays.reduce((a, d) => a + d.kcal, 0) / Math.max(1, kDays.length)) })}</T>
        </>
      )}

      <SectionTitle>{tSaude('fasting_screens.jejuns')}</SectionTitle>
      {!list.length ? <EmptyState title={tSaude('fasting_screens.ainda_sem_jejuns')} hint={tSaude('fasting_screens.cada_jejum_terminado_aparece_2')} /> : (
        <>
          <T size={13} muted>{tSaude('fasting_screens.toque_longo_num_jejum')}</T>
          <Group>
            {list.map((f, i) => {
              const ok = isComplete(f);
              const a = new Date(f.start), e = new Date(f.end);
              return (
                <Line key={f.id} last={i === list.length - 1} title={fmtHours(hoursBetween(f.start, f.end))}
                  subtitle={tSaude('fasting_screens.meta_h', { v: fmtDay(dayKey(f.end)), v2: pad(a.getHours()), v3: pad(a.getMinutes()), v4: pad(e.getHours()), v5: pad(e.getMinutes()), targetH: f.targetH })}
                  right={<T size={13} weight="600" style={{ color: ok ? theme.accent : theme.muted }}>{ok ? tSaude('fasting_screens.meta_cumprida') : tSaude('fasting_screens.parcial')}</T>}
                  onLongPress={() => { const r = removeFast(f.id); if (r) undo.show('Jejum apagado.', () => saveFast(r)); }} />
              );
            })}
          </Group>
        </>
      )}
    </Screen>
  );
}

/** Pontos, nível e resumo da semana. Só aparece quando os pontos estão ligados e a pessoa pode usar os planos. */
export function PointsScreen() {
  const { go } = useNav();
  const s = useFasting();
  const water = useWaterToday();
  const now = Date.now();
  const days = useMemo(() => pointsByDay(s.history, water.log, water.goal), [s.history, water.log, water.goal]);
  if (!s.ready) return <Screen title={tSaude('fasting_screens.pontos')}><Loading /></Screen>;
  if (!mayShowPoints(s.flags, s.prefs.points)) {
    if (!mayOfferPlans(s.flags)) return <CareScreen />;
    return (
      <Screen title={tSaude('fasting_screens.pontos')}>
        <EmptyState title={tSaude('fasting_screens.pontos_desligados')} hint={tSaude('fasting_screens.pode_liga_los_nas')} action={{ get label() { return tSaude('fasting_screens.abrir_definicoes'); }, onPress: () => go('fasting', 'definicoes') }} />
      </Screen>
    );
  }
  const total = totalPoints(days);
  const lv = levelOf(total);
  const wk = weeklySummary(s.history, water.log, water.goal, now);
  const last = days.filter((d) => d.day >= shiftDay(dayKey(now), 13)).reverse();
  return (
    <Screen title={tSaude('fasting_screens.pontos')}>
      <Card style={{ gap: 12 }}>
        <T size={12} muted weight="600">{tSaude('fasting_screens.nivel')}</T>
        <Dot size={30}>{lv.level.name}</Dot>
        <T size={15}>{tSaude('fasting_screens.pontos_acumulados', { total })}</T>
        <Meter value={lv.fraction} label={lv.next ? tSaude('fasting_screens.faltam_pontos', { toNext: lv.toNext, nextName: lv.next.name }) : tSaude('fasting_screens.nivel_maximo')} />
        <T size={13} muted>{lv.next ? tSaude('fasting_screens.faltam_pontos_2', { toNext: lv.toNext, nextName: lv.next.name }) : tSaude('fasting_screens.chegou_ao_nivel_mais')}</T>
        <T size={12} muted>{LEVELS.map((l) => `${l.name} ${l.min}`).join(', ')}</T>
      </Card>

      <SectionTitle>{tSaude('fasting_screens.ultimos_7_dias')}</SectionTitle>
      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stat value={String(wk.points)} label="pontos" accent />
          <Stat value={`${wk.completed}/${wk.fasts}`} label={tSaude('fasting_screens.jejuns_meta')} />
          <Stat value={`${wk.waterDays}/7`} label={tSaude('fasting_screens.dias_agua')} />
        </View>
        <T size={14} style={{ marginTop: 8, lineHeight: 21 }}>
          {wk.fasts
            ? tSaude('fasting_screens.total_media_mais_longo', { fasts: wk.fasts, v: wk.fasts === 1 ? 'jejum' : 'jejuns', v2: fmtHours(wk.totalH), v3: fmtHours(wk.avgH), v4: fmtHours(wk.longestH) })
            : tSaude('fasting_screens.sem_jejuns_terminados_nos')}
          {wk.morePoints ? tSaude('fasting_screens.mais_pontos_nos_7', { morePoints: wk.morePoints }) : ''}
        </T>
      </Card>

      <SectionTitle>{tSaude('fasting_screens.como_ganham_pontos')}</SectionTitle>
      <Card style={{ gap: 8 }}>
        <T size={14} style={{ lineHeight: 21 }}>{tSaude('fasting_screens.jejum_ate_pontos_proporcionais', { fastMax: POINTS.fastMax })}</T>
        <T size={14} style={{ lineHeight: 21 }}>{tSaude('fasting_screens.agua_pontos_dia_meta', { water: POINTS.water })}</T>
        <T size={14} style={{ lineHeight: 21 }}>{tSaude('fasting_screens.regularidade_pontos_dia_meta', { consistency: POINTS.consistency })}</T>
        <T size={13} muted style={{ lineHeight: 20 }}>{tSaude('fasting_screens.terminar_antes_meta_nunca')}</T>
      </Card>

      <SectionTitle>{tSaude('fasting_screens.ultimos_14_dias')}</SectionTitle>
      {!last.length ? <T size={14} muted>{tSaude('fasting_screens.pontos_cada_dia_aparecem')}</T> : (
        <Group>
          {last.map((d, i) => (
            <Line key={d.day} last={i === last.length - 1} title={fmtDay(d.day)}
              subtitle={[d.fast ? `jejum ${d.fast}` : '', d.water ? `água ${d.water}` : '', d.consistency ? `regularidade ${d.consistency}` : ''].filter(Boolean).join(', ')}
              right={<T size={15} weight="600">{`${d.total}`}</T>} />
          ))}
        </Group>
      )}
      <Button kind="ghost" label={tSaude('fasting_screens.desligar_pontos')} onPress={() => go('fasting', 'definicoes')} />
    </Screen>
  );
}

const PERM_TEXT: Record<Permission, string> = {
  granted: 'Autorização dada.',
  denied: 'Sem autorização. Pode dá-la nas definições do sistema.',
  undetermined: 'Ainda sem autorização.',
  unavailable: 'Os avisos só funcionam no telefone.',
};

/** Avisos das fases, pontos, lembrete diário (alarme do calendário), respostas de segurança e apagar dados. */
export function FastingSettings() {
  const { go, back } = useNav();
  const s = useFasting();
  const [hour, setHour] = useState(s.reminder?.hour ?? 20);
  const [minute, setMinute] = useState(s.reminder?.minute ?? 0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState<Permission | null>(null);

  useEffect(() => { let live = true; permission().then((p) => { if (live) setPerm(p); }); return () => { live = false; }; }, []);

  const allow = async () => {
    setPrefs({ notifAsked: true });
    const p = await askPermission();
    setPerm(p);
    if (p === 'granted') { resyncNotifications(); tap('success'); }
    else if (p === 'denied') Linking.openSettings().catch(() => {});
  };
  const saveReminder = async () => {
    setBusy(true); setMsg(null);
    await removeReminder(s.reminder?.ids);
    const r = await createReminder('Começar o jejum', hour, minute, undefined, 'Lembrete da app Jejum do FDAIE.');
    setBusy(false);
    if (r.error) { setMsg(r.error); setReminder(null); return; }
    setReminder({ hour, minute, ids: r.ids });
    setMsg(`Lembrete diário às ${pad(hour)}:${pad(minute)} no calendário do telefone.`);
    tap('success');
  };
  const clearReminder = async () => { await removeReminder(s.reminder?.ids); setReminder(null); setMsg('Lembrete removido.'); };
  const wipe = () => alerta(tSaude('fasting_screens.apagar_dados_jejum'), tSaude('fasting_screens.apaga_historico_plano_conversa'), [
    { text: tSaude('fasting_screens.cancelar'), style: 'cancel' },
    { text: tSaude('fasting_screens.apagar'), style: 'destructive', onPress: async () => { await removeReminder(s.reminder?.ids); wipeFasting(); back(); } },
  ]);
  const offerPoints = mayOfferPlans(s.flags) && !s.flags.eatingDisorder;

  return (
    <Screen title={tSaude('fasting_screens.definicoes_jejum')}>
      <SectionTitle>{tSaude('fasting_screens.avisos')}</SectionTitle>
      <T size={14} muted>{tSaude('fasting_screens.avisos_telefone_quando_jejum')}</T>
      <Card style={{ paddingVertical: 4 }}>
        <PrefSwitch label={tSaude('fasting_screens.aviso_cada_fase')} hint={tSaude('fasting_screens.digestao_glicose_baixar_transicao')} value={s.prefs.stageNotifs} onChange={(v) => setPrefs({ stageNotifs: v })} />
        <PrefSwitch label={tSaude('fasting_screens.aviso_meta')} hint={tSaude('fasting_screens.lembrete_tres_horas_depois')} value={s.prefs.goalNotif} onChange={(v) => setPrefs({ goalNotif: v })} />
      </Card>
      {perm && <T size={13} muted>{PERM_TEXT[perm]}</T>}
      {perm && perm !== 'granted' && perm !== 'unavailable' && (s.prefs.stageNotifs || s.prefs.goalNotif) && (
        <Button label={perm === 'denied' ? tSaude('fasting_screens.abrir_definicoes_sistema') : tSaude('fasting_screens.permitir_avisos')} onPress={allow} />
      )}

      {offerPoints && (
        <>
          <SectionTitle>{tSaude('fasting_screens.pontos')}</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            <PrefSwitch label={tSaude('fasting_screens.pontos_nivel_sequencia')} hint={tSaude('fasting_screens.desligados_app_mostra_so')} value={s.prefs.points} onChange={(v) => setPrefs({ points: v })} />
          </Card>
        </>
      )}

      <SectionTitle>{tSaude('fasting_screens.lembrete_comecar')}</SectionTitle>
      <T size={14} muted>{tSaude('fasting_screens.hora_costuma_acabar_ultima')}</T>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
        <Stepper value={hour} onChange={setHour} min={0} max={23} format={(v) => `${pad(v)} h`} label={tSaude('fasting_screens.hora')} />
        <Stepper value={minute} onChange={setMinute} step={15} min={0} max={45} format={(v) => `${pad(v)} min`} label={tSaude('fasting_screens.minutos')} />
      </View>
      <Button kind="accent" label={busy ? tSaude('fasting_screens.guardar') : s.reminder ? tSaude('fasting_screens.actualizar_lembrete') : tSaude('fasting_screens.criar_lembrete')} disabled={busy} onPress={saveReminder} />
      {s.reminder && <Button kind="ghost" label={tSaude('fasting_screens.remover_lembrete')} onPress={clearReminder} />}
      {!!msg && <T size={14}>{msg}</T>}

      <SectionTitle>{tSaude('fasting_screens.seguranca')}</SectionTitle>
      <Group>
        <Line last title={tSaude('fasting_screens.rever_respostas_seguranca')} subtitle={tSaude('fasting_screens.gravidez_diabetes_idade_perturbacoes')} onPress={() => go('fasting', 'seguranca', { fromSettings: true })} />
      </Group>
      <T size={13} muted style={{ lineHeight: 20 }}>{MEDICAL_NOTE()}</T>

      <SectionTitle>{tSaude('fasting_screens.dados')}</SectionTitle>
      <T size={13} muted>{tSaude('fasting_screens.dados_jejum_ficam_so')}</T>
      <Button kind="ghost" label={tSaude('fasting_screens.apagar_dados_jejum')} onPress={wipe} />
    </Screen>
  );
}


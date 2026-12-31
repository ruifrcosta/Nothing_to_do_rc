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
    <Screen title="Antes de começar" subtitle="Uma verificação rápida, só na primeira vez">
      <T size={16} style={{ lineHeight: 25 }}>O jejum intermitente não é indicado para todas as pessoas. Marque o que se aplica a si. As respostas ficam só neste telefone.</T>
      <Card style={{ paddingVertical: 4 }}>
        {(Object.keys(FLAG_LABEL) as (keyof Flags)[]).map((k) => <CheckLine key={k} label={FLAG_LABEL[k]} on={flags[k]} onToggle={() => toggle(k)} />)}
      </Card>
      <T size={13} muted>Se toma medicação regular, tem outra doença crónica ou dúvidas, fale com o seu médico antes de começar.</T>
      <Button kind="accent" label={Object.values(flags).some(Boolean) ? 'Continuar' : 'Nenhuma se aplica, continuar'} onPress={done} />
      <T size={12} muted style={{ color: theme.muted }}>Informação geral, não substitui aconselhamento médico.</T>
    </Screen>
  );
}

/** Mensagem quando o jejum não é indicado: sem planos, sem pontos nem sequências, com sugestão de falar com um profissional. */
export function CareScreen() {
  const { go } = useNav();
  const s = useFasting();
  const why = (Object.keys(FLAG_LABEL) as (keyof Flags)[]).filter((k) => s.flags[k]);
  return (
    <Screen title="Jejum">
      <Card style={{ paddingVertical: 28, gap: 12 }}>
        <Dot size={28}>Cuide de si primeiro</Dot>
        <T size={16} style={{ lineHeight: 25 }}>
          {s.flags.eatingDisorder
            ? 'Obrigado por partilhar. Nesta situação, contar horas sem comer pode fazer mal. A app não propõe planos de jejum nem mostra pontos, níveis ou sequências.'
            : 'Obrigado por partilhar. Nesta situação, o jejum pode trazer riscos. A app não propõe planos de jejum.'}
        </T>
        <T size={16} style={{ lineHeight: 25 }}>Fale com um médico, nutricionista ou outro profissional de saúde sobre a alimentação que mais lhe convém. Se estiver a passar por um momento difícil com a comida, procure apoio junto do seu médico de família ou de alguém de confiança.</T>
      </Card>
      {why.length > 0 && <T size={13} muted>{`Respondeu: ${why.map((k) => FLAG_LABEL[k].toLowerCase()).join('; ')}.`}</T>}
      <SectionTitle>Pode continuar a usar</SectionTitle>
      <Group>
        <Line title="Água" subtitle="Registo e meta diária no Bem-estar" onPress={() => go('wellbeing', 'agua')} />
        <Line title="Sono" subtitle="Horas e qualidade do sono" onPress={() => go('wellbeing', 'sono')} />
        <Line last title="Respiração" subtitle="Exercícios curtos para acalmar" onPress={() => go('wellbeing', 'respirar')} />
      </Group>
      <Button kind="ghost" label="Mudar as respostas" onPress={() => go('fasting', 'seguranca', { fromSettings: true })} />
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
      alerta('Plano avançado', `${p.hint} Se sentir tonturas, fraqueza ou mal-estar, termine o jejum. Informação geral, não substitui aconselhamento médico.`, [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Escolher', onPress: apply },
      ]);
    } else apply();
  };
  if (!mayOfferPlans(s.flags)) return <CareScreen />;
  return (
    <Screen title="Planos">
      {s.active && <T size={13} muted>O jejum em curso mantém a meta com que começou. O plano novo vale a partir do próximo jejum.</T>}
      <Group>
        {PLANS.filter((p) => p.id !== 'custom').map((p, i, arr) => (
          <Line key={p.id} last={i === arr.length - 1} title={`${p.name}, ${p.level.toLowerCase()}`} subtitle={p.hint} onPress={() => pick(p.id)}
            right={s.plan === p.id ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} accessibilityLabel="Plano actual" /> : undefined} />
        ))}
      </Group>
      {s.plan === '5:2' && (
        <>
          <SectionTitle>Dias do 5:2</SectionTitle>
          <T size={14} muted>Escolha dois dias não seguidos.</T>
          <Chips>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = s.fiveTwoDays.includes(d);
              return <Chip key={d} label={WEEKDAY_ABBR[d]} active={on} onPress={() => setFiveTwoDays(on ? s.fiveTwoDays.filter((x) => x !== d) : [...s.fiveTwoDays, d].slice(-2))} />;
            })}
          </Chips>
        </>
      )}
      <SectionTitle>À medida</SectionTitle>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Stepper value={customH} onChange={setCustomH} min={CUSTOM_MIN} max={CUSTOM_MAX} format={(v) => `${v} h`} label="Horas de jejum" />
        <Button kind={s.plan === 'custom' ? 'solid' : 'ghost'} label={`Usar ${customH}:${24 - customH}`} onPress={() => pick('custom')} />
      </View>
      <T size={12} muted>Jejuns com mais de 24 horas não estão disponíveis: só com acompanhamento médico.</T>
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
    <Screen title="Fases do jejum">
      <T size={14} muted>{STAGES_NOTE}</T>
      {STAGES.map((st, i) => {
        const on = i === cur;
        const at = a ? a.start + st.from * 3600000 : null;
        const range = st.to === null ? `A partir das ${st.from} horas` : `Das ${st.from} às ${st.to} horas`;
        return (
          <Card key={st.id} accessibilityLabel={`${range}: ${st.title}${on ? ', fase actual' : ''}`} style={on ? { gap: 8, borderColor: theme.accent, borderWidth: 1.5 } : { gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : i < cur ? theme.ink : theme.line }} />
              <T size={12} muted weight="600" style={{ flex: 1 }}>{range}{on ? ', fase actual' : ''}</T>
              {a && at && i > cur && st.from <= a.targetH && <T size={12} muted>{`às ${pad(new Date(at).getHours())}:${pad(new Date(at).getMinutes())}`}</T>}
            </View>
            <Dot size={20}>{st.title}</Dot>
            <T size={15} style={{ lineHeight: 23 }}>{st.text}</T>
            <T size={14} muted style={{ lineHeight: 21 }}>{st.tip}</T>
          </Card>
        );
      })}
      <T size={13} muted style={{ lineHeight: 20 }}>{MEDICAL_NOTE}</T>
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

  if (!s.ready) return <Screen title="Histórico"><Loading /></Screen>;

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
    <Screen title="Histórico">
      {undo.bar}
      <Chips>
        <Chip label="7 dias" active={days === 7} onPress={() => setDays(7)} />
        <Chip label="30 dias" active={days === 30} onPress={() => setDays(30)} />
      </Chips>

      <SectionTitle>Horas de jejum por dia</SectionTitle>
      {st.daysWithFast === 0 && !s.active ? (
        <EmptyState title="Ainda sem jejuns neste período" hint="Cada jejum terminado aparece no dia em que acaba." />
      ) : (
        <>
          <Bars data={series.map((d, i) => ({ label: label(d.day, i), value: d.hours, highlight: d.today }))} goal={plan.fastHours} format={(v) => fmtHours(v)} />
          <T size={12} muted>{`Maior jejum terminado em cada dia; hoje inclui o jejum em curso. A linha marca a meta de ${plan.fastHours} horas.`}</T>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginTop: 4 }}>
            <Stat value={st.daysWithFast ? fmtHours(st.avgH) : '0 h'} label="média" />
            <Stat value={fmtHours(st.longestH)} label="mais longo" />
            <Stat value={`${st.daysDone}/${days}`} label="dias com meta" accent />
          </View>
          {showStreak && (
            <T size={13} muted>{`Sequência actual: ${streak(s.history, now)} dias. Melhor sequência: ${bestStreak(s.history)} dias.`}</T>
          )}
        </>
      )}

      <SectionTitle>Água por dia</SectionTitle>
      <Bars data={ws.map((d, i) => ({ label: label(d.day, i), value: d.ml, highlight: d.today }))} goal={water.goal} format={fmtMl} />
      <T size={12} muted>{wDays.length ? `Média dos dias com registo: ${fmtMl(wDays.reduce((a, d) => a + d.ml, 0) / wDays.length)}. A linha marca a meta de ${fmtMl(water.goal)}.` : 'Sem água registada neste período.'}</T>

      {hasKcal && (
        <>
          <SectionTitle>Calorias por dia</SectionTitle>
          <Bars data={ks.map((d, i) => ({ label: label(d.day, i), value: d.kcal, highlight: d.today }))} format={(v) => `${Math.round(v)} kcal`} />
          <T size={12} muted>{`Do diário das Calorias. Média dos dias com registo: ${Math.round(kDays.reduce((a, d) => a + d.kcal, 0) / Math.max(1, kDays.length))} kcal. Valores estimados.`}</T>
        </>
      )}

      <SectionTitle>Jejuns</SectionTitle>
      {!list.length ? <EmptyState title="Ainda sem jejuns" hint="Cada jejum terminado aparece aqui com a duração e se chegou à meta." /> : (
        <>
          <T size={13} muted>Toque longo num jejum para o apagar.</T>
          <Group>
            {list.map((f, i) => {
              const ok = isComplete(f);
              const a = new Date(f.start), e = new Date(f.end);
              return (
                <Line key={f.id} last={i === list.length - 1} title={fmtHours(hoursBetween(f.start, f.end))}
                  subtitle={`${fmtDay(dayKey(f.end))}, ${pad(a.getHours())}:${pad(a.getMinutes())} a ${pad(e.getHours())}:${pad(e.getMinutes())}, meta ${f.targetH} h`}
                  right={<T size={13} weight="600" style={{ color: ok ? theme.accent : theme.muted }}>{ok ? 'Meta cumprida' : 'Parcial'}</T>}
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
  if (!s.ready) return <Screen title="Pontos"><Loading /></Screen>;
  if (!mayShowPoints(s.flags, s.prefs.points)) {
    if (!mayOfferPlans(s.flags)) return <CareScreen />;
    return (
      <Screen title="Pontos">
        <EmptyState title="Pontos desligados" hint="Pode ligá-los nas definições do Jejum." action={{ label: 'Abrir definições', onPress: () => go('fasting', 'definicoes') }} />
      </Screen>
    );
  }
  const total = totalPoints(days);
  const lv = levelOf(total);
  const wk = weeklySummary(s.history, water.log, water.goal, now);
  const last = days.filter((d) => d.day >= shiftDay(dayKey(now), 13)).reverse();
  return (
    <Screen title="Pontos">
      <Card style={{ gap: 12 }}>
        <T size={12} muted weight="600">Nível</T>
        <Dot size={30}>{lv.level.name}</Dot>
        <T size={15}>{`${total} pontos acumulados`}</T>
        <Meter value={lv.fraction} label={lv.next ? `Faltam ${lv.toNext} pontos para ${lv.next.name}` : 'Nível máximo'} />
        <T size={13} muted>{lv.next ? `Faltam ${lv.toNext} pontos para ${lv.next.name}.` : 'Chegou ao nível mais alto.'}</T>
        <T size={12} muted>{LEVELS.map((l) => `${l.name} ${l.min}`).join(', ')}</T>
      </Card>

      <SectionTitle>Últimos 7 dias</SectionTitle>
      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stat value={String(wk.points)} label="pontos" accent />
          <Stat value={`${wk.completed}/${wk.fasts}`} label="jejuns com meta" />
          <Stat value={`${wk.waterDays}/7`} label="dias com água" />
        </View>
        <T size={14} style={{ marginTop: 8, lineHeight: 21 }}>
          {wk.fasts
            ? `${wk.fasts} ${wk.fasts === 1 ? 'jejum' : 'jejuns'}, ${fmtHours(wk.totalH)} no total, média de ${fmtHours(wk.avgH)}, o mais longo com ${fmtHours(wk.longestH)}.`
            : 'Sem jejuns terminados nos últimos 7 dias.'}
          {wk.morePoints ? ` Mais ${wk.morePoints} pontos do que nos 7 dias anteriores.` : ''}
        </T>
      </Card>

      <SectionTitle>Como se ganham pontos</SectionTitle>
      <Card style={{ gap: 8 }}>
        <T size={14} style={{ lineHeight: 21 }}>{`Jejum: até ${POINTS.fastMax} pontos, proporcionais à parte da meta feita. Conta o melhor jejum de cada dia; passar da meta não dá mais pontos.`}</T>
        <T size={14} style={{ lineHeight: 21 }}>{`Água: ${POINTS.water} pontos por dia com a meta cumprida.`}</T>
        <T size={14} style={{ lineHeight: 21 }}>{`Regularidade: ${POINTS.consistency} pontos por dia com meta cumprida logo a seguir a outro.`}</T>
        <T size={13} muted style={{ lineHeight: 20 }}>Terminar antes da meta nunca tira pontos, e os pontos nunca descem. Se sentir mal-estar, termine o jejum.</T>
      </Card>

      <SectionTitle>Últimos 14 dias</SectionTitle>
      {!last.length ? <T size={14} muted>Os pontos de cada dia aparecem aqui.</T> : (
        <Group>
          {last.map((d, i) => (
            <Line key={d.day} last={i === last.length - 1} title={fmtDay(d.day)}
              subtitle={[d.fast ? `jejum ${d.fast}` : '', d.water ? `água ${d.water}` : '', d.consistency ? `regularidade ${d.consistency}` : ''].filter(Boolean).join(', ')}
              right={<T size={15} weight="600">{`${d.total}`}</T>} />
          ))}
        </Group>
      )}
      <Button kind="ghost" label="Desligar os pontos" onPress={() => go('fasting', 'definicoes')} />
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
    const r = await createReminder('Começar o jejum', hour, minute, undefined, 'Lembrete da app Jejum do NOTHING.');
    setBusy(false);
    if (r.error) { setMsg(r.error); setReminder(null); return; }
    setReminder({ hour, minute, ids: r.ids });
    setMsg(`Lembrete diário às ${pad(hour)}:${pad(minute)} no calendário do telefone.`);
    tap('success');
  };
  const clearReminder = async () => { await removeReminder(s.reminder?.ids); setReminder(null); setMsg('Lembrete removido.'); };
  const wipe = () => alerta('Apagar dados do Jejum', 'Apaga o histórico, o plano, a conversa com o FDAIE, as preferências, os avisos agendados e as respostas de segurança. Não se pode desfazer.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { await removeReminder(s.reminder?.ids); wipeFasting(); back(); } },
  ]);
  const offerPoints = mayOfferPlans(s.flags) && !s.flags.eatingDisorder;

  return (
    <Screen title="Definições do jejum">
      <SectionTitle>Avisos</SectionTitle>
      <T size={14} muted>Avisos no telefone quando o jejum em curso muda de fase e quando chega à meta. Não há avisos depois da meta além de um lembrete para terminar o registo.</T>
      <Card style={{ paddingVertical: 4 }}>
        <PrefSwitch label="Aviso em cada fase" hint="Digestão, glicose a baixar, transição, cetose" value={s.prefs.stageNotifs} onChange={(v) => setPrefs({ stageNotifs: v })} />
        <PrefSwitch label="Aviso na meta" hint="E um lembrete três horas depois, se o jejum continuar" value={s.prefs.goalNotif} onChange={(v) => setPrefs({ goalNotif: v })} />
      </Card>
      {perm && <T size={13} muted>{PERM_TEXT[perm]}</T>}
      {perm && perm !== 'granted' && perm !== 'unavailable' && (s.prefs.stageNotifs || s.prefs.goalNotif) && (
        <Button label={perm === 'denied' ? 'Abrir definições do sistema' : 'Permitir avisos'} onPress={allow} />
      )}

      {offerPoints && (
        <>
          <SectionTitle>Pontos</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            <PrefSwitch label="Pontos, nível e sequência" hint="Desligados, a app mostra só as horas e as fases" value={s.prefs.points} onChange={(v) => setPrefs({ points: v })} />
          </Card>
        </>
      )}

      <SectionTitle>Lembrete para começar</SectionTitle>
      <T size={14} muted>Hora a que costuma acabar a última refeição. O alarme chega pela app de calendário, mesmo com o NOTHING fechado.</T>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
        <Stepper value={hour} onChange={setHour} min={0} max={23} format={(v) => `${pad(v)} h`} label="Hora" />
        <Stepper value={minute} onChange={setMinute} step={15} min={0} max={45} format={(v) => `${pad(v)} min`} label="Minutos" />
      </View>
      <Button kind="accent" label={busy ? 'A guardar' : s.reminder ? 'Actualizar lembrete' : 'Criar lembrete'} disabled={busy} onPress={saveReminder} />
      {s.reminder && <Button kind="ghost" label="Remover lembrete" onPress={clearReminder} />}
      {!!msg && <T size={14}>{msg}</T>}

      <SectionTitle>Segurança</SectionTitle>
      <Group>
        <Line last title="Rever as respostas de segurança" subtitle="Gravidez, diabetes, idade e perturbações alimentares" onPress={() => go('fasting', 'seguranca', { fromSettings: true })} />
      </Group>
      <T size={13} muted style={{ lineHeight: 20 }}>{MEDICAL_NOTE}</T>

      <SectionTitle>Dados</SectionTitle>
      <T size={13} muted>Os dados do Jejum ficam só neste telefone e não entram na cópia na nuvem do NOTHING.</T>
      <Button kind="ghost" label="Apagar dados do Jejum" onPress={wipe} />
    </Screen>
  );
}


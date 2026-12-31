import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, EmptyState, ErrorState, Field, Loading, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import type { ScreenProps } from '@nothing/core/registry';
import { getGoals, loadSeries, setGoal, type LoadedSeries } from '@nothing/services/dados/insights';
import {
  CORRELATION_CAUTION, anomalies, backtest, correlate, fillDays, forecast, goalForecastToday, goalProbability, startOfDay, summarize,
  trend, weekdaySeasonality,
} from '@nothing/services/dados/models';
import { WEEKDAYS, capitalise, fmtDate, fmtNumber, fmtPct, fmtValue } from '@nothing/services/dados/format';
import { NotEnough, Sparkline, moduleName } from './ui';

/*
 * Detalhe de uma métrica: gráfico, resumo, tendência com intervalo, previsão a 7 dias com incerteza,
 * qualidade do modelo (erro médio nos últimos 14 dias), dias fora do habitual, dia da semana, relações
 * com as outras métricas e objectivo com a probabilidade de o atingir hoje.
 */

const DAY = 86400000;
const METHOD: Record<string, string> = { regressao: 'regressão linear', 'regressao+semana': 'regressão linear com efeito do dia da semana', media: 'média dos últimos dias, sem tendência clara' };

function Detail({ s, all, focus }: { s: LoadedSeries; all: LoadedSeries[]; focus: string | null }) {
  const u = s.metric.unit;
  const v = (x: number) => fmtValue(x, u);
  const [goalText, setGoalText] = useState(s.goal != null ? fmtNumber(s.goal) : '');
  const [goal, setGoalState] = useState<number | null>(s.goal ?? null);
  const [msg, setMsg] = useState<string | null>(null);

  const m = useMemo(() => {
    const t = Date.now();
    const from = startOfDay(t - 27 * DAY);
    const days = fillDays(s.daily, from, t);
    const an = anomalies(s.daily);
    const anomalyDays = new Set(an.ok ? an.items.map((a) => a.t) : []);
    const highlight = days.map((d, i) => (anomalyDays.has(d.t) ? i : -1)).filter((i) => i >= 0);
    const corr = all.filter((o) => o.metric.id !== s.metric.id).map((o) => {
      const r0 = correlate(s.daily, o.daily, { lag: 0 });
      const r1 = correlate(s.daily, o.daily, { lag: 1 });
      const best = r0.ok && r1.ok ? (Math.abs(r1.rho) > Math.abs(r0.rho) ? r1 : r0) : r0.ok ? r0 : r1;
      return { o, r: best };
    }).sort((a, b) => (a.o.metric.id === focus ? -1 : b.o.metric.id === focus ? 1 : (b.r.ok ? Math.abs(b.r.rho) : -1) - (a.r.ok ? Math.abs(a.r.rho) : -1)));
    return {
      values: days.map((d) => d.v), highlight, sm: summarize(s.daily, t), tr: trend(s.daily), fc: forecast(s.daily, { from: t }), bt: backtest(s.daily),
      an, wk: weekdaySeasonality(s.daily), corr,
    };
  }, [s, all, focus]);

  const goalView = useMemo(() => {
    if (goal == null) return null;
    const higher = s.metric.higherIsBetter !== false;
    if (s.metric.daily === 'sum' && higher) {
      const g = goalForecastToday(s.raw, goal, { now: Date.now() });
      if (g.ok) return { text: `Hoje leva ${v(g.soFar)}. Ao ritmo habitual chega a cerca de ${v(g.projected)}, entre ${v(g.lo)} e ${v(g.hi)}. Probabilidade de atingir ${v(goal)}: ${fmtPct(g.p)}, pelos últimos ${g.n} dias.` };
    }
    const p = goalProbability(s.daily, goal, { higherIsBetter: higher, now: Date.now() });
    if (!p.ok) return { insufficient: p };
    return { text: `Probabilidade de atingir ${v(goal)} hoje: ${fmtPct(p.p)}, entre ${fmtPct(p.lo)} e ${fmtPct(p.hi)}. ${p.method === 'logistica' ? 'Modelo de regressão logística' : 'Frequência com que atingiu'} em ${p.n} dias, com ${p.hits} dias atingidos.` };
  }, [goal, s]);

  const saveGoal = async () => {
    const t = goalText.trim().replace(/\s/g, '').replace(',', '.');
    if (!t) { await setGoal(s.metric.id, null); setGoalState(null); setMsg('Objectivo retirado.'); return; }
    const n = Number(t);
    if (!Number.isFinite(n)) { setMsg('Escreva um número, por exemplo 2000.'); return; }
    await setGoal(s.metric.id, n);
    setGoalState(n);
    setMsg('Objectivo guardado.');
  };

  const { values, highlight, sm, tr, fc, bt, an, wk, corr } = m;
  return (
    <Screen title={s.metric.label} subtitle={`${moduleName(s.metric.app)}, em ${u}`}>
      <Card>
        <Sparkline values={values} forecast={fc.ok ? fc.points : undefined} height={96} highlight={highlight}
          label={`Gráfico de ${s.metric.label}: últimos 28 dias${fc.ok ? ' e previsão de 7 dias' : ''}${highlight.length ? `, com ${highlight.length} dias fora do habitual a destaque` : ''}`} />
        <T size={12} muted style={{ marginTop: 8 }}>Últimos 28 dias. A cor de destaque marca dias fora do habitual; as barras claras são a previsão e o seu intervalo.</T>
      </Card>

      <SectionTitle>Resumo</SectionTitle>
      <T size={14}>{[
        sm.last != null && sm.lastAt != null ? `Último valor: ${v(sm.last)}, a ${fmtDate(sm.lastAt)}.` : 'Sem registos.',
        sm.mean7 != null ? `Média dos últimos 7 dias: ${v(sm.mean7)}.` : null,
        sm.prev7 != null ? `Nos 7 dias anteriores: ${v(sm.prev7)}.` : null,
        sm.change7Pct != null ? `Variação: ${sm.change7Pct >= 0 ? 'mais' : 'menos'} ${fmtNumber(Math.abs(sm.change7Pct), 0)}%.` : null,
        `${sm.days} dias com dados.`,
      ].filter(Boolean).join(' ')}</T>

      <SectionTitle>Tendência</SectionTitle>
      {tr.ok
        ? <T size={14}>{tr.direction === 'estavel'
          ? `Sem tendência clara nos últimos ${tr.n} dias com dados: o intervalo de 95% da variação semanal vai de ${v(tr.slopeLo * 7)} a ${v(tr.slopeHi * 7)} e inclui zero.`
          : `${capitalise(tr.direction === 'sobe' ? 'a subir' : 'a descer')}: ${v(Math.abs(tr.slopePerDay * 7))} por semana, com intervalo de 95% entre ${v(tr.slopeLo * 7)} e ${v(tr.slopeHi * 7)}. Nível actual, pela média exponencial: ${v(tr.level)}.`}</T>
        : <NotEnough what="Tendência" have={tr.have} need={tr.need} />}

      <SectionTitle>Previsão a 7 dias</SectionTitle>
      {fc.ok ? (
        <>
          {fc.points.map((p) => (
            <View key={p.t} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={14}>{`${capitalise(WEEKDAYS[new Date(p.t).getDay()])}, ${fmtDate(p.t)}`}</T>
              <T size={14} muted>{`${v(p.y)} (${v(p.lo)} a ${v(p.hi)})`}</T>
            </View>
          ))}
          <T size={12} muted>{`Método: ${METHOD[fc.method]}, com ${fc.n} dias. Entre parênteses, o intervalo de previsão de 95%.`}</T>
        </>
      ) : <NotEnough what="Previsão" have={fc.have} need={fc.need} />}

      <SectionTitle>Qualidade do modelo</SectionTitle>
      {bt.ok
        ? <T size={14}>{`Nos últimos ${bt.n} dias, a previsão para o dia seguinte errou em média ${v(bt.mae)}. Repetir o valor do dia anterior errava ${v(bt.naiveMae)}. ${bt.skill > 0.05 ? `O modelo é ${fmtNumber(bt.skill * 100, 0)}% melhor.` : 'O modelo não é melhor do que isso: trate a previsão com cautela.'}`}</T>
        : <NotEnough what="Qualidade do modelo" have={bt.have} need={bt.need} />}

      <SectionTitle>Fora do habitual</SectionTitle>
      {an.ok
        ? an.items.length
          ? an.items.slice(-6).reverse().map((a) => <T key={a.t} size={14}>{`${capitalise(fmtDate(a.t))}: ${v(a.v)}, muito ${a.direction === 'alto' ? 'acima' : 'abaixo'} do habitual (${v(a.expected)}).`}</T>)
          : <T size={14} muted>{`Nenhum dia fora do habitual nos últimos 60 dias. Habitual: ${v(an.median)}.`}</T>
        : <NotEnough what="Dias fora do habitual" have={an.have} need={an.need} />}

      <SectionTitle>Dia da semana</SectionTitle>
      {wk.ok
        ? <>
          {wk.effects.map((e, d) => e == null ? null : (
            <View key={d} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={14}>{capitalise(WEEKDAYS[d])}</T>
              <T size={14} muted>{v(wk.mean + e)}</T>
            </View>
          ))}
          <T size={12} muted>{`O dia da semana explica ${fmtNumber(wk.strength * 100, 0)}% da variação.`}</T>
        </>
        : <NotEnough what="Efeito do dia da semana" have={wk.have} need={wk.need} />}

      <SectionTitle>Relações com outras métricas</SectionTitle>
      {corr.filter((c) => c.r.ok).length ? (
        <>
          {corr.filter((c) => c.r.ok).slice(0, 6).map(({ o, r }) => r.ok && (
            <T key={o.metric.id} size={14}>{`${o.metric.label}${r.lag === 1 ? ' (dia seguinte)' : ''}: relação ${r.strength}${r.rho < 0 ? ' inversa' : ''}, Spearman ${fmtNumber(r.rho, 2)}, Pearson ${fmtNumber(r.r, 2)}, ${r.n} dias, p ${r.p < 0.001 ? 'abaixo de 0,001' : fmtNumber(r.p, 3)}.`}</T>
          ))}
          <T size={12} muted>{CORRELATION_CAUTION}</T>
        </>
      ) : <T size={14} muted>{all.length > 1 ? 'Dados insuficientes: são precisos 14 dias em comum com outra métrica.' : 'Ainda não há outras métricas para comparar.'}</T>}

      <SectionTitle>Objectivo</SectionTitle>
      <Field label={`Objectivo diário em ${u}`} value={goalText} onChangeText={setGoalText} keyboardType="decimal-pad" placeholder="Sem objectivo" />
      <Button kind="ghost" label="Guardar objectivo" onPress={() => { saveGoal().catch(() => setMsg('Não consegui guardar.')); }} />
      {msg && <T size={13} muted>{msg}</T>}
      {goalView && ('text' in goalView ? <T size={14}>{goalView.text}</T> : goalView.insufficient && <NotEnough what="Probabilidade do objectivo" have={goalView.insufficient.have} need={goalView.insufficient.need} />)}
    </Screen>
  );
}

export function MetricaScreen({ params }: ScreenProps) {
  const [st, setSt] = useState<{ status: 'loading' | 'ready' | 'error'; all: LoadedSeries[] }>({ status: 'loading', all: [] });
  const load = useCallback(async () => {
    try { await getGoals(); setSt({ status: 'ready', all: await loadSeries() }); } catch { setSt({ status: 'error', all: [] }); }
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  if (st.status === 'loading') return <Screen title="Métrica"><Loading label="A calcular" /></Screen>;
  if (st.status === 'error') return <Screen title="Métrica"><ErrorState message="Não consegui ler esta métrica." onRetry={load} /></Screen>;
  const s = st.all.find((x) => x.metric.id === params?.id);
  if (!s) return <Screen title="Métrica"><EmptyState title="Métrica não encontrada" hint="A app que a produz pode não estar instalada nesta versão." /></Screen>;
  return <Detail s={s} all={st.all} focus={typeof params?.outra === 'string' ? params.outra : null} />;
}


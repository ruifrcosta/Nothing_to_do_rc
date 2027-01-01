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
import { tLauncher } from '../i18n';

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
      if (g.ok) return { text: tLauncher('dados_metrica.hoje_leva_ao_ritmo', { v: v(g.soFar), v2: v(g.projected), v3: v(g.lo), v4: v(g.hi), v5: v(goal), v6: fmtPct(g.p), n: g.n }) };
    }
    const p = goalProbability(s.daily, goal, { higherIsBetter: higher, now: Date.now() });
    if (!p.ok) return { insufficient: p };
    return { text: tLauncher('dados_metrica.probabilidade_atingir_hoje_entre', { v: v(goal), v2: fmtPct(p.p), v3: fmtPct(p.lo), v4: fmtPct(p.hi), v5: p.method === 'logistica' ? tLauncher('dados_metrica.modelo_regressao_logistica') : tLauncher('dados_metrica.frequencia_atingiu'), n: p.n, hits: p.hits }) };
  }, [goal, s]);

  const saveGoal = async () => {
    const t = goalText.trim().replace(/\s/g, '').replace(',', '.');
    if (!t) { await setGoal(s.metric.id, null); setGoalState(null); setMsg(tLauncher('dados_metrica.objectivo_retirado')); return; }
    const n = Number(t);
    if (!Number.isFinite(n)) { setMsg(tLauncher('dados_metrica.escreva_numero_exemplo_2000')); return; }
    await setGoal(s.metric.id, n);
    setGoalState(n);
    setMsg(tLauncher('dados_metrica.objectivo_guardado'));
  };

  const { values, highlight, sm, tr, fc, bt, an, wk, corr } = m;
  return (
    <Screen title={s.metric.label} subtitle={tLauncher('dados_metrica.em', { v: moduleName(s.metric.app), u })}>
      <Card>
        <Sparkline values={values} forecast={fc.ok ? fc.points : undefined} height={96} highlight={highlight}
          label={tLauncher('dados_metrica.grafico_ultimos_28_dias', { metricLabel: s.metric.label, v: fc.ok ? tLauncher('dados_metrica.previsao_7_dias') : '', v2: highlight.length ? tLauncher('dados_metrica.dias_fora_habitual_destaque', { highlightLength: highlight.length }) : '' })} />
        <T size={12} muted style={{ marginTop: 8 }}>{tLauncher('dados_metrica.ultimos_28_dias_cor')}</T>
      </Card>

      <SectionTitle>{tLauncher('dados_metrica.resumo')}</SectionTitle>
      <T size={14}>{[
        sm.last != null && sm.lastAt != null ? tLauncher('dados_metrica.ultimo_valor', { v: v(sm.last), v2: fmtDate(sm.lastAt) }) : tLauncher('dados_metrica.sem_registos'),
        sm.mean7 != null ? tLauncher('dados_metrica.media_ultimos_7_dias', { v: v(sm.mean7) }) : null,
        sm.prev7 != null ? tLauncher('dados_metrica.nos_7_dias_anteriores', { v: v(sm.prev7) }) : null,
        sm.change7Pct != null ? tLauncher('dados_metrica.variacao', { v: sm.change7Pct >= 0 ? 'mais' : 'menos', v2: fmtNumber(Math.abs(sm.change7Pct), 0) }) : null,
        tLauncher('dados_metrica.dias_dados', { days: sm.days }),
      ].filter(Boolean).join(' ')}</T>

      <SectionTitle>{tLauncher('dados_metrica.tendencia')}</SectionTitle>
      {tr.ok
        ? <T size={14}>{tr.direction === 'estavel'
          ? tLauncher('dados_metrica.sem_tendencia_clara_nos', { n: tr.n, v: v(tr.slopeLo * 7), v2: v(tr.slopeHi * 7) })
          : tLauncher('dados_metrica.semana_intervalo_95_entre', { v: capitalise(tr.direction === 'sobe' ? tLauncher('dados_metrica.subir') : tLauncher('dados_metrica.descer')), v2: v(Math.abs(tr.slopePerDay * 7)), v3: v(tr.slopeLo * 7), v4: v(tr.slopeHi * 7), v5: v(tr.level) })}</T>
        : <NotEnough what="Tendência" have={tr.have} need={tr.need} />}

      <SectionTitle>{tLauncher('dados_metrica.previsao_7_dias_2')}</SectionTitle>
      {fc.ok ? (
        <>
          {fc.points.map((p) => (
            <View key={p.t} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={14}>{`${capitalise(WEEKDAYS[new Date(p.t).getDay()])}, ${fmtDate(p.t)}`}</T>
              <T size={14} muted>{tLauncher('dados_metrica.a', { v: v(p.y), v2: v(p.lo), v3: v(p.hi) })}</T>
            </View>
          ))}
          <T size={12} muted>{tLauncher('dados_metrica.metodo_dias_entre_parenteses', { v: METHOD[fc.method], n: fc.n })}</T>
        </>
      ) : <NotEnough what="Previsão" have={fc.have} need={fc.need} />}

      <SectionTitle>{tLauncher('dados_metrica.qualidade_modelo')}</SectionTitle>
      {bt.ok
        ? <T size={14}>{tLauncher('dados_metrica.nos_ultimos_dias_previsao', { n: bt.n, v: v(bt.mae), v2: v(bt.naiveMae), v3: bt.skill > 0.05 ? tLauncher('dados_metrica.modelo_melhor', { v: fmtNumber(bt.skill * 100, 0) }) : tLauncher('dados_metrica.modelo_nao_melhor_isso') })}</T>
        : <NotEnough what="Qualidade do modelo" have={bt.have} need={bt.need} />}

      <SectionTitle>{tLauncher('dados_metrica.fora_habitual')}</SectionTitle>
      {an.ok
        ? an.items.length
          ? an.items.slice(-6).reverse().map((a) => <T key={a.t} size={14}>{tLauncher('dados_metrica.muito_habitual', { v: capitalise(fmtDate(a.t)), v2: v(a.v), v3: a.direction === 'alto' ? 'acima' : 'abaixo', v4: v(a.expected) })}</T>)
          : <T size={14} muted>{tLauncher('dados_metrica.nenhum_dia_fora_habitual', { v: v(an.median) })}</T>
        : <NotEnough what="Dias fora do habitual" have={an.have} need={an.need} />}

      <SectionTitle>{tLauncher('dados_metrica.dia_semana')}</SectionTitle>
      {wk.ok
        ? <>
          {wk.effects.map((e, d) => e == null ? null : (
            <View key={d} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={14}>{capitalise(WEEKDAYS[d])}</T>
              <T size={14} muted>{v(wk.mean + e)}</T>
            </View>
          ))}
          <T size={12} muted>{tLauncher('dados_metrica.dia_semana_explica_variacao', { v: fmtNumber(wk.strength * 100, 0) })}</T>
        </>
        : <NotEnough what="Efeito do dia da semana" have={wk.have} need={wk.need} />}

      <SectionTitle>{tLauncher('dados_metrica.relacoes_outras_metricas')}</SectionTitle>
      {corr.filter((c) => c.r.ok).length ? (
        <>
          {corr.filter((c) => c.r.ok).slice(0, 6).map(({ o, r }) => r.ok && (
            <T key={o.metric.id} size={14}>{tLauncher('dados_metrica.relacao_spearman_pearson_dias', { metricLabel: o.metric.label, v: r.lag === 1 ? tLauncher('dados_metrica.dia_seguinte') : '', strength: r.strength, v2: r.rho < 0 ? ' inversa' : '', v3: fmtNumber(r.rho, 2), v4: fmtNumber(r.r, 2), n: r.n, v5: r.p < 0.001 ? tLauncher('dados_metrica.abaixo_0_001') : fmtNumber(r.p, 3) })}</T>
          ))}
          <T size={12} muted>{CORRELATION_CAUTION}</T>
        </>
      ) : <T size={14} muted>{all.length > 1 ? tLauncher('dados_metrica.dados_insuficientes_sao_precisos') : tLauncher('dados_metrica.ainda_nao_ha_outras')}</T>}

      <SectionTitle>{tLauncher('dados_metrica.objectivo')}</SectionTitle>
      <Field label={tLauncher('dados_metrica.objectivo_diario', { u })} value={goalText} onChangeText={setGoalText} keyboardType="decimal-pad" placeholder={tLauncher('dados_metrica.sem_objectivo')} />
      <Button kind="ghost" label={tLauncher('dados_metrica.guardar_objectivo')} onPress={() => { saveGoal().catch(() => setMsg(tLauncher('dados_metrica.nao_consegui_guardar'))); }} />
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
  if (st.status === 'loading') return <Screen title={tLauncher('dados_metrica.metrica')}><Loading label={tLauncher('dados_metrica.calcular')} /></Screen>;
  if (st.status === 'error') return <Screen title={tLauncher('dados_metrica.metrica')}><ErrorState message={tLauncher('metricascreen.nao_consegui_ler_esta')} onRetry={load} /></Screen>;
  const s = st.all.find((x) => x.metric.id === params?.id);
  if (!s) return <Screen title={tLauncher('dados_metrica.metrica')}><EmptyState title={tLauncher('dados_metrica.metrica_nao_encontrada')} hint={tLauncher('dados_metrica.app_produz_pode_nao')} /></Screen>;
  return <Detail s={s} all={st.all} focus={typeof params?.outra === 'string' ? params.outra : null} />;
}


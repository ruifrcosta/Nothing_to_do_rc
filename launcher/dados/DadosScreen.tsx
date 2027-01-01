import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, EmptyState, ErrorState, Loading, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { TYPE_LABEL, useInsights, type Insight, type LoadedSeries } from '@nothing/services/dados/insights';
import { fillDays, forecast, startOfDay, summarize, trend } from '@nothing/services/dados/models';
import { fmtValue } from '@nothing/services/dados/format';
import { toCsv } from '@nothing/services/dados/exportar';
import { runSelfCheck, safeModes, type HealthReport } from '@nothing/services/dados/saude-app';
import { Sparkline, ToneDot, moduleName } from './ui';
import { tLauncher } from '../i18n';

/*
 * Ecrã Dados: leituras do dia (tendências, mudanças, dias fora do habitual, previsões, relações),
 * todas as métricas com gráfico, tendência e previsão, o estado do sistema e a exportação em CSV.
 * Tudo é calculado no telefone.
 */

export const PRIVACY = 'Tudo é calculado neste telefone: os valores, os modelos e as leituras não saem do aparelho. Só sai o CSV que escolher partilhar. Os relatórios de erros continuam a depender da autorização em Definições, Sobre, Registo de erros.';

function InsightCard({ i, onOpen, onDismiss }: { i: Insight; onOpen: () => void; onDismiss: () => void }) {
  const { theme } = useTheme();
  return (
    <Card onPress={onOpen} accessibilityLabel={`${TYPE_LABEL[i.type]}. ${i.text}`}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <ToneDot tone={i.tone} />
        <View style={{ flex: 1, gap: 4 }}>
          <T size={12} muted>{`${TYPE_LABEL[i.type]}${i.byModel ? tLauncher('dados.escrito_pelo_fdaie') : ''}`}</T>
          <T size={15}>{i.text}</T>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <T size={12} muted>{tLauncher('dados.confianca', { v: i.confidence >= 0.75 ? 'alta' : i.confidence >= 0.45 ? tLauncher('dados.media') : 'baixa' })}</T>
            <Pressable onPress={onDismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel={tLauncher('dados.dispensar_esta_leitura')}>
              <T size={13} style={{ color: theme.muted, textDecorationLine: 'underline' }}>{tLauncher('dados.dispensar')}</T>
            </Pressable>
          </View>
        </View>
      </View>
    </Card>
  );
}

const DIR: Record<string, string> = { sobe: 'a subir', desce: 'a descer', estavel: 'estável' };

function MetricRow({ s, onPress }: { s: LoadedSeries; onPress: () => void }) {
  const view = useMemo(() => {
    const now = Date.now();
    const from = startOfDay(now - 27 * 86400000);
    const values = fillDays(s.daily, from, now).map((d) => d.v);
    const sm = summarize(s.daily, now);
    const tr = trend(s.daily);
    const fc = forecast(s.daily, { from: now });
    return { values, sm, tr, fc };
  }, [s]);
  const { values, sm, tr, fc } = view;
  const u = s.metric.unit;
  const line = [
    sm.last != null ? tLauncher('dados.ultimo', { v: fmtValue(sm.last, u) }) : tLauncher('dados.sem_registos'),
    sm.mean7 != null ? tLauncher('dados.media_7_dias', { v: fmtValue(sm.mean7, u) }) : null,
    tr.ok ? DIR[tr.direction] : null,
  ].filter(Boolean).join(', ');
  return (
    <Card onPress={onPress} accessibilityLabel={`${s.metric.label}. ${line}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Dot size={18} style={{ flex: 1 }} numberOfLines={1}>{s.metric.label}</Dot>
        <T size={12} muted>{moduleName(s.metric.app)}</T>
      </View>
      <View style={{ marginVertical: 12 }}>
        <Sparkline values={values} forecast={fc.ok ? fc.points : undefined} label={tLauncher('dados.grafico_ultimos_28_dias', { metricLabel: s.metric.label, v: fc.ok ? tLauncher('dados.previsao_7_dias') : '' })} />
      </View>
      <T size={13} muted>{line}</T>
      {fc.ok
        ? <T size={13} muted>{tLauncher('dados.previsao_7_dias_perto', { v: fmtValue(fc.points[fc.points.length - 1].y, u), v2: fmtValue(fc.points[fc.points.length - 1].lo, u), v3: fmtValue(fc.points[fc.points.length - 1].hi, u) })}</T>
        : <T size={13} muted>{tLauncher('dados.previsao_dados_insuficientes_dias', { have: fc.have, need: fc.need })}</T>}
    </Card>
  );
}

function SystemSummary({ onOpen }: { onOpen: () => void }) {
  const [r, setR] = useState<HealthReport | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { runSelfCheck().then(setR).catch(() => setErr(true)); }, []);
  if (err) return <T size={13} muted>{tLauncher('dados.nao_consegui_analisar_estado')}</T>;
  if (!r) return <Loading label={tLauncher('dados.analisar_app')} />;
  const safe = Object.keys(safeModes());
  const worst = r.modules.filter((m) => m.label !== 'estável').slice(0, 2);
  return (
    <Card onPress={onOpen} accessibilityLabel={tLauncher('dados.estado_sistema_100', { overall: r.overall })}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Dot size={34}>{String(r.overall)}</Dot>
        <T size={14} muted>{tLauncher('dados.100')}</T>
      </View>
      <T size={14}>{r.overall >= 85 ? tLauncher('dados.app_esta_estavel') : r.overall >= 60 ? tLauncher('dados.ha_partes_app_pedem') : tLauncher('dados.app_tem_tido_falhas')}</T>
      {worst.map((m) => <T key={m.module} size={13} muted>{tLauncher('dados.100_falhas_7_dias', { v: moduleName(m.module), score: m.score, crashes7d: m.crashes7d })}</T>)}
      {!!safe.length && <T size={13} muted>{tLauncher('dados.modo_seguro_ligado', { v: safe.map(moduleName).join(', ') })}</T>}
      <T size={13} muted style={{ marginTop: 8 }}>{tLauncher('dados.ver_estado_completo')}</T>
    </Card>
  );
}

export function DadosScreen() {
  const { go } = useNav();
  const ins = useInsights();
  const [msg, setMsg] = useState<string | null>(null);
  const series = ins.series;
  const withData = series.filter((s) => s.daily.length > 0);

  const exportCsv = async () => {
    try {
      const csv = toCsv(withData);
      try { await FileSystem.writeAsStringAsync(`${FileSystem.documentDirectory ?? ''}nothing-dados.csv`, csv); } catch {}
      const max = 200_000;
      await Share.share({ get title() { return tLauncher('dados.dados_nothing'); }, message: csv.length > max ? csv.slice(0, csv.lastIndexOf('\n', max)) : csv });
      setMsg(csv.length > max ? tLauncher('dados.csv_era_grande_partilha') : null);
    } catch {
      setMsg(tLauncher('dados.nao_consegui_preparar_csv'));
    }
  };

  if (ins.status === 'loading') return <Screen title={tLauncher('dados.dados')}><Loading label={tLauncher('dados.calcular')} /></Screen>;
  if (ins.status === 'error') return <Screen title={tLauncher('dados.dados')}><ErrorState message={tLauncher('dadosscreen.nao_consegui_calcular_dados')} onRetry={ins.refresh} /></Screen>;

  return (
    <Screen title={tLauncher('dados.dados')} subtitle={tLauncher('dados.leituras_previsoes_estado_app')} onRefresh={ins.refresh}>
      <SectionTitle>{tLauncher('dados.leituras_hoje')}</SectionTitle>
      {ins.list.length
        ? ins.list.map((i) => (
          <InsightCard key={i.id} i={i}
            onOpen={() => { ins.open(i); go('dados', 'metrica', { id: i.metricIds[0], outra: i.metricIds[1] ?? null }); }}
            onDismiss={() => { ins.dismiss(i).catch(() => {}); }} />
        ))
        : <T size={14} muted>{withData.length ? tLauncher('dados.ainda_nao_ha_nada') : tLauncher('dados.sem_leituras_agora')}</T>}

      <SectionTitle>{tLauncher('dados.metricas')}</SectionTitle>
      {withData.length
        ? withData.map((s) => <MetricRow key={s.metric.id} s={s} onPress={() => go('dados', 'metrica', { id: s.metric.id })} />)
        : <EmptyState title={tLauncher('dados.ainda_sem_dados')} hint={tLauncher('dados.use_apps_saude_jejum')} />}
      {series.length > withData.length && <T size={13} muted>{tLauncher('dados.sem_registos_ainda', { v: series.filter((s) => !s.daily.length).map((s) => s.metric.label).join(', ') })}</T>}

      <SectionTitle>{tLauncher('dados.estado_sistema')}</SectionTitle>
      <SystemSummary onOpen={() => go('dados', 'sistema')} />

      <SectionTitle>{tLauncher('dados.privacidade')}</SectionTitle>
      <T size={14} muted>{PRIVACY}</T>
      <Button kind="ghost" label={tLauncher('dados.exportar_csv')} disabled={!withData.length} onPress={exportCsv} />
      {msg && <T size={13} muted>{msg}</T>}
      <Row title={tLauncher('dados.como_funciona')} subtitle={tLauncher('dados.modelos_limites_aprende_leituras')} onPress={() => go('dados', 'sobre')} />
    </Screen>
  );
}

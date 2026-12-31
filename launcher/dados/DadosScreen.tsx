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
          <T size={12} muted>{`${TYPE_LABEL[i.type]}${i.byModel ? ', escrito pelo FDAIE' : ''}`}</T>
          <T size={15}>{i.text}</T>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <T size={12} muted>{`Confiança ${i.confidence >= 0.75 ? 'alta' : i.confidence >= 0.45 ? 'média' : 'baixa'}`}</T>
            <Pressable onPress={onDismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dispensar esta leitura">
              <T size={13} style={{ color: theme.muted, textDecorationLine: 'underline' }}>Dispensar</T>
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
    sm.last != null ? `Último: ${fmtValue(sm.last, u)}` : 'Sem registos',
    sm.mean7 != null ? `média de 7 dias ${fmtValue(sm.mean7, u)}` : null,
    tr.ok ? DIR[tr.direction] : null,
  ].filter(Boolean).join(', ');
  return (
    <Card onPress={onPress} accessibilityLabel={`${s.metric.label}. ${line}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Dot size={18} style={{ flex: 1 }} numberOfLines={1}>{s.metric.label}</Dot>
        <T size={12} muted>{moduleName(s.metric.app)}</T>
      </View>
      <View style={{ marginVertical: 12 }}>
        <Sparkline values={values} forecast={fc.ok ? fc.points : undefined} label={`Gráfico de ${s.metric.label}, últimos 28 dias${fc.ok ? ' e previsão de 7 dias' : ''}`} />
      </View>
      <T size={13} muted>{line}</T>
      {fc.ok
        ? <T size={13} muted>{`Previsão a 7 dias: perto de ${fmtValue(fc.points[fc.points.length - 1].y, u)}, entre ${fmtValue(fc.points[fc.points.length - 1].lo, u)} e ${fmtValue(fc.points[fc.points.length - 1].hi, u)}`}</T>
        : <T size={13} muted>{`Previsão: dados insuficientes, ${fc.have} de ${fc.need} dias`}</T>}
    </Card>
  );
}

function SystemSummary({ onOpen }: { onOpen: () => void }) {
  const [r, setR] = useState<HealthReport | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { runSelfCheck().then(setR).catch(() => setErr(true)); }, []);
  if (err) return <T size={13} muted>Não consegui analisar o estado da app agora.</T>;
  if (!r) return <Loading label="A analisar a app" />;
  const safe = Object.keys(safeModes());
  const worst = r.modules.filter((m) => m.label !== 'estável').slice(0, 2);
  return (
    <Card onPress={onOpen} accessibilityLabel={`Estado do sistema: ${r.overall} em 100`}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Dot size={34}>{String(r.overall)}</Dot>
        <T size={14} muted>em 100</T>
      </View>
      <T size={14}>{r.overall >= 85 ? 'A app está estável.' : r.overall >= 60 ? 'Há partes da app que pedem atenção.' : 'A app tem tido falhas.'}</T>
      {worst.map((m) => <T key={m.module} size={13} muted>{`${moduleName(m.module)}: ${m.score} em 100, ${m.crashes7d} falhas em 7 dias`}</T>)}
      {!!safe.length && <T size={13} muted>{`Modo seguro ligado: ${safe.map(moduleName).join(', ')}`}</T>}
      <T size={13} muted style={{ marginTop: 8 }}>Ver o estado completo</T>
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
      await Share.share({ title: 'Dados do NOTHING', message: csv.length > max ? csv.slice(0, csv.lastIndexOf('\n', max)) : csv });
      setMsg(csv.length > max ? 'O CSV era grande: a partilha leva o início. O ficheiro completo ficou em nothing-dados.csv, na pasta da app.' : null);
    } catch {
      setMsg('Não consegui preparar o CSV. Tente de novo.');
    }
  };

  if (ins.status === 'loading') return <Screen title="Dados"><Loading label="A calcular" /></Screen>;
  if (ins.status === 'error') return <Screen title="Dados"><ErrorState message="Não consegui calcular os dados." onRetry={ins.refresh} /></Screen>;

  return (
    <Screen title="Dados" subtitle="Leituras, previsões e o estado da app, calculados no telefone" onRefresh={ins.refresh}>
      <SectionTitle>Leituras de hoje</SectionTitle>
      {ins.list.length
        ? ins.list.map((i) => (
          <InsightCard key={i.id} i={i}
            onOpen={() => { ins.open(i); go('dados', 'metrica', { id: i.metricIds[0], outra: i.metricIds[1] ?? null }); }}
            onDismiss={() => { ins.dismiss(i).catch(() => {}); }} />
        ))
        : <T size={14} muted>{withData.length ? 'Ainda não há nada que se destaque. As leituras aparecem quando houver dados suficientes para serem fiáveis.' : 'Sem leituras por agora.'}</T>}

      <SectionTitle>Métricas</SectionTitle>
      {withData.length
        ? withData.map((s) => <MetricRow key={s.metric.id} s={s} onPress={() => go('dados', 'metrica', { id: s.metric.id })} />)
        : <EmptyState title="Ainda sem dados" hint="Use as apps de Saúde, Jejum, Treino e Bem-estar, ou o próprio NOTHING, e as métricas aparecem aqui." />}
      {series.length > withData.length && <T size={13} muted>{`Sem registos ainda: ${series.filter((s) => !s.daily.length).map((s) => s.metric.label).join(', ')}.`}</T>}

      <SectionTitle>Estado do sistema</SectionTitle>
      <SystemSummary onOpen={() => go('dados', 'sistema')} />

      <SectionTitle>Privacidade</SectionTitle>
      <T size={14} muted>{PRIVACY}</T>
      <Button kind="ghost" label="Exportar CSV" disabled={!withData.length} onPress={exportCsv} />
      {msg && <T size={13} muted>{msg}</T>}
      <Row title="Como funciona" subtitle="Os modelos, os limites e o que se aprende com as leituras" onPress={() => go('dados', 'sobre')} />
    </Screen>
  );
}

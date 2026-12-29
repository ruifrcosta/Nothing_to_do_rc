import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import { useTheme } from '@nothing/core/theme';
import { formatBytes, thermalLabel, useDeviceSpecs, type DeviceSpecs } from '@nothing/core/device';
import {
  MODELS, assess, cancelDownload, clearModelError, downloadModel, fastModel, recommend, removeModel, selectModel, slowForAgent, useModelManager,
  type Assessment, type ManagerState, type ModelInfo,
} from '@nothing/core/llm';
import { Button, Card, Dot, EmptyState, Screen, SectionTitle, T } from '@nothing/ui/kit';

/*
 * Gestor de modelos do FDAIE: ficha do telefone e lista de modelos com o que cabe neste aparelho.
 * Nada se descarrega sem a pessoa pedir; modelos pesados demais ficam desactivados com o motivo.
 */

const ORDER: Record<Assessment['verdict'], number> = { recomendado: 0, compativel: 1, 'sem-espaco': 2, pesado: 3 };
const BADGE: Record<Assessment['verdict'], string> = { recomendado: 'Recomendado', compativel: 'Compatível', 'sem-espaco': 'Sem espaço', pesado: 'Pesado demais' };

function cpuLine(d: DeviceSpecs): string {
  const parts: string[] = [];
  if (d.cores) parts.push(`${d.cores} núcleos${d.bigCores ? `, ${d.bigCores} de alto desempenho` : ''}`);
  if (d.topFreqKhz) parts.push(`até ${(d.topFreqKhz / 1e6).toFixed(1).replace('.', ',')} GHz`);
  const ext = [d.dotprod ? 'produto escalar' : null, d.i8mm ? 'i8mm' : null].filter(Boolean);
  if (ext.length) parts.push(`instruções: ${ext.join(' e ')}`);
  return parts.join(', ') || 'Sem leitura';
}

/** Ficha do telefone: memória, processador, armazenamento livre e temperatura. */
export function DeviceSummary({ specs }: { specs: DeviceSpecs | null }) {
  const { theme } = useTheme();
  const line = (label: string, value: string, warn = false) => (
    <View key={label} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <T size={14} muted style={{ width: 112 }}>{label}</T>
      <T size={14} style={{ flex: 1, color: warn ? theme.accent : theme.ink }}>{value}</T>
    </View>
  );
  if (!specs) return <Card><Dot size={22}>Este telefone</Dot><T size={13} muted style={{ marginTop: 6 }}>A ler a ficha do telefone.</T></Card>;
  const ram = specs.totalRam != null
    ? `${formatBytes(specs.totalRam)}${specs.availRam != null ? `, ${formatBytes(specs.availRam)} livres agora` : ''}${specs.lowRamDevice ? ', aparelho de pouca memória' : ''}`
    : 'Sem leitura';
  const temp = specs.thermalStatus >= 0 ? thermalLabel(specs.thermalStatus) : 'Sem leitura neste Android';
  const battery = specs.battery >= 0 ? `Bateria a ${specs.battery}%${specs.charging ? ', a carregar' : ''}${specs.powerSave ? ', poupança de energia ligada' : ''}` : null;
  return (
    <Card>
      <Dot size={22}>Este telefone</Dot>
      {!specs.native && <T size={13} muted style={{ marginTop: 6 }}>Esta versão da app não lê a memória nem o processador. Só os modelos leves ficam disponíveis até actualizar o NOTHING.</T>}
      <View style={{ marginTop: 10 }}>
        {line('Memória', ram, specs.lowMemory)}
        {line('Processador', [specs.soc, cpuLine(specs)].filter(Boolean).join('. '))}
        {line('Espaço livre', formatBytes(specs.freeStorage))}
        {line('Temperatura', battery ? `${temp}. ${battery}` : temp, specs.thermalStatus >= 3)}
      </View>
    </Card>
  );
}

function Badge({ verdict }: { verdict: Assessment['verdict'] }) {
  const { theme } = useTheme();
  const strong = verdict === 'recomendado';
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: strong ? theme.accent : theme.line, backgroundColor: strong ? theme.accent : 'transparent' }}>
      <T size={12} weight="600" style={{ color: strong ? '#FFFFFF' : verdict === 'compativel' ? theme.ink : theme.muted }}>{BADGE[verdict]}</T>
    </View>
  );
}

function ModelLine({ m, a, st, fast }: { m: ModelInfo; a: Assessment; st: ManagerState; fast?: boolean }) {
  const { theme } = useTheme();
  const installed = st.installed.includes(m.id);
  const active = st.active === m.id;
  const dl = st.download?.id === m.id ? st.download : null;
  const busy = !!st.download;
  const blocked = a.verdict === 'pesado' || (!installed && a.verdict === 'sem-espaco');

  const startDownload = () => {
    const go = () => { downloadModel(m.id); };
    const intro = `${m.label} ocupa ${formatBytes(m.bytes)}. Descarregue por Wi-Fi de preferência.`;
    if (m.terms) {
      Alert.alert(`Licença ${m.licence}`, `${m.terms}\n\n${intro}`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Ver os termos', onPress: () => { if (!openInside(m.licenceUrl, { title: 'Termos do modelo' })) Alert.alert('Não consegui abrir a página', 'Tente de novo dentro de momentos.'); } },
        { text: 'Aceitar e descarregar', onPress: go },
      ]);
    } else if (m.bytes > 1e9) {
      Alert.alert('Descarregar o modelo?', intro, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Descarregar', onPress: go }]);
    } else go();
  };
  const remove = () => Alert.alert('Apagar o modelo?', `Liberta ${formatBytes(m.bytes)}. Pode voltar a descarregar quando quiser.`, [
    { text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => { removeModel(m.id); } },
  ]);

  const meta = `${formatBytes(m.bytes)}, ${m.strengths.join(', ')}`;
  return (
    <View style={{ paddingVertical: 14, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: blocked && !installed ? 0.55 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />}
        <T weight="700" style={{ flex: 1 }} numberOfLines={1}>{m.label}</T>
        <Badge verdict={a.verdict} />
      </View>
      <T size={14} muted>{m.detail}</T>
      {fast && <T size={13} weight="600">O mais rápido para o agente neste telefone.</T>}
      <T size={13} muted>{meta}</T>
      <T size={13} muted>{`Português: ${m.pt}`}</T>
      <T size={13} muted>{`Licença: ${m.licence}${m.terms ? '. Exige aceitar os termos do autor.' : ''}`}</T>
      {!!a.reason && <T size={13} style={{ color: a.verdict === 'pesado' ? theme.ink : theme.accent }}>{a.reason}</T>}
      {!a.reason && !!a.note && <T size={13} muted>{a.note}</T>}
      {dl ? (
        <View style={{ gap: 8, marginTop: 6 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(dl.progress * 100) }}>
            <View style={{ width: `${Math.round(dl.progress * 100)}%`, height: 6, backgroundColor: theme.accent }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={13} style={{ flex: 1 }}>{`${Math.round(dl.progress * 100)}%, ${formatBytes(dl.written)} de ${formatBytes(m.bytes)}`}</T>
            <Button kind="ghost" label="Cancelar" onPress={cancelDownload} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          {installed && active && <T size={13} weight="600" style={{ alignSelf: 'center', marginRight: 4 }}>Em uso</T>}
          {installed && !active && a.verdict !== 'pesado' && <Button kind="accent" label="Usar" onPress={() => { selectModel(m.id); }} />}
          {installed && <Button kind="ghost" label="Apagar" onPress={remove} />}
          {!installed && !blocked && <Button kind={a.verdict === 'recomendado' ? 'accent' : 'solid'} label="Descarregar" disabled={busy} onPress={startDownload} />}
        </View>
      )}
    </View>
  );
}

/** Ficha do telefone e lista de modelos. Usado no ecrã Modelos e em Definições, Assistente FDAIE. */
export function ModelManager({ specs, refresh }: { specs: DeviceSpecs | null; refresh: () => void }) {
  const { theme } = useTheme();
  const st = useModelManager();
  // Relê a ficha quando um modelo entra ou sai (espaço livre) e de 15 em 15 segundos (temperatura e memória livre).
  useEffect(() => { refresh(); }, [st.installed.length, st.download?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const i = setInterval(refresh, 15000); return () => clearInterval(i); }, [refresh]);
  const rec = useMemo(() => recommend(specs, st.installed), [specs, st.installed]);
  const fast = useMemo(() => fastModel(specs), [specs]);
  const rows = useMemo(() => MODELS
    .map((m) => ({ m, a: assess(m, specs, st.installed.includes(m.id), rec) }))
    .sort((x, y) => (ORDER[x.a.verdict] - ORDER[y.a.verdict]) || (x.m.bytes - y.m.bytes)), [specs, st.installed, rec]);

  if (Platform.OS !== 'android') return <EmptyState title="Só na app Android" hint="Os modelos correm no telefone, com a app instalada no Android." />;
  const active = st.active ? MODELS.find((m) => m.id === st.active) : null;
  return (
    <>
      <DeviceSummary specs={specs} />
      <T size={14} muted>{active
        ? `Em uso: ${active.label}${st.loaded === active.id ? ', carregado em memória' : ''}. Nada sai do aparelho.`
        : 'Nenhum modelo em uso. Escolha um da lista: só aparecem activos os que este telefone aguenta.'}</T>
      {!!st.error && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <T size={13} style={{ flex: 1, color: theme.accent }}>{st.error}</T>
          <Button kind="ghost" label="Fechar" onPress={clearModelError} />
        </View>
      )}
      {active && slowForAgent(active.id) && fast && fast !== active.id && (
        <T size={13} muted>{`${active.label} responde melhor, mas cada passo do agente demora vários segundos. Para o agente responder mais depressa, use ${MODELS.find((x) => x.id === fast)?.label}. Os pedidos simples (alarmes, mensagens, notícias, números das apps) já correm sem modelo.`}</T>
      )}
      <SectionTitle>Modelos</SectionTitle>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {rows.map(({ m, a }) => <ModelLine key={m.id} m={m} a={a} st={st} fast={fast === m.id && a.verdict !== 'pesado'} />)}
      </View>
      <T size={12} muted>Regra usada: memória total de pelo menos o tamanho do modelo vezes 1,6 mais 1 GB. Antes de carregar, o FDAIE confirma a memória livre e a temperatura. Um só modelo fica em memória de cada vez.</T>
    </>
  );
}

/** Ecrã Modelos do FDAIE (rota assistant/models). */
export function ModelsScreen() {
  const { specs, refresh } = useDeviceSpecs();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }, [refresh]);
  return (
    <Screen title="Modelos" subtitle="Modelos de linguagem no telefone" onRefresh={onRefresh} refreshing={refreshing}>
      <View style={{ gap: 12 }}>
        <ModelManager specs={specs} refresh={refresh} />
      </View>
    </Screen>
  );
}

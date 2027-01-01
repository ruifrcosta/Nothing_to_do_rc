import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import { useTheme } from '@nothing/core/theme';
import { formatBytes, thermalLabel, useDeviceSpecs, type DeviceSpecs } from '@nothing/core/device';
import {
  MODELS, assess, cancelDownload, clearModelError, downloadModel, fastModel, recommend, removeModel, selectModel, slowForAgent, useModelManager,
  type Assessment, type ManagerState, type ModelInfo,
} from '@nothing/core/llm';
import { Button, Card, Dot, EmptyState, Screen, SectionTitle, T, alerta, Badge as UiBadge } from '@nothing/ui/componentes';
import { tLauncher } from '../../i18n';

/*
 * Gestor de modelos do FDAIE: ficha do telefone e lista de modelos com o que cabe neste aparelho.
 * Nada se descarrega sem a pessoa pedir; modelos pesados demais ficam desactivados com o motivo.
 */

const ORDER: Record<Assessment['verdict'], number> = { recomendado: 0, compativel: 1, 'sem-espaco': 2, pesado: 3 };
const BADGE: Record<Assessment['verdict'], string> = { recomendado: 'Recomendado', compativel: 'Compatível', 'sem-espaco': 'Sem espaço', pesado: 'Pesado demais' };

function cpuLine(d: DeviceSpecs): string {
  const parts: string[] = [];
  if (d.cores) parts.push(tLauncher('assistente_modelos.nucleos', { cores: d.cores, v: d.bigCores ? tLauncher('assistente_modelos.alto_desempenho', { bigCores: d.bigCores }) : '' }));
  if (d.topFreqKhz) parts.push(tLauncher('assistente_modelos.ate_ghz', { v: (d.topFreqKhz / 1e6).toFixed(1).replace('.', ',') }));
  const ext = [d.dotprod ? tLauncher('assistente_modelos.produto_escalar') : null, d.i8mm ? 'i8mm' : null].filter(Boolean);
  if (ext.length) parts.push(tLauncher('assistente_modelos.instrucoes', { ext: ext.join(' e ') }));
  return parts.join(', ') || tLauncher('assistente_modelos.sem_leitura');
}

/** Ficha do telefone: memória, processador, armazenamento livre e temperatura. */
export function DeviceSummary({ specs }: { specs: DeviceSpecs | null }) {
  const { theme } = useTheme();
  const line = (label: string, value: string, warn = false) => (
    <View key={label} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <T size={14} muted style={{ width: 112 }}>{label}</T>
      <T size={14} style={{ flex: 1, color: warn ? theme.accent : theme.ink }}>{value}</T>
    </View>
  );
  if (!specs) return <Card><Dot size={22}>{tLauncher('assistente_modelos.este_telefone')}</Dot><T size={13} muted style={{ marginTop: 8 }}>{tLauncher('assistente_modelos.ler_ficha_telefone')}</T></Card>;
  const ram = specs.totalRam != null
    ? `${formatBytes(specs.totalRam)}${specs.availRam != null ? tLauncher('assistente_modelos.livres_agora', { v: formatBytes(specs.availRam) }) : ''}${specs.lowRamDevice ? tLauncher('assistente_modelos.aparelho_pouca_memoria') : ''}`
    : tLauncher('assistente_modelos.sem_leitura');
  const temp = specs.thermalStatus >= 0 ? thermalLabel(specs.thermalStatus) : tLauncher('assistente_modelos.sem_leitura_neste_android');
  const battery = specs.battery >= 0 ? tLauncher('assistente_modelos.bateria', { battery: specs.battery, v: specs.charging ? tLauncher('assistente_modelos.carregar') : '', v2: specs.powerSave ? tLauncher('assistente_modelos.poupanca_energia_ligada') : '' }) : null;
  return (
    <Card>
      <Dot size={22}>{tLauncher('assistente_modelos.este_telefone')}</Dot>
      {!specs.native && <T size={13} muted style={{ marginTop: 8 }}>{tLauncher('assistente_modelos.esta_versao_app_nao')}</T>}
      <View style={{ marginTop: 12 }}>
        {line(tLauncher('assistente_modelos.memoria'), ram, specs.lowMemory)}
        {line(tLauncher('assistente_modelos.processador'), [specs.soc, cpuLine(specs)].filter(Boolean).join('. '))}
        {line(tLauncher('assistente_modelos.espaco_livre'), formatBytes(specs.freeStorage))}
        {line(tLauncher('assistente_modelos.temperatura'), battery ? `${temp}. ${battery}` : temp, specs.thermalStatus >= 3)}
      </View>
    </Card>
  );
}

function Badge({ verdict }: { verdict: Assessment['verdict'] }) {
  return <UiBadge label={BADGE[verdict]} tone={verdict === 'recomendado' ? 'accent' : 'neutral'} />;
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
    const intro = tLauncher('assistente_modelos.ocupa_descarregue_wi_fi', { mLabel: m.label, v: formatBytes(m.bytes) });
    if (m.terms) {
      alerta(tLauncher('assistente_modelos.licenca', { licence: m.licence }), `${m.terms}\n\n${intro}`, [
        { text: tLauncher('assistente_modelos.cancelar'), style: 'cancel' },
        { text: tLauncher('assistente_modelos.ver_termos'), onPress: () => { if (!openInside(m.licenceUrl, { get title() { return tLauncher('assistente_modelos.termos_modelo'); } })) alerta(tLauncher('assistente_modelos.nao_consegui_abrir_pagina'), tLauncher('assistente_modelos.tente_novo_dentro_momentos')); } },
        { text: tLauncher('assistente_modelos.aceitar_descarregar'), onPress: go },
      ]);
    } else if (m.bytes > 1e9) {
      alerta(tLauncher('assistente_modelos.descarregar_modelo'), intro, [{ text: tLauncher('assistente_modelos.cancelar'), style: 'cancel' }, { text: tLauncher('assistente_modelos.descarregar'), onPress: go }]);
    } else go();
  };
  const remove = () => alerta(tLauncher('assistente_modelos.apagar_modelo'), tLauncher('assistente_modelos.liberta_pode_voltar_descarregar', { v: formatBytes(m.bytes) }), [
    { text: tLauncher('assistente_modelos.cancelar'), style: 'cancel' }, { text: tLauncher('assistente_modelos.apagar'), style: 'destructive', onPress: () => { removeModel(m.id); } },
  ]);

  const meta = `${formatBytes(m.bytes)}, ${m.strengths.join(', ')}`;
  return (
    <View style={{ paddingVertical: 16, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: blocked && !installed ? 0.55 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />}
        <T weight="700" style={{ flex: 1 }} numberOfLines={1}>{m.label}</T>
        <Badge verdict={a.verdict} />
      </View>
      <T size={14} muted>{m.detail}</T>
      {fast && <T size={13} weight="600">{tLauncher('assistente_modelos.mais_rapido_agente_neste')}</T>}
      <T size={13} muted>{meta}</T>
      <T size={13} muted>{tLauncher('assistente_modelos.portugues', { pt: m.pt })}</T>
      <T size={13} muted>{tLauncher('assistente_modelos.licenca_2', { licence: m.licence, v: m.terms ? tLauncher('assistente_modelos.exige_aceitar_termos_autor') : '' })}</T>
      {!!a.reason && <T size={13} style={{ color: a.verdict === 'pesado' ? theme.ink : theme.accent }}>{a.reason}</T>}
      {!a.reason && !!a.note && <T size={13} muted>{a.note}</T>}
      {dl ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(dl.progress * 100) }}>
            <View style={{ width: `${Math.round(dl.progress * 100)}%`, height: 6, backgroundColor: theme.accent }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={13} style={{ flex: 1 }}>{tLauncher('assistente_modelos.de', { Math: Math.round(dl.progress * 100), v: formatBytes(dl.written), v2: formatBytes(m.bytes) })}</T>
            <Button kind="ghost" label={tLauncher('assistente_modelos.cancelar')} onPress={cancelDownload} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {installed && active && <T size={13} weight="600" style={{ alignSelf: 'center', marginRight: 4 }}>{tLauncher('assistente_modelos.uso')}</T>}
          {installed && !active && a.verdict !== 'pesado' && <Button kind="accent" label={tLauncher('assistente_modelos.usar')} onPress={() => { selectModel(m.id); }} />}
          {installed && <Button kind="ghost" label={tLauncher('assistente_modelos.apagar')} onPress={remove} />}
          {!installed && !blocked && <Button kind={a.verdict === 'recomendado' ? 'accent' : 'solid'} label={tLauncher('assistente_modelos.descarregar')} disabled={busy} onPress={startDownload} />}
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

  if (Platform.OS !== 'android') return <EmptyState title={tLauncher('assistente_modelos.so_app_android')} hint={tLauncher('assistente_modelos.modelos_correm_telefone_app')} />;
  const active = st.active ? MODELS.find((m) => m.id === st.active) : null;
  return (
    <>
      <DeviceSummary specs={specs} />
      <T size={14} muted>{active
        ? tLauncher('assistente_modelos.uso_nada_sai_aparelho', { activeLabel: active.label, v: st.loaded === active.id ? tLauncher('assistente_modelos.carregado_memoria') : '' })
        : tLauncher('assistente_modelos.nenhum_modelo_uso_escolha')}</T>
      {!!st.error && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <T size={13} style={{ flex: 1, color: theme.accent }}>{st.error}</T>
          <Button kind="ghost" label={tLauncher('assistente_modelos.fechar')} onPress={clearModelError} />
        </View>
      )}
      {active && slowForAgent(active.id) && fast && fast !== active.id && (
        <T size={13} muted>{tLauncher('assistente_modelos.responde_melhor_mas_cada', { activeLabel: active.label, label: MODELS.find((x) => x.id === fast)?.label })}</T>
      )}
      <SectionTitle>{tLauncher('assistente_modelos.modelos')}</SectionTitle>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        {rows.map(({ m, a }) => <ModelLine key={m.id} m={m} a={a} st={st} fast={fast === m.id && a.verdict !== 'pesado'} />)}
      </View>
      <T size={12} muted>{tLauncher('assistente_modelos.regra_usada_memoria_total')}</T>
    </>
  );
}

/** Ecrã Modelos do FDAIE (rota assistant/models). */
export function ModelsScreen() {
  const { specs, refresh } = useDeviceSpecs();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }, [refresh]);
  return (
    <Screen title={tLauncher('assistente_modelos.modelos')} subtitle={tLauncher('assistente_modelos.modelos_linguagem_telefone')} onRefresh={onRefresh} refreshing={refreshing}>
      <View style={{ gap: 12 }}>
        <ModelManager specs={specs} refresh={refresh} />
      </View>
    </Screen>
  );
}

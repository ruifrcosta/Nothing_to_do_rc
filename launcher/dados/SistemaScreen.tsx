import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Chip, Chips, Dot, ErrorState, Loading, Row, Screen, SectionTitle, Sheet, T } from '@nothing/ui/componentes';
import {
  CRASHES_FOR_SAFE_MODE, SAFE_MODE_AUTO_OFF_DAYS, SYSTEM_MODULES, listRemediations, onSafeModeChange, runSelfCheck, safeModes, setSafeMode,
  undoRemediation, type HealthReport, type ModuleHealth, type Remediation, type SafeState,
} from '@nothing/services/dados/saude-app';
import { fmtDate } from '@nothing/services/dados/format';
import { moduleName, screenName } from './ui';
import { tLauncher } from '../i18n';

/*
 * Estado do sistema: índice de estabilidade de cada app, ecrãs lentos, falhas por versão, erros mais
 * frequentes, memória livre, modo seguro e o registo das correcções automáticas, cada uma com Desfazer.
 */

const ACTION_LABEL: Record<Remediation['action'], string> = { modo_seguro: 'Modo seguro ligado', limpar_cache: 'Cache limpa', desligar_modo_seguro: 'Modo seguro desligado' };
const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

function ModuleSheet({ h, safe, onClose, onChange }: { h: ModuleHealth | null; safe: Record<string, SafeState>; onClose: () => void; onChange: () => void }) {
  if (!h) return null;
  const s = safe[h.module];
  const app = !SYSTEM_MODULES.has(h.module);
  return (
    <Sheet visible onClose={onClose}>
      <Dot size={22}>{moduleName(h.module)}</Dot>
      <T size={14} style={{ marginTop: 8 }}>{tLauncher('dados_sistema.estabilidade_100', { score: h.score, hLabel: h.label })}</T>
      <T size={13} muted>{[
        tLauncher('dados_sistema.falhas_nas_ultimas_24', { crashes24h: h.crashes24h, crashes7d: h.crashes7d }),
        tLauncher('dados_sistema.erros_tratados_app_sem', { errors7d: h.errors7d, anr7d: h.anr7d }),
        tLauncher('dados_sistema.ecras_lentos_bloqueios', { slow7d: h.slow7d, v: h.slowestMs ? tLauncher('dados_sistema.pior_ms', { slowestMs: h.slowestMs }) : '', stalls7d: h.stalls7d }),
        tLauncher('dados_sistema.aberturas_7_dias', { opens7d: h.opens7d }),
      ].join('\n')}</T>
      {app && (
        <View style={{ marginTop: 12, gap: 8 }}>
          <T size={13} muted>{s?.on ? tLauncher('dados_sistema.modo_seguro_ligado_desde', { v: fmtDate(s.at), v2: hhmm(s.at), reason: s.reason }) : tLauncher('dados_sistema.modo_seguro_app_desliga')}</T>
          <Button kind={s?.on ? 'ghost' : 'solid'} label={s?.on ? tLauncher('dados_sistema.desligar_modo_seguro') : tLauncher('dados_sistema.ligar_modo_seguro')} onPress={async () => { await setSafeMode(h.module, !s?.on, { reason: tLauncher('dados_sistema.ligado_mao') }); onChange(); onClose(); }} />
        </View>
      )}
    </Sheet>
  );
}

export function SistemaScreen() {
  const [r, setR] = useState<HealthReport | null>(null);
  const [rem, setRem] = useState<Remediation[]>([]);
  const [safe, setSafe] = useState<Record<string, SafeState>>(safeModes());
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ModuleHealth | null>(null);
  const [days, setDays] = useState<'apps' | 'ecras' | 'versoes'>('apps');

  const refresh = useCallback(async () => {
    setBusy(true);
    try { setR(await runSelfCheck()); setRem(await listRemediations()); setSafe(safeModes()); setErr(false); } catch { setErr(true); }
    setBusy(false);
  }, []);
  useEffect(() => { refresh().catch(() => {}); return onSafeModeChange(() => setSafe(safeModes())); }, [refresh]);

  if (err && !r) return <Screen title={tLauncher('dados_sistema.estado_sistema')}><ErrorState message={tLauncher('sistemascreen.nao_consegui_analisar_app')} onRetry={refresh} /></Screen>;
  if (!r) return <Screen title={tLauncher('dados_sistema.estado_sistema')}><Loading label={tLauncher('dados_sistema.analisar_app')} /></Screen>;

  const safeList = Object.entries(safe);
  return (
    <Screen title={tLauncher('dados_sistema.estado_sistema')} onRefresh={refresh} refreshing={busy}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Dot size={44}>{String(r.overall)}</Dot>
          <T size={14} muted>{tLauncher('dados_sistema.100')}</T>
        </View>
        <T size={13} muted>{[
          tLauncher('dados_sistema.eventos_ultimos_30_dias', { events: r.events }),
          r.startupMs != null ? tLauncher('dados_sistema.arranque_tipico_ms', { startupMs: r.startupMs }) : null,
          r.memory.availMb != null ? tLauncher('dados_sistema.memoria_livre_agora_mb', { availMb: r.memory.availMb, v: r.memory.low ? tLauncher('dados_sistema.pouca') : '' }) : null,
        ].filter(Boolean).join(' ')}</T>
      </Card>

      <SectionTitle>{tLauncher('dados_sistema.modo_seguro')}</SectionTitle>
      {safeList.length
        ? safeList.map(([m, s]) => (
          <Row key={m} title={moduleName(m)} subtitle={`${s.auto ? tLauncher('dados_sistema.ligado_pela_auto_analise') : tLauncher('dados_sistema.ligado_mao')}: ${s.reason}`} onPress={() => setOpen(r.modules.find((x) => x.module === m) ?? { module: m, score: 100, label: 'estável', crashes24h: 0, crashes7d: 0, errors7d: 0, anr7d: 0, slow7d: 0, stalls7d: 0, opens7d: 0, slowestMs: null })} />
        ))
        : <T size={14} muted>{tLauncher('dados_sistema.nenhuma_app_modo_seguro', { CRASHES_FOR_SAFE_MODE, SAFE_MODE_AUTO_OFF_DAYS })}</T>}

      <Chips>
        <Chip label={tLauncher('dados_sistema.apps')} active={days === 'apps'} onPress={() => setDays('apps')} />
        <Chip label={tLauncher('dados_sistema.ecras')} active={days === 'ecras'} onPress={() => setDays('ecras')} />
        <Chip label={tLauncher('dados_sistema.versoes')} active={days === 'versoes'} onPress={() => setDays('versoes')} />
      </Chips>

      {days === 'apps' && (r.modules.length
        ? r.modules.map((h) => <Row key={h.module} title={`${moduleName(h.module)}: ${h.score}`} subtitle={tLauncher('dados_sistema.falhas_ecras_lentos_7', { hLabel: h.label, crashes7d: h.crashes7d, slow7d: h.slow7d })} onPress={() => setOpen(h)} />)
        : <T size={14} muted>{tLauncher('dados_sistema.sem_falhas_nem_lentidao')}</T>)}
      {days === 'ecras' && (r.screens.length
        ? r.screens.slice(0, 12).map((sc) => <Row key={sc.screen} title={screenName(sc.screen)} subtitle={[sc.crashes ? `${sc.crashes} falhas` : null, sc.slow ? tLauncher('dados_sistema.aberturas_lentas_mediana_ms', { slow: sc.slow, medianMs: sc.medianMs, p90Ms: sc.p90Ms }) : null].filter(Boolean).join(', ')} />)
        : <T size={14} muted>{tLauncher('dados_sistema.nenhum_ecra_lento_ou')}</T>)}
      {days === 'versoes' && (r.versions.length
        ? r.versions.map((v) => <Row key={v.version} title={tLauncher('dados_sistema.versao', { version: v.version })} subtitle={tLauncher('dados_sistema.falhas_erros_ecras_lentos', { crashes: v.crashes, errors: v.errors, slow: v.slow, v: v.startupMs != null ? tLauncher('dados_sistema.arranque_ms', { startupMs: v.startupMs }) : '' })} />)
        : <T size={14} muted>{tLauncher('dados_sistema.sem_dados_versao_ainda')}</T>)}

      <SectionTitle>{tLauncher('dados_sistema.erros_mais_frequentes')}</SectionTitle>
      {r.errors.length
        ? r.errors.map((e) => <T key={`${e.module}|${e.sig}`} size={13} selectable>{tLauncher('dados_sistema.vezes', { v: moduleName(e.module), eCount: e.count, sig: e.sig })}</T>)
        : <T size={14} muted>{tLauncher('dados_sistema.nenhum_erro_nos_ultimos')}</T>}

      <SectionTitle>{tLauncher('dados_sistema.correccoes_automaticas')}</SectionTitle>
      {rem.length
        ? rem.map((x) => (
          <Row key={x.id} title={`${ACTION_LABEL[x.action]}: ${moduleName(x.module)}`}
            subtitle={`${fmtDate(x.at)}, ${hhmm(x.at)}. ${x.reason}.${x.undone_at ? tLauncher('dados_sistema.desfeito') : ''}`}
            right={x.undone_at || (x.action === 'limpar_cache' && !x.undo) ? undefined : <Button kind="ghost" label={tLauncher('dados_sistema.desfazer')} onPress={async () => { await undoRemediation(x.id); await refresh(); }} />} />
        ))
        : <T size={14} muted>{tLauncher('dados_sistema.nenhuma_correccao_feita_app')}</T>}

      <ModuleSheet h={open} safe={safe} onClose={() => setOpen(null)} onChange={() => setSafe(safeModes())} />
    </Screen>
  );
}

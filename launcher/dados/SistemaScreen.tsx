import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Chip, Chips, Dot, ErrorState, Loading, Row, Screen, SectionTitle, Sheet, T } from '@nothing/ui/componentes';
import {
  CRASHES_FOR_SAFE_MODE, SAFE_MODE_AUTO_OFF_DAYS, SYSTEM_MODULES, listRemediations, onSafeModeChange, runSelfCheck, safeModes, setSafeMode,
  undoRemediation, type HealthReport, type ModuleHealth, type Remediation, type SafeState,
} from '@nothing/services/dados/saude-app';
import { fmtDate } from '@nothing/services/dados/format';
import { moduleName, screenName } from './ui';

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
      <T size={14} style={{ marginTop: 8 }}>{`Estabilidade ${h.score} em 100 (${h.label}).`}</T>
      <T size={13} muted>{[
        `Falhas: ${h.crashes24h} nas últimas 24 horas, ${h.crashes7d} em 7 dias.`,
        `Erros tratados: ${h.errors7d}. App sem resposta (ANR): ${h.anr7d}.`,
        `Ecrãs lentos: ${h.slow7d}${h.slowestMs ? `, o pior com ${h.slowestMs} ms` : ''}. Bloqueios: ${h.stalls7d}.`,
        `Aberturas em 7 dias: ${h.opens7d}.`,
      ].join('\n')}</T>
      {app && (
        <View style={{ marginTop: 12, gap: 8 }}>
          <T size={13} muted>{s?.on ? `Modo seguro ligado desde ${fmtDate(s.at)}, às ${hhmm(s.at)}: ${s.reason}.` : 'No modo seguro a app desliga o que é pesado ou arriscado, até a pessoa ou a auto-análise o desligarem.'}</T>
          <Button kind={s?.on ? 'ghost' : 'solid'} label={s?.on ? 'Desligar o modo seguro' : 'Ligar o modo seguro'} onPress={async () => { await setSafeMode(h.module, !s?.on, { reason: 'Ligado à mão' }); onChange(); onClose(); }} />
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

  if (err && !r) return <Screen title="Estado do sistema"><ErrorState message="Não consegui analisar a app." onRetry={refresh} /></Screen>;
  if (!r) return <Screen title="Estado do sistema"><Loading label="A analisar a app" /></Screen>;

  const safeList = Object.entries(safe);
  return (
    <Screen title="Estado do sistema" onRefresh={refresh} refreshing={busy}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Dot size={44}>{String(r.overall)}</Dot>
          <T size={14} muted>em 100</T>
        </View>
        <T size={13} muted>{[
          `${r.events} eventos dos últimos 30 dias, analisados neste telefone.`,
          r.startupMs != null ? `Arranque típico: ${r.startupMs} ms.` : null,
          r.memory.availMb != null ? `Memória livre agora: ${r.memory.availMb} MB${r.memory.low ? ', pouca' : ''}.` : null,
        ].filter(Boolean).join(' ')}</T>
      </Card>

      <SectionTitle>Modo seguro</SectionTitle>
      {safeList.length
        ? safeList.map(([m, s]) => (
          <Row key={m} title={moduleName(m)} subtitle={`${s.auto ? 'Ligado pela auto-análise' : 'Ligado à mão'}: ${s.reason}`} onPress={() => setOpen(r.modules.find((x) => x.module === m) ?? { module: m, score: 100, label: 'estável', crashes24h: 0, crashes7d: 0, errors7d: 0, anr7d: 0, slow7d: 0, stalls7d: 0, opens7d: 0, slowestMs: null })} />
        ))
        : <T size={14} muted>{`Nenhuma app em modo seguro. Liga-se sozinho numa app com ${CRASHES_FOR_SAFE_MODE} falhas em 24 horas e desliga-se ao fim de ${SAFE_MODE_AUTO_OFF_DAYS} dias sem falhas.`}</T>}

      <Chips>
        <Chip label="Apps" active={days === 'apps'} onPress={() => setDays('apps')} />
        <Chip label="Ecrãs" active={days === 'ecras'} onPress={() => setDays('ecras')} />
        <Chip label="Versões" active={days === 'versoes'} onPress={() => setDays('versoes')} />
      </Chips>

      {days === 'apps' && (r.modules.length
        ? r.modules.map((h) => <Row key={h.module} title={`${moduleName(h.module)}: ${h.score}`} subtitle={`${h.label}, ${h.crashes7d} falhas e ${h.slow7d} ecrãs lentos em 7 dias`} onPress={() => setOpen(h)} />)
        : <T size={14} muted>Sem falhas nem lentidão registadas nos últimos 7 dias.</T>)}
      {days === 'ecras' && (r.screens.length
        ? r.screens.slice(0, 12).map((sc) => <Row key={sc.screen} title={screenName(sc.screen)} subtitle={[sc.crashes ? `${sc.crashes} falhas` : null, sc.slow ? `${sc.slow} aberturas lentas, mediana ${sc.medianMs} ms, 90% abaixo de ${sc.p90Ms} ms` : null].filter(Boolean).join(', ')} />)
        : <T size={14} muted>Nenhum ecrã lento ou com falhas nos últimos 7 dias.</T>)}
      {days === 'versoes' && (r.versions.length
        ? r.versions.map((v) => <Row key={v.version} title={`Versão ${v.version}`} subtitle={`${v.crashes} falhas, ${v.errors} erros, ${v.slow} ecrãs lentos${v.startupMs != null ? `, arranque ${v.startupMs} ms` : ''}`} />)
        : <T size={14} muted>Sem dados por versão ainda.</T>)}

      <SectionTitle>Erros mais frequentes</SectionTitle>
      {r.errors.length
        ? r.errors.map((e) => <T key={`${e.module}|${e.sig}`} size={13} selectable>{`${moduleName(e.module)}, ${e.count} vezes: ${e.sig}`}</T>)
        : <T size={14} muted>Nenhum erro nos últimos 7 dias.</T>}

      <SectionTitle>Correcções automáticas</SectionTitle>
      {rem.length
        ? rem.map((x) => (
          <Row key={x.id} title={`${ACTION_LABEL[x.action]}: ${moduleName(x.module)}`}
            subtitle={`${fmtDate(x.at)}, ${hhmm(x.at)}. ${x.reason}.${x.undone_at ? ' Desfeito.' : ''}`}
            right={x.undone_at || (x.action === 'limpar_cache' && !x.undo) ? undefined : <Button kind="ghost" label="Desfazer" onPress={async () => { await undoRemediation(x.id); await refresh(); }} />} />
        ))
        : <T size={14} muted>Nenhuma correcção feita. A app nunca altera o próprio código: só liga o modo seguro e limpa caches, sempre com Desfazer.</T>}

      <ModuleSheet h={open} safe={safe} onClose={() => setOpen(null)} onChange={() => setSafe(safeModes())} />
    </Screen>
  );
}

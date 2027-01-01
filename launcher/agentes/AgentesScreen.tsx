import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Chip, Chips, Screen, SectionTitle, T, Switch as UiSwitch } from '@nothing/ui/componentes';
import { listTools, onToolsChange } from '@nothing/services/agente/tools';
import { useCanAct } from '@nothing/services/agente/settings';
import { clearToolFeedback } from '@nothing/services/agente/feedback';
import {
  clearTraces, cleanSchedule, configOf, getConfigs, getRuns, getTraces, minuteLabel, onProactiveChange, scheduleText, setConfig,
  type ProactiveConfig, type ProactiveRun,
} from '@nothing/services/agente/proactivos';
import type { RunTrace } from '@nothing/services/agente/runtime';
import { PROACTIVE, type ProactiveDef } from './definicoes';
import { runProactive } from './scheduler';
import { tLauncher } from '../i18n';
import { formatDate } from '@nothing/core/i18n';

/** Interruptor simples, com o papel de interruptor para leitores de ecrã (o do sistema de desenho). */
export function Switch({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return <UiSwitch value={value} onValueChange={onChange} label={label} />;
}

const when = (t: number) => formatDate(new Date(t), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const STATUS: Record<string, string> = { ok: 'feito', fail: 'falhou', wait: 'à espera', stop: 'parado', skip: 'não permitido', suggest: 'sugestão', undone: 'desfeito', run: 'a fazer' };

function useData() {
  const [cfgs, setCfgs] = useState<Record<string, ProactiveConfig>>({});
  const [runs, setRuns] = useState<Record<string, ProactiveRun[]>>({});
  const [traces, setTraces] = useState<RunTrace[]>([]);
  const [tools, setTools] = useState(listTools());
  useEffect(() => {
    let alive = true;
    const f = () => {
      Promise.all([getConfigs(), getRuns(), getTraces<RunTrace>()]).then(([c, r, t]) => { if (alive) { setCfgs(c); setRuns(r); setTraces(t); } }).catch(() => {});
    };
    f();
    const a = onProactiveChange(f);
    const b = onToolsChange(() => setTools(listTools()));
    return () => { alive = false; a(); b(); };
  }, []);
  return { cfgs, runs, traces, tools };
}

function AgentRow({ def, cfg, runs }: { def: ProactiveDef; cfg: ProactiveConfig; runs: ProactiveRun[] }) {
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  const s = cfg.schedule;
  const put = (p: Partial<ProactiveConfig>) => { setConfig(def.id, { ...cfg, ...p }).catch(() => {}); };
  const shift = (d: number) => {
    if (s.kind === 'diario') put({ schedule: cleanSchedule({ ...s, minute: (s.minute + d + 1440) % 1440 }) });
  };
  return (
    <View style={{ paddingVertical: 16, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="600">{def.title}</T>
          <T size={13} muted>{def.description}</T>
        </View>
        <Switch value={cfg.on} onChange={(v) => put({ on: v })} label={def.title} />
      </View>
      <T size={13}>{scheduleText(s)}</T>
      {s.kind === 'diario' ? (
        <Chips>
          <Chip label={tLauncher('agentes.mais_cedo_30_min')} onPress={() => shift(-30)} />
          <Chip label={tLauncher('agentes.mais_tarde_30_min')} onPress={() => shift(30)} />
          {[7 * 60, 8 * 60, 12 * 60, 18 * 60, 21 * 60].map((m) => <Chip key={m} label={minuteLabel(m)} active={s.minute === m} onPress={() => put({ schedule: { ...s, minute: m } })} />)}
        </Chips>
      ) : (
        <Chips>
          {[60, 90, 120, 180].map((m) => <Chip key={m} label={tLauncher('agentes.cada_min', { m })} active={s.every === m} onPress={() => put({ schedule: { ...s, every: m } })} />)}
          <Chip label={tLauncher('agentes.comeca', { v: minuteLabel(s.from) })} onPress={() => put({ schedule: cleanSchedule({ ...s, from: s.from + 60 >= s.to ? 6 * 60 : s.from + 60 }) })} />
          <Chip label={tLauncher('agentes.acaba', { v: minuteLabel(s.to) })} onPress={() => put({ schedule: cleanSchedule({ ...s, to: s.to + 60 > 23 * 60 ? s.from + 60 : s.to + 60 }) })} />
        </Chips>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button kind="ghost" label={busy ? tLauncher('agentes.correr') : tLauncher('agentes.correr_agora')} disabled={busy} onPress={() => { setBusy(true); runProactive(def).finally(() => setBusy(false)); }} />
      </View>
      {runs.slice(-3).reverse().map((r) => (
        <T key={r.at} size={12} muted numberOfLines={3}>{`${when(r.at)}: ${r.ok ? '' : 'falhou, '}${r.text}`}</T>
      ))}
    </View>
  );
}

/** Ecrã Agentes: o interruptor "Agente pode agir", os agentes automáticos e o registo das execuções. */
export function AgentesScreen() {
  const { theme } = useTheme();
  const [canAct, setCanAct] = useCanAct();
  const { cfgs, runs, traces, tools } = useData();
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const count = (r: string) => tools.filter((t) => t.risk === r).length;
  return (
    <Screen title={tLauncher('agentes.agentes')}>
      <SectionTitle>{tLauncher('agentes.agente_fdaie')}</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="600">{tLauncher('agentes.agente_pode_agir')}</T>
          <T size={13} muted>{canAct
            ? tLauncher('agentes.ligado_agente_corre_accoes')
            : tLauncher('agentes.desligado_agente_so_le')}</T>
        </View>
        <Switch value={canAct} onChange={setCanAct} label={tLauncher('agentes.agente_pode_agir')} />
      </View>
      <T size={13} muted>{tLauncher('agentes.ferramentas_registadas_pelas_apps', { toolsLength: tools.length, v: count('read'), v2: count('write'), v3: count('external') })}</T>

      <SectionTitle>{tLauncher('agentes.agentes_automaticos')}</SectionTitle>
      <T size={13} muted>{tLauncher('agentes.correm_sozinhos_nothing_aberto')}</T>
      {PROACTIVE.map((def) => <AgentRow key={def.id} def={def} cfg={configOf(cfgs, def.id, def.schedule)} runs={runs[def.id] ?? []} />)}

      <SectionTitle action={traces.length ? <Chip label={tLauncher('agentes.apagar_registo')} onPress={() => { clearTraces().catch(() => {}); }} /> : undefined}>{tLauncher('agentes.registo_agente')}</SectionTitle>
      {!traces.length && <T size={13} muted>{tLauncher('agentes.ainda_nao_ha_execucoes')}</T>}
      {traces.slice().reverse().map((t) => (
        <Pressable key={t.id} onPress={() => setOpen(open === t.id ? null : t.id)} accessibilityRole="button" accessibilityLabel={tLauncher('agentes.execucao', { goal: t.goal })}
          style={{ paddingVertical: 12, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <T weight="600" numberOfLines={2}>{t.goal}</T>
          <T size={12} muted>{`${when(t.startedAt)}, ${t.mode === 'modelo' ? tLauncher('agentes.modelo') : tLauncher('agentes.regras')}, ${t.steps.length} ${t.steps.length === 1 ? 'passo' : 'passos'}${t.tainted ? tLauncher('agentes.leu_conteudo_fora') : ''}`}</T>
          {open === t.id && (
            <View style={{ gap: 4, paddingTop: 4 }}>
              {t.steps.map((s) => (
                <T key={s.n} size={13}>{`${s.n}. ${s.label}: ${STATUS[s.status] ?? s.status}${s.result ? `. ${s.result}` : ''}${s.thought ? tLauncher('agentes.porque', { thought: s.thought }) : ''}`}</T>
              ))}
              {!!t.final && <T size={13} muted>{tLauncher('agentes.resposta', { final: t.final })}</T>}
            </View>
          )}
        </Pressable>
      ))}

      <SectionTitle>{tLauncher('agentes.aprendizagem')}</SectionTitle>
      <T size={13} muted>{tLauncher('agentes.agente_mais_peso_ferramentas')}</T>
      <Button kind="ghost" label={tLauncher('agentes.esquecer_agente_aprendeu')} onPress={async () => { await clearToolFeedback(); setMsg(tLauncher('agentes.apagado')); }} />
      {msg && <T size={13} muted>{msg}</T>}
    </Screen>
  );
}

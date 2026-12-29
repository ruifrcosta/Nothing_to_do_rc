import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Chip, Chips, Screen, SectionTitle, T } from '@nothing/ui/kit';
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

/** Interruptor simples, com o papel de interruptor para leitores de ecrã. */
export function Switch({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} hitSlop={8}
      style={{ width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: 'center', backgroundColor: value ? theme.accent : theme.line }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: value ? theme.accentInk : theme.card, alignSelf: value ? 'flex-end' : 'flex-start' }} />
    </Pressable>
  );
}

const when = (t: number) => new Date(t).toLocaleString('pt-PT', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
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
    <View style={{ paddingVertical: 14, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="600">{def.title}</T>
          <T size={13} muted>{def.description}</T>
        </View>
        <Switch value={cfg.on} onChange={(v) => put({ on: v })} label={`${def.title}: ${cfg.on ? 'ligado' : 'desligado'}`} />
      </View>
      <T size={13}>{scheduleText(s)}</T>
      {s.kind === 'diario' ? (
        <Chips>
          <Chip label="Mais cedo 30 min" onPress={() => shift(-30)} />
          <Chip label="Mais tarde 30 min" onPress={() => shift(30)} />
          {[7 * 60, 8 * 60, 12 * 60, 18 * 60, 21 * 60].map((m) => <Chip key={m} label={minuteLabel(m)} active={s.minute === m} onPress={() => put({ schedule: { ...s, minute: m } })} />)}
        </Chips>
      ) : (
        <Chips>
          {[60, 90, 120, 180].map((m) => <Chip key={m} label={`A cada ${m} min`} active={s.every === m} onPress={() => put({ schedule: { ...s, every: m } })} />)}
          <Chip label={`Começa às ${minuteLabel(s.from)}`} onPress={() => put({ schedule: cleanSchedule({ ...s, from: s.from + 60 >= s.to ? 6 * 60 : s.from + 60 }) })} />
          <Chip label={`Acaba às ${minuteLabel(s.to)}`} onPress={() => put({ schedule: cleanSchedule({ ...s, to: s.to + 60 > 23 * 60 ? s.from + 60 : s.to + 60 }) })} />
        </Chips>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button kind="ghost" label={busy ? 'A correr' : 'Correr agora'} disabled={busy} onPress={() => { setBusy(true); runProactive(def).finally(() => setBusy(false)); }} />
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
    <Screen title="Agentes">
      <SectionTitle>Agente do FDAIE</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="600">Agente pode agir</T>
          <T size={13} muted>{canAct
            ? 'Ligado: o agente corre acções que mudam dados no telefone, com Desfazer. Tudo o que chega a outra pessoa, a outra app ou a um site pede sempre a sua confirmação.'
            : 'Desligado: o agente só lê. As acções ficam como sugestão para tocar.'}</T>
        </View>
        <Switch value={canAct} onChange={setCanAct} label={`Agente pode agir: ${canAct ? 'ligado' : 'desligado'}`} />
      </View>
      <T size={13} muted>{`${tools.length} ferramentas registadas pelas apps: ${count('read')} de leitura, ${count('write')} que mudam dados e ${count('external')} externas.`}</T>

      <SectionTitle>Agentes automáticos</SectionTitle>
      <T size={13} muted>Correm sozinhos com o NOTHING aberto e deixam um cartão no FDAIE. Só lêem e mudam dados seus; o que for externo fica como sugestão. Estão desligados até os ligar.</T>
      {PROACTIVE.map((def) => <AgentRow key={def.id} def={def} cfg={configOf(cfgs, def.id, def.schedule)} runs={runs[def.id] ?? []} />)}

      <SectionTitle action={traces.length ? <Chip label="Apagar registo" onPress={() => { clearTraces().catch(() => {}); }} /> : undefined}>Registo do agente</SectionTitle>
      {!traces.length && <T size={13} muted>Ainda não há execuções. Peça ao FDAIE um objectivo em vários passos, por exemplo "volume 30 e depois diz a bateria".</T>}
      {traces.slice().reverse().map((t) => (
        <Pressable key={t.id} onPress={() => setOpen(open === t.id ? null : t.id)} accessibilityRole="button" accessibilityLabel={`Execução: ${t.goal}`}
          style={{ paddingVertical: 12, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <T weight="600" numberOfLines={2}>{t.goal}</T>
          <T size={12} muted>{`${when(t.startedAt)}, ${t.mode === 'modelo' ? 'com o modelo' : 'por regras'}, ${t.steps.length} ${t.steps.length === 1 ? 'passo' : 'passos'}${t.tainted ? ', leu conteúdo de fora' : ''}`}</T>
          {open === t.id && (
            <View style={{ gap: 4, paddingTop: 4 }}>
              {t.steps.map((s) => (
                <T key={s.n} size={13}>{`${s.n}. ${s.label}: ${STATUS[s.status] ?? s.status}${s.result ? `. ${s.result}` : ''}${s.thought ? ` (porquê: ${s.thought})` : ''}`}</T>
              ))}
              {!!t.final && <T size={13} muted>{`Resposta: ${t.final}`}</T>}
            </View>
          )}
        </Pressable>
      ))}

      <SectionTitle>Aprendizagem</SectionTitle>
      <T size={13} muted>O agente dá mais peso às ferramentas que aceita e menos às que recusa ou desfaz. Fica só no telefone.</T>
      <Button kind="ghost" label="Esquecer o que o agente aprendeu" onPress={async () => { await clearToolFeedback(); setMsg('Apagado.'); }} />
      {msg && <T size={13} muted>{msg}</T>}
    </Screen>
  );
}

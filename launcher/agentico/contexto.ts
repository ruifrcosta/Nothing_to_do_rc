import type { ToolRisk } from '@nothing/services/agente/tools';
import { tLauncher } from '../i18n';

/*
 * Acções seguintes do ecrã inicial: de 3 a 5 sugestões que mudam com a hora, o lugar (quando se sabe), o jejum
 * em curso, a música a tocar, as mensagens por ler, o próximo evento, a bateria, as leituras dos dados e os
 * hábitos aprendidos. Tudo aqui é lógica pura (sem React nem módulos nativos), testada em
 * __tests__/launcher-agentico.test.ts. Cada sugestão usa uma ferramenta do registo do agente (corre com as
 * regras de segurança) ou abre um ecrã (data.open). Toques e dispensas ensinam a ordem.
 */

export type Lugar = 'casa' | 'trabalho' | 'fora';
export type OpenTarget = { module: string; screen?: string; params?: Record<string, unknown> };

/** Sinais do momento, lidos pelo launcher; cada um pode faltar. */
export type HomeSignals = {
  now: number;
  battery: number | null;
  charging: boolean;
  fast: { active: boolean; hours: number; goalHours: number | null } | null;
  music: { playing: boolean; title: string | null } | null;
  unread: number;
  tasksToday: number;
  event: { title: string; minutes: number; location: string | null } | null;
  place: Lugar | null;
  insight: { id: string; text: string; open?: OpenTarget } | null;
  /** Categorias de comando usadas perto desta hora (learn.habitsNow). */
  habits: Record<string, number>;
  /** Apps do NOTHING previstas para agora (learn.nextApps), já com o nome. */
  nextApps: { id: string; label: string }[];
  /** Tarefas por fazer com prazo já passado. */
  overdue?: number;
  /** Primeiro evento de amanhã (não de dia inteiro), em minutos desde a meia-noite. */
  tomorrow?: { title: string; minute: number } | null;
};

export const emptySignals = (now: number): HomeSignals => ({
  now, battery: null, charging: false, fast: null, music: null, unread: 0, tasksToday: 0, event: null, place: null, insight: null, habits: {}, nextApps: [],
});

export type NextAction = {
  /** Identificador estável, usado para aprender com toques e dispensas. */
  id: string;
  label: string;
  /** Porquê aparece agora, para leitores de ecrã e para o registo. */
  reason: string;
  tool?: string;
  args?: Record<string, unknown>;
  open?: OpenTarget;
  risk?: ToolRisk;
  base: number;
  score: number;
};

/** O mínimo de uma ferramenta que a escolha precisa de saber. */
export type ToolInfo = { name: string; app: string; risk: ToolRisk; internal?: boolean };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function minutesText(m: number): string {
  if (m <= 0) return 'agora';
  if (m < 60) return tLauncher('sugestoes.min', { m });
  const h = Math.floor(m / 60), r = m % 60;
  return r ? tLauncher('sugestoes.h_min', { h, r }) : tLauncher('sugestoes.h', { h });
}

/**
 * Candidatas para o momento. Só entram ferramentas que existem, não são internas (controlo do telefone fica no
 * chat) e não são externas: uma sugestão do ecrã inicial nunca chega a outra pessoa nem gasta dinheiro.
 */
export function candidateActions(s: HomeSignals, tools: ToolInfo[], modules: string[] = []): NextAction[] {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const mods = new Set(modules);
  const out: NextAction[] = [];
  const habit = (k: string) => Math.log1p(Math.max(0, s.habits[k] ?? 0)) * 0.4;
  const tool = (id: string, name: string, label: string, base: number, reason: string, args?: Record<string, unknown>) => {
    const t = byName.get(name);
    if (!t || t.internal || t.risk === 'external') return;
    out.push({ id, label, reason, tool: name, args: args ?? {}, risk: t.risk, base, score: base });
  };
  const open = (id: string, target: OpenTarget, label: string, base: number, reason: string) => {
    if (mods.size && !mods.has(target.module)) return;
    out.push({ id, label, reason, open: target, base, score: base });
  };
  const h = new Date(s.now).getHours();

  if (s.event && s.event.minutes >= -5 && s.event.minutes <= 120) {
    const soon = s.event.minutes <= 30;
    tool('evento', 'fdaie.agenda', `${s.event.title.slice(0, 28)} ${minutesText(s.event.minutes)}`, soon ? 3.8 : 3.1, tLauncher('sugestoes.ha_evento_nas_proximas'));
    if (s.event.location) tool('rota', 'mapas.rota.calcular', tLauncher('sugestoes.caminho', { location: s.event.location.slice(0, 26) }), soon ? 3.4 : 2.5, tLauncher('sugestoes.proximo_evento_tem_local'), { destino: s.event.location });
  }

  if (s.fast?.active) {
    tool('agua', 'saude.agua.adicionar', tLauncher('sugestoes.beber_copo_agua'), 2.8, tLauncher('sugestoes.jejum_curso_agua_conta'), { ml: 250 });
    tool('jejum', 'saude.jejum.ver', tLauncher('sugestoes.jejum_ha_h', { Math: Math.max(0, Math.floor(s.fast.hours)) }), 2.2, tLauncher('sugestoes.jejum_curso'));
    if (s.fast.goalHours && s.fast.hours >= s.fast.goalHours) tool('jejum-fim', 'saude.jejum.terminar', tLauncher('sugestoes.terminar_jejum'), 3.2, tLauncher('sugestoes.meta_jejum_foi_cumprida'));
  }

  if (s.music?.playing) {
    tool('pausa', 'musica.leitor.pausar', tLauncher('sugestoes.pausar_musica'), 2.4 + habit('musica'), tLauncher('sugestoes.esta_tocar_musica'));
    tool('seguinte', 'musica.leitor.seguinte', tLauncher('sugestoes.faixa_seguinte'), 1.6, tLauncher('sugestoes.esta_tocar_musica'));
  }

  if (s.unread > 0) tool('mensagens', 'conversas.conversa.listar', tLauncher('sugestoes.ler', { v: plural(s.unread, 'mensagem', 'mensagens') }), 2.4 + Math.min(1, Math.log10(1 + s.unread) * 0.6), tLauncher('sugestoes.ha_mensagens_ler_nas'));
  if (s.tasksToday > 0) tool('tarefas', 'tarefas.tarefa.listar', tLauncher('sugestoes.hoje', { v: plural(s.tasksToday, 'tarefa', 'tarefas') }), 2.0 + habit('tarefas'), tLauncher('sugestoes.ha_tarefas_hoje'), { vista: 'hoje' });

  // Lembretes pelo contexto: tarefas atrasadas e, à noite, o despertador para o primeiro compromisso de amanhã.
  if (s.overdue && s.overdue > 0) tool('atrasadas', 'tarefas.tarefa.listar', `${plural(s.overdue, tLauncher('sugestoes.tarefa_atrasada'), tLauncher('sugestoes.tarefas_atrasadas'))}`, 2.3, tLauncher('sugestoes.ha_tarefas_prazo_passado'), { vista: 'atrasadas' });
  if (s.tomorrow && h >= 19 && s.tomorrow.minute <= 11 * 60) {
    const m = Math.max(5 * 60, s.tomorrow.minute - 90);
    const hora = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    tool('alarme-amanha', 'relogio.alarme.criar', tLauncher('sugestoes.alarme', { hora, title: s.tomorrow.title.slice(0, 18) }), 2.5, tLauncher('sugestoes.amanha_ha_compromisso_cedo'), { hora, nome: s.tomorrow.title.slice(0, 30) });
  }

  if (s.battery !== null && s.battery <= 20 && !s.charging) tool('bateria', 'telefone.battery', tLauncher('sugestoes.bateria', { battery: s.battery }), 2.6, tLauncher('sugestoes.bateria_esta_baixa'));

  if (h >= 5 && h < 11) {
    tool('resumo', 'saude.hoje.resumir', tLauncher('sugestoes.resumo_dia'), 2.0 + habit('bomdia'), tLauncher('sugestoes.manha'));
    tool('tempo', 'fdaie.tempo', tLauncher('sugestoes.tempo_hoje'), 1.8 + habit('tempo'), tLauncher('sugestoes.manha'));
    tool('agenda', 'fdaie.agenda', tLauncher('sugestoes.agenda_hoje'), 1.6 + habit('agenda'), tLauncher('sugestoes.manha'));
  } else if (h >= 11 && h < 18) {
    tool('tarefas-dia', 'tarefas.tarefa.listar', tLauncher('sugestoes.tarefas_hoje'), 1.3 + habit('tarefas'), tLauncher('sugestoes.durante_dia'), { vista: 'hoje' });
    if (s.place === 'trabalho') tool('foco', 'telefone.dnd', tLauncher('sugestoes.ligar_nao_incomodar'), 1.6, tLauncher('sugestoes.trabalho'), { on: true });
  } else if (h >= 18 && h < 21) {
    tool('treino', 'saude.treino.ver', tLauncher('sugestoes.treino_hoje'), 1.4, tLauncher('sugestoes.ao_fim_dia'));
    tool('agenda-amanha', 'fdaie.agenda', tLauncher('sugestoes.agenda_amanha'), 1.2 + habit('agenda'), tLauncher('sugestoes.ao_fim_dia'));
  } else {
    tool('noite', 'telefone.dnd', tLauncher('sugestoes.ligar_nao_incomodar'), 1.8, tLauncher('sugestoes.noite'), { on: true });
    tool('alarmes', 'telefone.show_alarms', tLauncher('sugestoes.alarmes_amanha'), 1.4 + habit('alarme'), tLauncher('sugestoes.noite'));
  }

  if (s.insight) open(`insight:${s.insight.id}`, s.insight.open ?? { module: 'dados' }, s.insight.text.length > 34 ? `${s.insight.text.slice(0, 31).trim()}...` : s.insight.text, 1.9, tLauncher('sugestoes.leitura_nova_nos_seus'));

  s.nextApps.slice(0, 3).forEach((a, i) => open(`app:${a.id}`, { module: a.id }, tLauncher('sugestoes.abrir', { aLabel: a.label }), 1.3 - i * 0.2, tLauncher('sugestoes.costuma_abrir_esta_app')));
  return out;
}

// ------------------------------------------------------------------ aprender com toques e dispensas

export type ActionFb = { at: number; id: string; kind: 'toque' | 'dispensa' };
const DAY = 86400000;

/** Peso de cada sugestão entre 0,2 e 2,5: sobe com toques, desce com dispensas; metade a cada 21 dias. */
export function actionWeights(rows: ActionFb[], now: number, halfLifeDays = 21): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const r of rows) {
    if (!r || typeof r.id !== 'string' || (r.kind !== 'toque' && r.kind !== 'dispensa')) continue;
    const age = Math.max(0, now - r.at) / DAY;
    sum[r.id] = (sum[r.id] ?? 0) + (r.kind === 'toque' ? 1 : -1.5) * Math.pow(0.5, age / halfLifeDays);
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(sum)) out[k] = Math.max(0.2, Math.min(2.5, 1 + 0.2 * v));
  return out;
}

/** Sugestões dispensadas nas últimas horas ficam escondidas até lá. */
export function snoozed(rows: ActionFb[], now: number, hours = 6): Set<string> {
  const out = new Set<string>();
  for (const r of rows) if (r && r.kind === 'dispensa' && now - r.at < hours * 3600000) out.add(r.id);
  return out;
}

/** Ordena, tira repetidas (mesma ferramenta e argumentos) e escondidas, e devolve entre min e limit sugestões. */
export function rankActions(list: NextAction[], weights: Record<string, number>, hidden: Set<string> = new Set(), o: { limit?: number } = {}): NextAction[] {
  const limit = Math.max(1, Math.min(5, o.limit ?? 5));
  const seen = new Set<string>();
  return list
    .filter((a) => !hidden.has(a.id))
    .map((a) => ({ ...a, score: a.base * (weights[a.id] ?? 1) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .filter((a) => {
      const k = a.tool ? `${a.tool}|${JSON.stringify(a.args ?? {})}` : `open|${a.open?.module}|${a.open?.screen ?? ''}`;
      if (seen.has(k) || seen.has(`id|${a.id}`)) return false;
      seen.add(k); seen.add(`id|${a.id}`);
      return true;
    })
    .slice(0, limit);
}

// ------------------------------------------------------------------ indicador de luz (ao estilo Glyph)

export type GlyphKind = 'agente' | 'carga' | 'musica' | 'jejum' | 'repouso';
export type GlyphState = { kind: GlyphKind; progress: number | null; label: string };

/** O que o anel de pontos mostra: o agente a trabalhar primeiro, depois a carga, a música e o jejum. */
export function glyphState(s: { agentBusy: boolean; charging: boolean; battery: number | null; musicPlaying: boolean; fast: HomeSignals['fast'] }): GlyphState {
  if (s.agentBusy) return { kind: 'agente', progress: null, get label() { return tLauncher('d_agentico_contexto.agente_esta_trabalhar'); } };
  if (s.charging) {
    const p = s.battery === null ? null : Math.max(0, Math.min(1, s.battery / 100));
    return { kind: 'carga', progress: p, label: s.battery === null ? tLauncher('sugestoes.carregar') : tLauncher('sugestoes.carregar_2', { battery: s.battery }) };
  }
  if (s.musicPlaying) return { kind: 'musica', progress: null, get label() { return tLauncher('d_agentico_contexto.musica_tocar'); } };
  if (s.fast?.active) {
    const p = s.fast.goalHours ? Math.max(0, Math.min(1, s.fast.hours / s.fast.goalHours)) : null;
    return { kind: 'jejum', progress: p, label: tLauncher('sugestoes.jejum_ha_h', { Math: Math.floor(s.fast.hours) }) };
  }
  return { kind: 'repouso', progress: null, get label() { return tLauncher('d_agentico_contexto.fdaie_pronto'); } };
}

/** Quantos pontos de um anel de n ficam acesos para um progresso de 0 a 1. */
export function litDots(progress: number | null, n: number): number {
  if (progress === null || !Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(n, Math.round(progress * n)));
}

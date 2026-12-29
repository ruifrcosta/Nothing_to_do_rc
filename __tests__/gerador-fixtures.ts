/// <reference types="jest" />
import { catalogoDe, type Catalogo } from '@nothing/services/gerador/catalogo';
import type { Tool, ToolParam, ToolRisk } from '@nothing/services/agente/tools';

/** Catálogo de teste com as métricas e ferramentas reais mais usadas pelos widgets gerados. */
const ferr = (name: string, app: string, risk: ToolRisk, params: Record<string, ToolParam> = {}, extra: Partial<Tool> = {}) =>
  ({ name, app, risk, params, description: `Descrição de ${name}`, ...extra });

export const METRICAS = [
  { id: 'saude.agua.ml', label: 'Água', unit: 'ml', app: 'saude', daily: 'sum' as const },
  { id: 'saude.jejum.horas', label: 'Horas de jejum', unit: 'h', app: 'saude', daily: 'max' as const },
  { id: 'saude.passos', label: 'Passos', unit: 'passos', app: 'saude', daily: 'max' as const },
  { id: 'saude.sono.h', label: 'Horas de sono', unit: 'h', app: 'saude', daily: 'last' as const },
  { id: 'saude.peso', label: 'Peso', unit: 'kg', app: 'saude', daily: 'last' as const },
  { id: 'saude.humor', label: 'Humor', unit: '1-5', app: 'saude', daily: 'mean' as const },
];

export const FERRAMENTAS = [
  ferr('saude.agua.ver', 'wellbeing', 'read'),
  ferr('saude.agua.adicionar', 'wellbeing', 'write', { ml: { type: 'number', description: 'ml' } }),
  ferr('saude.jejum.ver', 'fasting', 'read'),
  ferr('saude.jejum.comecar', 'fasting', 'write', { haMinutos: { type: 'number', description: 'min' } }),
  ferr('saude.jejum.terminar', 'fasting', 'write'),
  ferr('agenda.eventos.listar', 'calendar', 'read', { periodo: { type: 'string', description: 'p', enum: ['hoje', 'amanha', 'semana'] } }),
  ferr('tarefas.tarefa.listar', 'tasks', 'read', { vista: { type: 'string', description: 'v', enum: ['hoje', 'semana', 'atrasadas', 'todas'] } }),
  ferr('tarefas.tarefa.criar', 'tasks', 'write', { titulo: { type: 'string', description: 't', required: true } }),
  ferr('musica.leitor.ver', 'music', 'read'),
  ferr('musica.leitor.pausar', 'music', 'write'),
  ferr('musica.leitor.retomar', 'music', 'write'),
  ferr('musica.leitor.anterior', 'music', 'write'),
  ferr('musica.leitor.seguinte', 'music', 'write'),
  ferr('fdaie.tempo', 'assistant', 'read'),
  ferr('telefone.battery', 'assistant', 'read'),
  ferr('telefone.phone_task', 'assistant', 'external', { query: { type: 'string', description: 'q', required: true } }, { internal: true }),
  ferr('conversas.mensagem.enviar', 'chat', 'external', { para: { type: 'string', description: 'p', required: true }, texto: { type: 'string', description: 't', required: true } }),
  ferr('correio.mensagem.enviar', 'mail', 'external'),
  ferr('relogio.temporizador.iniciar', 'clock', 'write', { duracao: { type: 'string', description: 'd', required: true }, nome: { type: 'string', description: 'n' } }),
  ferr('noticias.principais.listar', 'news', 'read', { limite: { type: 'number', description: 'l' } }),
];

export const catTeste = (): Catalogo => catalogoDe(METRICAS, FERRAMENTAS as any);

/** Data local a uma hora certa. */
export const em = (dia: number, h: number, m = 0) => new Date(2026, 11, dia, h, m, 0, 0).getTime();

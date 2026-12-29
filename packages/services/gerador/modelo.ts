import { ARGS_ACCAO, CAMPOS, argsValidos, ferramentaDe, metricaDe, serveAccao, serveLeitura, type Catalogo } from './catalogo';
import { ESPEC_VERSAO, type Componente, type Espec, type Fonte, type No } from './espec';
import { comporPorRegras, type Composicao, type Modo } from './compor';
import { validarEspec } from './validar';

/*
 * Geração com o modelo do telefone. Os modelos pequenos (0,5B a 3B) não desenham árvores fiáveis, por isso o modelo
 * escolhe só um plano plano e fechado: título, disposição, tamanho e até quatro partes, cada uma com tipo, fonte e
 * acção escolhidos de listas (enum) que só têm o que existe neste telefone. O plano passa a especificação por código
 * e é validado como qualquer outra. Sem modelo, ou com resposta inválida, fica o compositor por regras.
 */

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string };
/** O mesmo contrato de structured() em packages/core/llm.ts. */
export type ModeloEstruturado = (mensagens: ChatMsg[], esquema: object, maxTokens: number) => Promise<unknown>;

const TIPOS: Componente[] = ['numero', 'anel', 'barras', 'tendencia', 'lista', 'texto', 'botao', 'interruptor', 'temporizador'];
const MAX_FONTES = 24;
const MAX_ACCOES = 16;

/** Fontes e acções oferecidas ao modelo, cortadas para caber no contexto curto. */
export function oferta(cat: Catalogo): { fontes: string[]; accoes: string[] } {
  const metricas = cat.metricas.map((m) => m.id);
  const leituras = cat.ferramentas.filter(serveLeitura).filter((t) => !Object.values(t.params).some((p) => p.required)).map((t) => t.name);
  const accoes = cat.ferramentas.filter((t) => serveAccao(t) && t.risk !== 'read')
    .filter((t) => Object.entries(t.params).every(([k, p]) => !p.required || ARGS_ACCAO[t.name]?.[k] !== undefined))
    .map((t) => t.name).slice(0, MAX_ACCOES);
  return { fontes: ['hora', 'data', ...metricas, ...leituras].slice(0, MAX_FONTES), accoes };
}

/** Esquema JSON estrito do plano (enum fechados: o modelo não consegue inventar ligações). */
export function esquemaPlano(cat: Catalogo): object {
  const { fontes, accoes } = oferta(cat);
  return {
    type: 'object', additionalProperties: false, required: ['titulo', 'disposicao', 'partes'],
    properties: {
      titulo: { type: 'string', maxLength: 40 },
      disposicao: { type: 'string', enum: ['linha', 'coluna', 'grelha'] },
      tamanho: { type: 'string', enum: ['pequeno', 'medio', 'grande'] },
      partes: {
        type: 'array', minItems: 1, maxItems: 4,
        items: {
          type: 'object', additionalProperties: false, required: ['tipo', 'fonte'],
          properties: {
            tipo: { type: 'string', enum: TIPOS },
            fonte: { type: 'string', enum: [...fontes, 'nenhuma'] },
            accao: { type: 'string', enum: [...accoes, 'nenhuma'] },
            rotulo: { type: 'string', maxLength: 24 },
            quantidade: { type: 'integer', minimum: 1, maximum: 5 },
            minutos: { type: 'integer', minimum: 1, maximum: 600 },
          },
        },
      },
    },
  };
}

/** Prompt curto e fixo, com as fontes e acções disponíveis e uma linha de descrição de cada uma. */
export function promptPlano(pedido: string, cat: Catalogo, modo: Modo = 'widget'): ChatMsg[] {
  const { fontes, accoes } = oferta(cat);
  const linhaFonte = (id: string) => {
    if (id === 'hora' || id === 'data') return `${id}: ${id === 'hora' ? 'hora actual' : 'data de hoje'}`;
    const m = metricaDe(cat, id);
    if (m) return `${id}: ${m.label} (${m.unit}, histórico por dia)`;
    const t = ferramentaDe(cat, id);
    return `${id}: ${(t?.description ?? '').slice(0, 70)}`;
  };
  const sistema = [
    `Compões um ${modo === 'painel' ? 'painel' : 'widget'} do ecrã inicial a partir do pedido. Responde só com o JSON pedido.`,
    'Tipos: numero (valor grande), anel (progresso até à meta), barras e tendencia (histórico de uma métrica), lista (itens de uma leitura), texto, botao (acção), interruptor (ligar e desligar), temporizador (minutos).',
    'Usa só as fontes e acções listadas. botao precisa de accao; barras e tendencia só com métricas; lista só com leituras.',
    `Fontes:\n${fontes.map(linhaFonte).join('\n')}`,
    accoes.length ? `Acções:\n${accoes.map((a) => `${a}: ${(ferramentaDe(cat, a)?.description ?? '').slice(0, 60)}`).join('\n')}` : 'Acções: nenhuma.',
  ].join('\n');
  return [{ role: 'system', content: sistema }, { role: 'user', content: pedido.slice(0, 300) }];
}

type Parte = { tipo?: unknown; fonte?: unknown; accao?: unknown; rotulo?: unknown; quantidade?: unknown; minutos?: unknown };
type Plano = { titulo?: unknown; disposicao?: unknown; tamanho?: unknown; partes?: unknown };

function fonteDe(id: string, cat: Catalogo, tipo: Componente): Fonte | null {
  if (id === 'hora') return { k: 'hora' };
  if (id === 'data') return { k: 'data' };
  if (metricaDe(cat, id)) return { k: 'metrica', id, agg: metricaDe(cat, id)!.daily === 'sum' ? 'hoje' : 'ultimo' };
  const t = ferramentaDe(cat, id);
  if (!serveLeitura(t)) return null;
  const h = CAMPOS[id] ?? {};
  const campo = tipo === 'lista' ? h.lista : tipo === 'interruptor' ? h.estado : tipo === 'numero' || tipo === 'anel' ? h.numero : undefined;
  return { k: 'ferramenta', nome: id, ...(campo !== undefined ? { campo } : {}) };
}

/** Plano do modelo para especificação (ainda por validar). Partes sem sentido ficam de fora. */
export function planoParaEspec(plano: unknown, cat: Catalogo): unknown {
  const p = (plano && typeof plano === 'object' ? plano : {}) as Plano;
  const partes = Array.isArray(p.partes) ? (p.partes as Parte[]).slice(0, 4) : [];
  const nos: No[] = [];
  for (const x of partes) {
    const tipo = typeof x.tipo === 'string' && (TIPOS as string[]).includes(x.tipo) ? (x.tipo as Componente) : null;
    if (!tipo) continue;
    const rotulo = typeof x.rotulo === 'string' ? x.rotulo : undefined;
    const accaoNome = typeof x.accao === 'string' && x.accao !== 'nenhuma' ? x.accao : null;
    const accao = accaoNome ? { ferramenta: accaoNome, ...(ARGS_ACCAO[accaoNome] ? { args: ARGS_ACCAO[accaoNome] } : {}) } : null;
    if (accao) { const t = ferramentaDe(cat, accao.ferramenta); if (!t || !argsValidos(t, accao.args ?? {}).ok) continue; }
    if (tipo === 'botao') { if (accao) nos.push({ t: 'botao', rotulo: rotulo ?? 'Fazer', accao }); continue; }
    if (tipo === 'temporizador') {
      const minutos = typeof x.minutos === 'number' ? x.minutos : 10;
      const rel = ferramentaDe(cat, 'relogio.temporizador.iniciar');
      nos.push({ t: 'temporizador', minutos, ...(rotulo ? { rotulo } : {}), ...(rel && serveAccao(rel) ? { accao: { ferramenta: rel.name, args: { duracao: `${minutos} minutos` } } } : {}) });
      continue;
    }
    const fonte = typeof x.fonte === 'string' && x.fonte !== 'nenhuma' ? fonteDe(x.fonte, cat, tipo) : null;
    if (!fonte) continue;
    const quantidade = typeof x.quantidade === 'number' ? x.quantidade : 3;
    switch (tipo) {
      case 'numero': nos.push({ t: 'numero', fonte, ...(rotulo ? { rotulo } : {}) }); break;
      case 'anel': {
        const h = fonte.k === 'ferramenta' ? CAMPOS[fonte.nome] : undefined;
        if (h?.meta) nos.push({ t: 'anel', fonte, metaCampo: h.meta, ...(rotulo ? { rotulo } : {}), ...(h.unidade ? { unidade: h.unidade } : {}) });
        else nos.push({ t: 'numero', fonte, ...(rotulo ? { rotulo } : {}) });
        break;
      }
      case 'barras': nos.push({ t: 'barras', fonte, dias: 7, ...(rotulo ? { rotulo } : {}) }); break;
      case 'tendencia': nos.push({ t: 'tendencia', fonte, dias: 14, ...(rotulo ? { rotulo } : {}) }); break;
      case 'lista': nos.push({ t: 'lista', fonte, max: quantidade, ...(rotulo ? { rotulo } : {}) }); break;
      case 'texto': nos.push({ t: 'texto', fonte, tam: 'p' }); break;
      case 'interruptor': {
        // Um interruptor precisa de duas acções; o modelo só escolhe uma, por isso só os pares conhecidos entram.
        const par = PARES[fonte.k === 'ferramenta' ? fonte.nome : ''];
        if (par && serveAccao(ferramentaDe(cat, par[0])) && serveAccao(ferramentaDe(cat, par[1]))) nos.push({ t: 'interruptor', rotulo: rotulo ?? 'Ligar', fonte, ligar: { ferramenta: par[0] }, desligar: { ferramenta: par[1] } });
        break;
      }
    }
    if (accao && tipo !== 'interruptor') nos.push({ t: 'botao', rotulo: rotulo ? `${rotulo}`.slice(0, 24) : 'Fazer', accao });
  }
  const disp = p.disposicao === 'coluna' || p.disposicao === 'grelha' ? p.disposicao : 'linha';
  const raiz: No | null = !nos.length ? null : nos.length === 1 ? nos[0] : disp === 'grelha' ? { t: 'grelha', colunas: 2, filhos: nos } : { t: disp, filhos: nos };
  const tamanho = p.tamanho === 'pequeno' ? { w: 2, h: 1 } : p.tamanho === 'grande' ? { w: 4, h: 3 } : undefined;
  return { v: ESPEC_VERSAO, titulo: typeof p.titulo === 'string' ? p.titulo : '', ...(tamanho ? { tamanho } : {}), raiz };
}

/** Pares de acções para interruptores (ligar, desligar). */
const PARES: Record<string, [string, string]> = {
  'saude.jejum.ver': ['saude.jejum.comecar', 'saude.jejum.terminar'],
  'musica.leitor.ver': ['musica.leitor.retomar', 'musica.leitor.pausar'],
};

export type Geracao = Composicao & { origem: 'modelo' | 'regras' };

const TEMPO_MODELO_MS = 30_000;

/**
 * Gera uma especificação. Com modelo: plano, especificação, validação; se falhar, regras. Sem modelo: regras.
 * Quando o pedido é claro para as regras, elas ganham (mais rápidas e previsíveis), salvo se o modelo for pedido.
 */
export async function gerar(pedido: string, cat: Catalogo, o: { modelo?: ModeloEstruturado | null; modo?: Modo; preferirModelo?: boolean; tempoMs?: number } = {}): Promise<Geracao> {
  const regras = comporPorRegras(pedido, cat, { modo: o.modo });
  const claro = !!regras.espec && !regras.faltam.length;
  if (!o.modelo || (claro && !o.preferirModelo)) return { ...regras, origem: 'regras' };
  let bruto: unknown = null;
  let relogio: ReturnType<typeof setTimeout> | null = null;
  try {
    bruto = await Promise.race([
      o.modelo(promptPlano(pedido, cat, o.modo), esquemaPlano(cat), 220),
      new Promise((r) => { relogio = setTimeout(() => r(null), o.tempoMs ?? TEMPO_MODELO_MS); }),
    ]);
  } catch { bruto = null; } finally { if (relogio) clearTimeout(relogio); }
  if (typeof bruto === 'string') { try { bruto = JSON.parse(bruto); } catch { bruto = null; } }
  if (!bruto) return { ...regras, origem: 'regras' };
  const v = validarEspec(planoParaEspec(bruto, cat), cat);
  if (!v.ok) return { ...regras, origem: 'regras' };
  const espec: Espec = v.espec;
  return { espec, entendidos: regras.entendidos, faltam: regras.faltam, avisos: v.avisos, origem: 'modelo' };
}

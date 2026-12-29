import { CAMPOS, metricaDe, type Catalogo, type MetricaInfo } from './catalogo';
import { noEm, trocarNo, type Componente, type Espec, type No, type Tamanho } from './espec';
import { tamanhoMinimo, validarEspec, type Validacao } from './validar';

/*
 * Ajustar um widget tocando nas peças: mudar o tipo (número, anel, barras, tendência), trocar a métrica, retirar a
 * peça e mudar o tamanho. Cada mudança volta a passar pela validação.
 */

export const TAMANHOS: Tamanho[] = [
  { w: 1, h: 1 }, { w: 2, h: 1 }, { w: 2, h: 2 }, { w: 3, h: 2 }, { w: 4, h: 1 }, { w: 4, h: 2 }, { w: 4, h: 3 }, { w: 4, h: 4 },
];

/** Tamanhos da grelha que cabem o conteúdo. */
export function tamanhosPossiveis(raiz: No): Tamanho[] {
  const m = tamanhoMinimo(raiz);
  const ok = TAMANHOS.filter((t) => t.w >= Math.min(m.w, 4) && t.h >= Math.min(m.h, 4));
  return ok.length ? ok : [{ w: 4, h: 4 }];
}

/** Tipos para que uma peça pode mudar, mantendo a fonte. */
export function tiposPossiveis(no: No): Componente[] {
  if (!('fonte' in no) || !no.fonte || no.t === 'interruptor') return [];
  const f = no.fonte;
  if (f.k === 'metrica') return ['numero', 'anel', 'barras', 'tendencia', 'texto'];
  if (f.k === 'ferramenta') {
    const h = CAMPOS[f.nome] ?? {};
    const out: Componente[] = ['texto'];
    if (h.numero) out.unshift('numero', ...(h.meta ? (['anel'] as Componente[]) : []));
    if (h.lista !== undefined) out.unshift('lista');
    return out;
  }
  return ['numero', 'texto'];
}

/** Métricas que podem substituir a de uma peça (as outras métricas do telefone). */
export function metricasPossiveis(no: No, cat: Catalogo): MetricaInfo[] {
  if (!('fonte' in no) || no.fonte?.k !== 'metrica') return [];
  const actual = no.fonte.id;
  return cat.metricas.filter((m) => m.id !== actual);
}

const rot = (no: No) => ('rotulo' in no && no.rotulo ? { rotulo: no.rotulo } : {});

/** A mesma peça com outro tipo; null se não faz sentido. */
export function mudarTipo(no: No, tipo: Componente, cat: Catalogo): No | null {
  if (!('fonte' in no) || !no.fonte || !tiposPossiveis(no).includes(tipo)) return null;
  const f = no.fonte;
  const h = f.k === 'ferramenta' ? CAMPOS[f.nome] ?? {} : {};
  const fonteNum = f.k === 'ferramenta' ? { ...f, campo: h.numero } : f;
  switch (tipo) {
    case 'numero': return { t: 'numero', fonte: fonteNum, ...rot(no) };
    case 'anel': {
      if (f.k === 'ferramenta' && h.meta) return { t: 'anel', fonte: fonteNum, metaCampo: h.meta, ...rot(no), ...(h.unidade ? { unidade: h.unidade } : {}) };
      if (f.k === 'metrica') {
        const m = metricaDe(cat, f.id);
        // Sem meta conhecida, fica uma meta de referência pela unidade.
        const meta = m?.unit === 'ml' ? 2000 : m?.unit === 'passos' ? 8000 : m?.unit === 'h' ? 8 : m?.unit === 'min' ? 30 : 10;
        return { t: 'anel', fonte: f, meta, ...rot(no) };
      }
      return null;
    }
    case 'barras': return f.k === 'metrica' ? { t: 'barras', fonte: f, dias: 7, ...rot(no) } : null;
    case 'tendencia': return f.k === 'metrica' ? { t: 'tendencia', fonte: f, dias: 14, ...rot(no) } : null;
    case 'lista': return f.k === 'ferramenta' ? { t: 'lista', fonte: { ...f, campo: h.lista }, max: 3, ...rot(no) } : null;
    case 'texto': return { t: 'texto', fonte: f.k === 'ferramenta' ? { k: 'ferramenta', nome: f.nome, ...(f.args ? { args: f.args } : {}) } : f, tam: 'm' };
    default: return null;
  }
}

/** A mesma peça a mostrar outra métrica (o rótulo passa a ser o da métrica nova). */
export function mudarMetrica(no: No, id: string, cat: Catalogo): No | null {
  const m = metricaDe(cat, id);
  if (!m || !('fonte' in no) || no.fonte?.k !== 'metrica') return null;
  const fonte = { k: 'metrica' as const, id, agg: m.daily === 'sum' ? ('hoje' as const) : ('ultimo' as const) };
  if (no.t === 'anel') return { t: 'numero', fonte, rotulo: m.label };
  if (no.t === 'texto') return { ...no, fonte };
  return { ...no, fonte, rotulo: m.label } as No;
}

/** Aplica uma mudança numa peça (null retira) e valida o resultado, mantendo o tamanho quando ainda cabe. */
export function aplicar(e: Espec, caminho: number[], novo: No | null, cat: Catalogo): Validacao {
  if (!noEm(e.raiz, caminho)) return { ok: false, erros: ['Essa peça já não existe.'] };
  const raiz = trocarNo(e.raiz, caminho, novo);
  if (!raiz) return { ok: false, erros: ['Um widget precisa de pelo menos uma peça.'] };
  return validarEspec({ ...e, raiz }, cat);
}

export function mudarTamanho(e: Espec, t: Tamanho, cat: Catalogo): Validacao {
  return validarEspec({ ...e, tamanho: t }, cat);
}

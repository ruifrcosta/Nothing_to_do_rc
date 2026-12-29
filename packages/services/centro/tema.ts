import { DENSIDADE_FACTOR, TRACO_LARGURA, paletaDe, tokensDe } from '@nothing/core/temas/tokens';
import { normHex } from '@nothing/core/temas/cor';
import type { Modo, Tema } from '@nothing/core/temas/modelo';
import type { CentroTemaPayload } from '@nothing/native/centro';

/*
 * Tema do NOTHING traduzido para o centro próprio (modules/ponto/centro.ts, CentroLogica.kt). Lógica pura:
 * as mesmas cores, cantos, traço, densidade, letras, pontos, superfície e movimento que os ecrãs do NOTHING
 * usam (packages/core/temas/tokens.ts), num pacote simples que o Kotlin guarda no telefone.
 */

const cor = (h: string | undefined, fallback: string) => normHex(h ?? '') ?? fallback;

export function temaParaCentro(t: Tema, modo: Modo): CentroTemaPayload {
  const p = paletaDe(t, modo);
  const tk = tokensDe(t, 0.5);
  return {
    v: 1,
    nome: (t.nome || 'NOTHING').slice(0, 40),
    modo,
    fundo: cor(p.bg, modo === 'dark' ? '#0A0A0A' : '#F2F2EF'),
    cartao: cor(p.card, modo === 'dark' ? '#161616' : '#FFFFFF'),
    tinta: cor(p.ink, modo === 'dark' ? '#F2F2EF' : '#111111'),
    suave: cor(p.soft, modo === 'dark' ? '#CFCFCB' : '#333333'),
    apagado: cor(p.muted, modo === 'dark' ? '#9A9A96' : '#5E5E5A'),
    linha: cor(p.line, modo === 'dark' ? '#2A2A2A' : '#D9D9D4'),
    destaque: cor(p.accent, '#E5322D'),
    sobreDestaque: cor(p.accentInk, '#FFFFFF'),
    perigo: cor(p.danger, '#D71921'),
    raioS: tk.r.s,
    raioM: tk.r.m,
    raioL: tk.r.l,
    pilula: tk.r.pill >= 999,
    traco: TRACO_LARGURA[t.traco] ?? 1,
    densidade: DENSIDADE_FACTOR[t.densidade] ?? 1,
    fonte: t.fonte,
    titulosPontos: t.titulos === 'pontos',
    pontos: t.icones === 'pontos' || t.familia === 'pontos',
    superficie: t.superficie,
    movimento: t.movimento,
  };
}

/** Chave estável de um pacote, para não reenviar ao Android um tema igual ao último. */
export function chaveCentro(p: CentroTemaPayload): string {
  return JSON.stringify(Object.keys(p).sort().map((k) => [k, (p as Record<string, unknown>)[k]]));
}

/** Texto curto do que cada modo de controlo faz, para a lista nas Definições. */
export const MODO_TEXTO: Record<string, string> = {
  directo: 'Liga e desliga no centro',
  pedido: 'O Android pede confirmação',
  painel: 'Abre o painel do Android',
  definicoes: 'Abre as definições do Android',
  autorizar: 'Falta uma autorização',
  indisponivel: 'Não existe neste telefone',
};

/** Estado do centro numa frase, para a linha das Definições e para o assistente da configuração. */
export function resumoCentro(e: { disponivel: boolean; servico: boolean; ligado: boolean; activo: boolean; acessoNotificacoes: boolean } | null): string {
  if (!e || !e.disponivel) return 'Não disponível nesta versão do NOTHING.';
  if (!e.ligado) return 'Desligado. O painel do Android continua a abrir do topo.';
  if (!e.servico) return 'Falta ligar o serviço em Definições, Acessibilidade.';
  if (!e.activo) return 'Ligado. A preparar a margem do topo.';
  if (!e.acessoNotificacoes) return 'Ligado, mas sem acesso às notificações: só mostra os controlos.';
  return 'Ligado. Puxe do topo do ecrã, em qualquer app.';
}

/** O centro está pronto a usar (para o passo da configuração inicial). */
export function centroPronto(e: { disponivel: boolean; servico: boolean; ligado: boolean } | null): boolean {
  return !!e && e.disponivel && e.ligado && e.servico;
}

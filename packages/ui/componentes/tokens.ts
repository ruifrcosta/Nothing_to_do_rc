import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import type { Theme } from '@nothing/core/theme';
import { DUR, SPRING, EASE_OUT, EASE_IN_OUT } from '../motion';

/*
 * Medidas do sistema de desenho do FDAIE (docs/COMPONENTES.md). Os componentes e os ecrãs usam só estes valores
 * e os do tema (cores, cantos, letras, densidade). scripts/ui-auditoria.mjs falha com espaços fora desta escala.
 *
 * Grelha de 4 pontos e ritmo de 8: 4, 8, 12, 16, 24, 32. As afinações de linha (1 e 2) também são permitidas.
 * A margem do ecrã é 20 e a das folhas 24 (docs/os/IDENTIDADE-FDAIE.md, Quadro).
 */
export const ESPACO = { xxs: 2, xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export type Espaco = keyof typeof ESPACO;

/** Margens laterais: ecrã (corpo do Screen), folha (Sheet) e cabeçalho (barra com voltar). */
export const MARGEM = { ecra: 20, folha: 24, topo: 16 } as const;

/** Alvo de toque mínimo (Android: 48 dp). Botões e linhas nunca ficam abaixo; os ícones pequenos usam hitSlop. */
export const TOQUE = 48;

/**
 * Escala de letra, em pontos. Usar o nome, não o número: legenda (datas, contadores), nota (ajuda de campos),
 * apoio (subtítulos, texto secundário), corpo, destaque (títulos de cartão), titulo (folhas), grande e ecra.
 */
export const LETRA = { legenda: 12, nota: 13, apoio: 14, corpo: 16, destaque: 17, titulo: 20, grande: 28, ecra: 34 } as const;
export type Letra = keyof typeof LETRA;

/** Durações (ms) e molas: as mesmas de packages/ui/motion.ts, para os componentes lerem de um só sítio. */
export const DURACAO = DUR;
export const MOLA = SPRING;
export const CURVA = { saida: EASE_OUT, ecra: EASE_IN_OUT };

/** Escala de pressão: cartões e linhas 0,97; botões redondos 0,92; linhas compridas 0,985. */
export const PRESSAO = { cartao: 0.97, redondo: 0.92, linha: 0.985 } as const;

/** Opacidade de um controlo desligado. */
export const DESLIGADO = 0.4;

/**
 * Elevação: 0 (nada), 1 (cartão levantado ao arrastar), 2 (botão flutuante, aviso), 3 (diálogo).
 * No Android usa elevation; no iOS e na web, sombra suave e larga, nunca preta e dura.
 */
export function elevacao(theme: Pick<Theme, 'mode'>, nivel: 0 | 1 | 2 | 3): ViewStyle {
  if (nivel === 0) return {};
  const dark = theme.mode === 'dark';
  const raio = [0, 8, 16, 28][nivel];
  const op = (dark ? [0, 0.4, 0.5, 0.6] : [0, 0.08, 0.12, 0.18])[nivel];
  if (Platform.OS === 'android') return { elevation: [0, 2, 6, 12][nivel] };
  return { shadowColor: '#000', shadowOpacity: op, shadowRadius: raio, shadowOffset: { width: 0, height: Math.round(raio / 3) } };
}

/** Espessura de uma linha segundo o traço do tema (nunca abaixo da linha mais fina do ecrã, nunca acima de 2). */
export const linha = (theme: Pick<Theme, 'stroke'>, max = 2) => Math.max(StyleSheet.hairlineWidth, Math.min(theme.stroke, max));
/** Contorno visível de controlos (botões fantasma, chips): pelo menos 1. */
export const contorno = (theme: Pick<Theme, 'stroke'>) => Math.max(1, Math.min(theme.stroke, 2));

/** Espaço da escala ajustado à densidade do tema. */
export const esp = (theme: Pick<Theme, 'sp'>, k: Espaco) => theme.sp(ESPACO[k]);

/**
 * Cores de conteúdo que não é interface e por isso não segue o tema: texto e controlos por cima de vídeo e
 * fotografia, a folha branca de uma página de PDF ou de um correio em HTML, um código QR (tem de ser preto sobre
 * branco para ser lido). Os ecrãs usam estes nomes em vez de escrever as cores.
 */
export const MEDIA = {
  /** Texto e símbolos por cima de vídeo ou fotografia. */
  texto: '#FFFFFF',
  /** Fundo de um leitor de vídeo ou de fotografias. */
  fundo: '#000000',
  /** Véu escuro por baixo de texto sobre imagem. */
  veu: 'rgba(0,0,0,0.45)',
  /** Folha de papel (página de PDF, correio em HTML). */
  papel: '#FFFFFF',
  /** Tinta sobre o papel. */
  tinta: '#111111',
  tintaSuave: '#777777',
  linhaPapel: '#DDDDDD',
  /** Número de página por desenhar, sobre o papel. */
  marcaPapel: '#BBBBBB',
} as const;

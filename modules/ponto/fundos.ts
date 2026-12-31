import type React from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import { requireNativeView, requireOptionalNativeModule } from 'expo';

/*
 * Fundos do FDAIE (PontoFundosModule.kt e Fundos.kt): pinta os planos gerados ao tamanho real do ecrã, faz
 * miniaturas, aplica ao Android com resultado detalhado e aplica fotografias. Só existe na app Android
 * instalada com o módulo registado; noutros casos PontoFundos é null e o NOTHING desenha o fundo no ecrã inicial.
 */

export type FundoNativo = {
  ok: boolean;
  home: boolean | null;
  lock: boolean | null;
  reason: 'permissao' | 'memoria' | 'nao-suportado' | 'bloqueado' | 'imagem' | 'falha' | null;
  manufacturer?: string;
  sdk?: number;
  /** Cópia da imagem final, para o ecrã inicial a desenhar quando o Android não a mostra. */
  uri?: string | null;
  width?: number;
  height?: number;
};

export type FundosInfo = {
  width: number; height: number; supported: boolean; allowed: boolean; live: boolean;
  desiredWidth: number | null; desiredHeight: number | null; hints: boolean; manufacturer: string; sdk: number;
};

type FundosModule = {
  version(): number;
  info(): FundosInfo;
  preview(json: string, width: number): Promise<string>;
  apply(json: string, target: 'home' | 'lock' | 'both'): Promise<FundoNativo>;
  save(json: string): Promise<string | null>;
  applyImage(uri: string, target: 'home' | 'lock' | 'both', dim: number, blur: boolean): Promise<FundoNativo>;
  imageSize(uri: string): { width: number; height: number } | null;
  // Versão 2: fundo animado do FDAIE (fundoanimado/ no Kotlin). Versões antigas não têm estas funções.
  /** Guarda a cena; o fundo animado do Android e a vista do ecrã inicial mudam logo. */
  cenaDefinir?(cena: CenaNativa): boolean;
  cenaLer?(): CenaNativa;
  /** O fundo do Android é agora o fundo animado do FDAIE. */
  animadoActivo?(): boolean;
  /** Abre o ecrã do Android para aplicar o fundo animado (ou a lista de fundos animados). */
  animadoEscolher?(): boolean;
  /** Toque no ecrã inicial do NOTHING, em dp (pageX, pageY). fase: 0 baixar, 1 mover, 2 levantar. */
  cenaToque?(x: number, y: number, fase: number): boolean;
};

export type CenaNativa = {
  tipo: string; fundo: string; fundo2: string; tinta: string; destaque: string;
  densidade: number; velocidade: number; fps: number; toque: boolean;
};

/** Vista nativa da cena (FundoAnimadoView), só com o módulo na versão 2 ou superior. */
export const FundoAnimadoNativo: React.ComponentType<{ activo?: boolean; cena?: CenaNativa | null; style?: StyleProp<ViewStyle>; pointerEvents?: 'none' }> | null = (() => {
  if (Platform.OS !== 'android') return null;
  try {
    const m = requireOptionalNativeModule<FundosModule>('PontoFundos');
    if (!m || typeof m.version !== 'function' || m.version() < 2) return null;
    return requireNativeView('PontoFundos', 'FundoAnimadoView');
  } catch {
    return null;
  }
})();

export const PontoFundos: FundosModule | null = Platform.OS === 'android' ? requireOptionalNativeModule<FundosModule>('PontoFundos') : null;

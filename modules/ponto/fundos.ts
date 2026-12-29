import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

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
};

export const PontoFundos: FundosModule | null = Platform.OS === 'android' ? requireOptionalNativeModule<FundosModule>('PontoFundos') : null;

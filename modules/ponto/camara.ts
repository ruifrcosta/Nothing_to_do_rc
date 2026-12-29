import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Câmara do NOTHING (CamaraModule.kt e CamaraActivity.kt, CameraX): ecrã próprio de fotografia e vídeo, com
 * câmara da frente e de trás, flash e grelha, em vez da app de câmara do telefone. Só existe na app Android
 * instalada com o módulo e as dependências do CameraX; noutros casos NothingCamara é null.
 */

export type CameraMode = 'foto' | 'video';
export type CameraOptions = { mode?: CameraMode; facing?: 'tras' | 'frente'; grid?: boolean; allowVideo?: boolean; maxSide?: number; quality?: number };
export type CameraResult = { uri: string; kind: CameraMode; width: number; height: number; duration: number };

type CamaraNative = {
  available(): boolean;
  /** Abre o ecrã da câmara e devolve o ficheiro, ou null se a pessoa voltou atrás. Erros: sem-camara, sem-autorizacao. */
  capture(options: CameraOptions): Promise<CameraResult | null>;
};

export const NothingCamara: CamaraNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<CamaraNative>('NothingCamara') : null;

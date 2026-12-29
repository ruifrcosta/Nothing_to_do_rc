import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * PDF nativo do NOTHING (PdfNativoModule.kt): páginas desenhadas pelo PdfRenderer do Android, sem WebView.
 * Texto e palavra-passe só no Android 15 ou seguinte (capabilities). Só existe na app Android instalada com o
 * módulo registado; noutros casos NothingPdf é null e o leitor usa o pdf.js.
 */

export type PdfOpen = { id: string; pages: number; sizes: [number, number][]; text: boolean; paper: string | null };
export type PdfImage = { uri: string; width: number; height: number };
export type PdfCapabilities = { sdk: number; text: boolean; password: boolean; maxPixels: number };

type PdfNative = {
  capabilities(): PdfCapabilities;
  /** Erros com code: password, password-wrong, password-unsupported, open. */
  open(uri: string, password: string | null): Promise<PdfOpen>;
  renderPage(id: string, page: number, width: number): Promise<PdfImage>;
  renderRegion(id: string, page: number, scale: number, x: number, y: number, w: number, h: number): Promise<PdfImage>;
  pageText(id: string, page: number): Promise<string>;
  close(id: string): boolean;
  clearCache(): Promise<boolean>;
};

export const NothingPdf: PdfNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PdfNative>('NothingPdf') : null;

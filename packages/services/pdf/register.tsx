import React from 'react';
import { hasModule, registerModule, type ScreenProps } from '@nothing/core/registry';
import { Card, Screen, T } from '@nothing/ui/componentes';
import { NativePdfViewer, nativePdfAvailable } from './nativeViewer';

/**
 * Leitor de PDF nativo para as apps sem a app PDF (Notas e Tarefas autónomas): módulo interno "pdfnativo", escondido
 * da gaveta, para os documentos abrirem dentro do NOTHING com o PdfRenderer do Android em vez de irem para a app de
 * PDF do telefone. Regista-se uma vez.
 */
function PdfNativoScreen({ params }: ScreenProps) {
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const title = typeof params.title === 'string' && params.title ? params.title : 'Documento';
  return (
    <Screen title={title} scroll={false} padded={false}>
      {nativePdfAvailable() ? <NativePdfViewer uri={uri} /> : <Card><T size={14}>Esta versão do NOTHING ainda não tem o leitor de PDF nativo. Actualize o NOTHING.</T></Card>}
    </Screen>
  );
}

export function registerPdfViewer() {
  if (hasModule('pdfnativo')) return;
  registerModule({
    id: 'pdfnativo',
    en: { title: "Document", tagline: "PDF inside the app" },
    title: 'Documento',
    glyph: 'P',
    tagline: 'PDF dentro da app',
    hidden: true,
    screens: { index: PdfNativoScreen },
    sources: [{ name: 'PdfRenderer do Android', url: 'https://developer.android.com/reference/android/graphics/pdf/PdfRenderer', licence: 'Apache-2.0' }],
  });
}

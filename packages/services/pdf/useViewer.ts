import { useEffect } from 'react';
import { useNav } from '@nothing/core/nav';
import { hasModule } from '@nothing/core/registry';
import { bindPdfViewer, openPdfOutside } from './native';
import { nativePdfAvailable } from './nativeViewer';
import { registerPdfViewer } from './register';

registerPdfViewer();

/**
 * Liga "Abrir PDF" ao visualizador interno (as acções da navegação não mudam, basta uma vez). Numa app autónoma
 * sem a app PDF (Notas, Tarefas), o documento abre no leitor nativo do NOTHING (módulo interno pdfnativo); só numa
 * versão instalada sem esse leitor vai para a app de PDF do telefone.
 */
export function usePdfViewerLink() {
  const { go } = useNav();
  useEffect(() => {
    bindPdfViewer((f) => {
      if (hasModule('pdf')) go('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id });
      else if (hasModule('pdfnativo') && nativePdfAvailable()) go('pdfnativo', 'index', { uri: f.uri, title: f.title });
      else openPdfOutside(f.uri).catch(() => {});
    });
  }, [go]);
}

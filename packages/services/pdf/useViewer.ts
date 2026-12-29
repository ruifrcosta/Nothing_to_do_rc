import { useEffect } from 'react';
import { useNav } from '@nothing/core/nav';
import { hasModule } from '@nothing/core/registry';
import { bindPdfViewer, openPdfOutside } from './native';

/**
 * Liga "Abrir PDF" ao visualizador interno (as acções da navegação não mudam, basta uma vez). Numa app autónoma
 * sem a app PDF (Notas, Tarefas), o documento abre na app de PDF do telefone.
 */
export function usePdfViewerLink() {
  const { go } = useNav();
  useEffect(() => {
    bindPdfViewer((f) => {
      if (hasModule('pdf')) go('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id });
      else openPdfOutside(f.uri).catch(() => {});
    });
  }, [go]);
}

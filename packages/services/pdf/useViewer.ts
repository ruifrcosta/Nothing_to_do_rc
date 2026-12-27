import { useEffect } from 'react';
import { useNav } from '@nothing/core/nav';
import { bindPdfViewer } from './native';

/** Liga "Abrir PDF" ao visualizador interno (as acções da navegação não mudam, basta uma vez). */
export function usePdfViewerLink() {
  const { go } = useNav();
  useEffect(() => { bindPdfViewer((f) => go('pdf', 'ver', { uri: f.uri, title: f.title, id: f.id })); }, [go]);
}

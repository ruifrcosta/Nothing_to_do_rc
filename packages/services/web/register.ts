import { hasModule, registerModule } from '@nothing/core/registry';
import { PageScreen } from './page';
import { VideoScreen } from './video';

/**
 * Visualizador de páginas e vídeos das apps autónomas: abre artigos, ligações e vídeos do YouTube dentro da app,
 * sem precisar do Navegador. Só se regista quando o pacote não traz o navegador.
 */
export function registerWebViewer() {
  if (hasModule('browser') || hasModule('web')) return;
  registerModule({
    id: 'web',
    en: { title: "Page", tagline: "Pages and videos inside the app" },
    title: 'Página',
    glyph: 'W',
    tagline: 'Páginas e vídeos dentro da app',
    hidden: true,
    screens: { index: PageScreen, pagina: PageScreen, video: VideoScreen },
    sources: [{ name: 'Leitor incorporado oficial do YouTube', url: 'https://developers.google.com/youtube/iframe_api_reference', licence: 'Termos de serviço da API do YouTube' }],
  });
}

import { hasModule } from '@nothing/core/registry';

/**
 * Módulo que mostra páginas e vídeos dentro da app (ecrãs 'pagina' e 'video').
 * No launcher e na app Navegador é o próprio navegador ('browser'); nas outras apps autónomas é o visualizador
 * partilhado 'web' (packages/services/web/register.ts), que cada app autónoma regista.
 */
export const viewerModule = (): string => (hasModule('browser') ? 'browser' : 'web');

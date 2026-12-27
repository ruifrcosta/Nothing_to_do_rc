import { PontoStore } from '../../../modules/ponto';
import { aliasLink } from './logic';

/**
 * Ícones próprios das apps do NOTHING (ModuleIcons.kt): quando o NOTHING foi aberto pelo ícone de uma app,
 * devolve a ligação nothingapp://m/<app> e limpa-a, para não reabrir a mesma app ao voltar à frente.
 * Sem dependências de interface: usado pela navegação (src/core/nav.tsx).
 */
export function consumeAliasLink(): string | null {
  try { return aliasLink(PontoStore?.consumeLaunchAlias?.() ?? null); } catch { return null; }
}

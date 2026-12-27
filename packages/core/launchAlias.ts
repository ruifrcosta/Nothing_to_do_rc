import { PontoStore } from '@nothing/native';

/** Só aceita identificadores simples de apps do NOTHING (letras minúsculas e números). */
const ALIAS_LINK = /^[a-z0-9]{1,32}$/;
export const aliasLink = (id: string | null | undefined) => (id && ALIAS_LINK.test(id) ? `nothingapp://m/${id}` : null);

/**
 * Ícones próprios das apps do NOTHING (ModuleIcons.kt): quando o NOTHING foi aberto pelo ícone de uma app,
 * devolve a ligação nothingapp://m/<app> e limpa-a, para não reabrir a mesma app ao voltar à frente.
 * Sem dependências de interface: usado pela navegação (src/core/nav.tsx).
 */
export function consumeAliasLink(): string | null {
  try { return aliasLink(PontoStore?.consumeLaunchAlias?.() ?? null); } catch { return null; }
}

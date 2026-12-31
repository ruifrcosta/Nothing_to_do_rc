import { PontoMail, mailErrorMessage } from '@nothing/native/mail';
import { patchItem, refreshInboxes, ROLE_LABEL, type Item } from './store';
import { alerta } from '@nothing/ui/componentes';

export type MailAction = 'archive' | 'delete' | 'seen' | 'unseen' | 'flag' | 'unflag';

/**
 * Faz uma acção numa mensagem: a lista muda logo (optimista) e, se o servidor recusar,
 * volta ao estado verdadeiro e diz porquê. Devolve true se correu bem.
 */
export async function runAction(item: Item, kind: MailAction, local?: (patch: Partial<Item> | null) => void): Promise<boolean> {
  if (!PontoMail) return false;
  const patch: Partial<Item> | null = kind === 'seen' ? { seen: true } : kind === 'unseen' ? { seen: false } : kind === 'flag' ? { flagged: true } : kind === 'unflag' ? { flagged: false } : null;
  patchItem(item.key, patch);
  local?.(patch);
  try {
    const uids = [item.uid];
    if (kind === 'archive') await PontoMail.archive(item.accountId, item.folder, uids);
    else if (kind === 'delete') await PontoMail.delete(item.accountId, item.folder, uids);
    else if (kind === 'seen' || kind === 'unseen') await PontoMail.markSeen(item.accountId, item.folder, uids, kind === 'seen');
    else await PontoMail.flag(item.accountId, item.folder, uids, kind === 'flag');
    return true;
  } catch (e) {
    alerta('Não foi possível concluir', mailErrorMessage(e));
    // Repõe a verdade do servidor.
    refreshInboxes({ only: item.accountId });
    local?.({ ...item });
    return false;
  }
}

/** Opções do toque longo numa mensagem. */
export function actionOptions(item: Item, opts: { canArchive?: boolean; trashLabel?: string } = {}): { kind: MailAction; label: string; destructive?: boolean }[] {
  return [
    { kind: item.seen ? 'unseen' : 'seen', label: item.seen ? 'Marcar como não lida' : 'Marcar como lida' },
    { kind: item.flagged ? 'unflag' : 'flag', label: item.flagged ? 'Retirar sinal' : 'Sinalizar' },
    ...(opts.canArchive === false ? [] : [{ kind: 'archive' as const, label: 'Arquivar' }]),
    { kind: 'delete', label: opts.trashLabel ?? 'Apagar', destructive: true },
  ];
}

export const folderLabel = (role: string, name: string) => ROLE_LABEL[role] ?? name;

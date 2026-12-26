import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Correio NOTHING: IMAP e SMTP no Android (MailModule.kt). As palavras-passe ficam cifradas no
 * Android Keystore; o JavaScript só conhece o identificador, o endereço e o nome de cada conta.
 */

export type MailSecurity = 'ssl' | 'starttls' | 'none';

export type MailConfig = {
  id?: string;
  email: string;
  name: string;
  username?: string;
  provider: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: MailSecurity;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: MailSecurity;
};

export type MailAccountInfo = {
  id: string; email: string; name: string; provider: string; username?: string;
  imapHost: string; imapPort?: number; imapSecurity?: MailSecurity;
  smtpHost: string; smtpPort?: number; smtpSecurity?: MailSecurity;
  hasPassword?: boolean;
};
export type MailPerson = { name: string; address: string };
export type MailFolder = { path: string; name: string; role: '' | 'inbox' | 'sent' | 'drafts' | 'trash' | 'junk' | 'archive' | 'all' | 'flagged'; unread: number; separator: string };
export type MailHeader = {
  uid: number;
  from: MailPerson | null;
  to: MailPerson[];
  subject: string;
  date: number;
  seen: boolean;
  flagged: boolean;
  answered: boolean;
  hasAttachments: boolean;
};
export type MailPage = { total: number; unread: number; items: MailHeader[] };
export type MailAttachment = { index: number; name: string; size: number; mime: string };
export type MailMessage = {
  uid: number;
  subject: string;
  from: MailPerson | null;
  replyTo: MailPerson[];
  to: MailPerson[];
  cc: MailPerson[];
  date: number;
  flagged: boolean;
  html: string | null;
  text: string | null;
  hasRemote: boolean;
  attachments: MailAttachment[];
  messageId: string | null;
  references: string | null;
};
export type MailOutgoing = { to: string; cc?: string; bcc?: string; subject: string; body: string; html?: string; inReplyTo?: string; references?: string };

export type MailNative = {
  available(): boolean;
  listAccounts(): Promise<MailAccountInfo[]>;
  testAccount(config: MailConfig, password: string): Promise<{ ok: boolean; inbox: number }>;
  saveAccount(config: MailConfig, password: string): Promise<MailAccountInfo>;
  updatePassword(id: string, password: string): Promise<boolean>;
  removeAccount(id: string): Promise<boolean>;
  listFolders(id: string): Promise<MailFolder[]>;
  listMessages(id: string, folder: string, page: number, pageSize: number): Promise<MailPage>;
  getMessage(id: string, folder: string, uid: number): Promise<MailMessage>;
  send(id: string, message: MailOutgoing): Promise<{ messageId: string | null; savedToSent: boolean }>;
  markSeen(id: string, folder: string, uids: number[], seen: boolean): Promise<boolean>;
  flag(id: string, folder: string, uids: number[], flagged: boolean): Promise<boolean>;
  move(id: string, folder: string, uids: number[], target: string): Promise<boolean>;
  /** Move para o arquivo (ou "Todo o correio" no Gmail). Devolve a pasta de destino. */
  archive(id: string, folder: string, uids: number[]): Promise<string>;
  /** Move para o lixo; se já estiver no lixo, apaga de vez. Devolve a pasta de destino ou "apagada". */
  delete(id: string, folder: string, uids: number[]): Promise<string>;
  saveAttachment(id: string, folder: string, uid: number, index: number): Promise<{ uri: string; name: string; mime: string; place: string }>;
  openFile(uri: string, mime: string): Promise<boolean>;
  copyText(text: string): Promise<boolean>;
};

export const PontoMail: MailNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<MailNative>('PontoMail') : null;

/** Mensagem de erro para mostrar: as do módulo já vêm em português; as restantes ficam genéricas. */
export function mailErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  // O Expo pode juntar um prefixo técnico; fica só a última linha, que é a nossa.
  const last = raw.split('\n').map((l) => l.replace(/^.*Caused by:\s*/, '').trim()).filter(Boolean).pop() ?? '';
  if (/[ãõçáéíóúâêô]/i.test(last) || /^(O |A |Não |Esta |Escreva |Falta |Há )/.test(last)) return last;
  return 'O correio não respondeu. Confirme a ligação à Internet e tente de novo.';
}

/** Copia texto para a área de transferência, se o módulo nativo existir. */
export async function copyText(text: string): Promise<boolean> {
  if (!PontoMail) return false;
  try { return await PontoMail.copyText(text); } catch { return false; }
}

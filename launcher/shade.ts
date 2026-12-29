import { Ponto, PontoStore, PontoSystem } from '@nothing/native';
import { shade } from '@nothing/native/centro';
import { expandStatusBar } from '@nothing/core/appShortcuts';
import { load, save } from '@nothing/core/storage';
import { centralPrefsNow, setCentralPrefs } from '@nothing/services/central';

/*
 * Painel do telefone a partir do ecrã inicial, como nos ecrãs iniciais da Samsung e do Pixel:
 * puxar para baixo abre o painel de notificações do Android; com dois dedos, as definições rápidas.
 *
 * Ordem das tentativas:
 * 0. com o centro do NOTHING ligado (modules/ponto/centro.ts), abre esse centro, com o tema do NOTHING;
 * 1. StatusBarManager do Android (PontoSystem, SystemTheme.kt), com a permissão normal EXPAND_STATUS_BAR;
 * 2. a mesma chamada na versão anterior da ponte (PontoExtra.expandStatusBar), só para as notificações;
 * 3. a acção do controlo do telefone (Acessibilidade), se a pessoa o ligou.
 * Se nada disto funcionar, quem chama usa a Central do NOTHING.
 */

const safe = <T,>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };
const controlOn = () => safe(() => typeof Ponto?.isControlEnabled === 'function' && !!Ponto.isControlEnabled(), false);
const accessibility = (name: 'notifications' | 'quick_settings') =>
  controlOn() && safe(() => Ponto?.globalAction(name) === 'ok', false);

/** Há alguma forma de abrir o painel do telefone nesta instalação. */
export function systemShadeSupported(): boolean {
  return shade.available()
    || typeof PontoSystem?.expandNotificationsPanel === 'function'
    || typeof (Ponto as any)?.expandStatusBar === 'function'
    || typeof Ponto?.globalAction === 'function';
}

/** Abre o painel de notificações do telefone. false se o sistema não deixou. */
export function openNotificationShade(): boolean {
  if (safe(() => shade.open(), false)) return true;
  if (safe(() => !!PontoSystem?.expandNotificationsPanel?.(), false)) return true;
  if (expandStatusBar()) return true;
  return accessibility('notifications');
}

/** Abre as definições rápidas do telefone; sem forma directa, abre as notificações (um segundo gesto abre o resto). */
export function openQuickSettings(): boolean {
  if (safe(() => shade.open(), false)) return true;
  if (safe(() => !!PontoSystem?.expandQuickSettingsPanel?.(), false)) return true;
  if (accessibility('quick_settings')) return true;
  return openNotificationShade();
}

/** O que abre um gesto para baixo no ecrã inicial: com dois dedos ou mais, as definições rápidas. Função pura. */
export function shadeFor(touches: number): 'notificacoes' | 'definicoes' {
  return touches >= 2 ? 'definicoes' : 'notificacoes';
}

/** O gesto para baixo no ecrã inicial usa o painel do telefone (preferência em Definições, Notificações). */
export function pullOpensSystem(): boolean {
  return centralPrefsNow().pull === 'sistema';
}

const MIGRATION_KEY = 'shade:migrado:v1';

/**
 * Passagem única para o painel do telefone: o puxar para baixo passa a abrir o painel do Android, a faixa do
 * topo dentro das apps deixa de abrir a Central do NOTHING e a pega por cima das outras apps é desligada.
 * Quem quiser a Central do NOTHING volta a escolhê-la em Definições, Notificações e atalhos.
 */
export async function migrateToSystemShade(): Promise<boolean> {
  if (await load<boolean>(MIGRATION_KEY, false)) return false;
  if (systemShadeSupported()) setCentralPrefs({ pull: 'sistema', edge: false });
  safe(() => { if (PontoStore?.panelHandleEnabled?.()) PontoStore.setPanelHandle?.(false); }, undefined);
  await save(MIGRATION_KEY, true);
  return true;
}

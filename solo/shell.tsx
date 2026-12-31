/**
 * Moldura de uma app NOTHING autónoma (NOTHING_APP=<nome>). O metro.config.js põe este ficheiro no lugar de
 * launcher/shell.ts: a app leva só a sua própria app (nothing-solo-app, apps/<nome>), o visualizador de páginas
 * partilhado e as Definições próprias. Nada do launcher entra no pacote (scripts/verificar-autonomas.mjs verifica).
 */
import React from 'react';
import 'nothing-solo-app';
import { getModule } from '@nothing/core/registry';
import { registerWebViewer } from '@nothing/services/web/register';
import { MiniPlayer as SharedMiniPlayer } from '@nothing/services/media/miniPlayer';
import { SoloSettings } from '@nothing/services/solo/settings';
import { MissingScreen, SoloHome } from '@nothing/services/solo/missing';

// Depois de a app se registar: o Navegador já traz os ecrãs de página e vídeo; as outras apps usam o visualizador partilhado.
registerWebViewer();

const Nothing = () => null;

/** Camadas do launcher que não existem numa app autónoma. */
export const DiagLayer = Nothing;
export const Recents = Nothing;
export const ApiBridge = Nothing;
export const ProfileVeil = Nothing;
export const AgentHost = Nothing;
export const FundoNoInicio = Nothing;
/** A app autónoma não tem ecrã inicial nem fundo próprio. */
export const fundoDesenhadoPeloNothing = (_wall: unknown) => false;
export const CentralEdge = Nothing;
export const CentralHost = Nothing;
export const setLockDark = (_dark: boolean) => {};
export const watchSystem = () => {};
export const MiniPlayer = () => <SharedMiniPlayer />;

/** Ecrãs da app autónoma: os da sua app, as Definições próprias e, para qualquer outro destino, um aviso. */
export function resolveScreen(moduleId: string | null, screen: string): React.ComponentType<any> {
  if (moduleId === null) return screen === 'settings' ? SoloSettings : SoloHome;
  return getModule(moduleId)?.screens[screen] ?? MissingScreen;
}

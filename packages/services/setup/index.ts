/*
 * Configuração inicial e Estado das autorizações, partilhados pelo launcher e pelas apps autónomas.
 * logic.ts: regras puras (passos, ordem, estado, o que cada app precisa). native.ts: leitura do telefone e
 * abertura dos ecrãs das definições. store.ts: memória e pedidos para abrir o assistente. ui.tsx: ecrãs.
 */
export { ITEMS, type SetupId, type ItemState } from './logic';
export { registerSetupProvider, type SetupContext, type SetupProvider } from './native';
export { openSetup, refreshSetup, useSetup, useSetupItem } from './store';
export { ConfigureButton, NeedsSetup, SetupBanner, SetupHost, SetupStatusSection, SetupWizard } from './ui';

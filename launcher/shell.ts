/**
 * Peças do launcher que a moldura (App.tsx) usa: as apps incluídas, o ecrã inicial e as camadas por cima.
 * Numa compilação autónoma (NOTHING_APP=<nome>) o metro.config.js troca este ficheiro por solo/shell.tsx,
 * para a app autónoma levar só a sua app e os pacotes partilhados, sem nada do launcher.
 */
import './apps';
import './setupProviders';

export { DiagLayer } from './diagUi';
export { Recents } from './recents';
export { MiniPlayer, resolveScreen } from './screens';
export { setLockDark, watchSystem } from './system';
export { ApiBridge } from './apps/assistant';
export { ProfileVeil } from './home/profiles';
// O fundo desenhado pelo próprio ecrã inicial fica na moldura, por baixo das camadas: não anima com o início.
export { FundoNoInicio, fundoDesenhadoPeloNothing } from './home/fundosUi';
export { AgentHost } from './home/barra';
export { CentralEdge, CentralHost } from '@nothing/services/central';

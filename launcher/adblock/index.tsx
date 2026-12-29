// O ecrã do bloqueio de anúncios vive em @nothing/services/adblock/module, partilhado com a app autónoma Navegador.
import { AdBlockPanel, registerAdblock } from '@nothing/services/adblock/module';

registerAdblock();
export { AdBlockPanel };

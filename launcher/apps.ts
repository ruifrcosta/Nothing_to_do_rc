// Apps que o launcher inclui. Cada app NOTHING é um pacote em apps/<nome> (com versão própria) e regista-se
// com registerModule({...}) ao ser importada. O FDAIE (assistant) e o Ponto fazem parte do próprio launcher.
// Para acrescentar uma app: ver docs/ARQUITECTURA.md, secção Acrescentar uma app.
import './apps/assistant';
import '@nothing/app-musica';
import '@nothing/app-radio';
import '@nothing/app-streaming';
import '@nothing/app-leitura';
import '@nothing/app-biblia';
import '@nothing/app-mapas';
import '@nothing/app-noticias';
import '@nothing/app-motivacao';
import '@nothing/app-chat';
import '@nothing/app-catalogo';
import './apps/ponto';
import './adblock';
import './dados';
import './agentes';
import './gerador';
import '@nothing/app-navegador';
import '@nothing/app-agenda';
import '@nothing/app-correio';
import '@nothing/app-tarefas';
import '@nothing/app-notas';
import '@nothing/app-carteira';
import '@nothing/app-pdf';
import '@nothing/app-som';
import '@nothing/app-anime';
import '@nothing/app-store';
import '@nothing/app-saude';
import '@nothing/app-treino';
import '@nothing/app-estudo';
import '@nothing/app-relogio';
import '@nothing/app-ficheiros';
import '@nothing/app-familia';
import '@nothing/app-academia';

// Na versão da Play Store a NOTHING Store fica escondida: a Google não permite instalar apps de outras fontes.
import { CANAL } from '@nothing/core/solo';
import { getModule } from '@nothing/core/registry';
if (CANAL === 'play') { const st = getModule('store'); if (st) st.hidden = true; }

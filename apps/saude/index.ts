// A família Saúde regista no NOTHING: Saúde (que abre no Saúde Hoje), Jejum, Bem-estar, Treino e Calorias.
import { getModule } from '@nothing/core/registry';
import './health';
import './fasting';
import './wellbeing';
import './workout';
import './calorias';
import { HUB_SCREENS, HubCard } from './hub';
import './watchSync';
import './tools';

// Saúde Hoje é a entrada da Saúde no launcher: o ecrã inicial da Saúde passa a ser o do Saúde Hoje e o resumo
// anterior (passos, relógio, visão 360) fica em 'resumo'. Na app autónoma, 'health-today' é o primeiro módulo.
const health = getModule('health');
if (health && health.screens.index !== HUB_SCREENS.index) {
  health.screens = { ...health.screens, resumo: health.screens.index, ...HUB_SCREENS };
  health.tagline = 'Saúde Hoje: jejum, treino, bem-estar e calorias num só dia';
  if (!health.HomeCard) health.HomeCard = HubCard;
}

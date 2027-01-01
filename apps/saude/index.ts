// A família Saúde regista no FDAIE: Saúde (que abre no Saúde Hoje), Jejum, Bem-estar e Calorias.
// O Treino passou a app própria (apps/treino); a Saúde lê-o pela ponte de packages/services/treino/ponte.ts.
import { getModule } from '@nothing/core/registry';
import './health';
import './fasting';
import './wellbeing';
import './calorias';
import { HUB_SCREENS, HubCard } from './hub';
import './watchSync';
import './tools';
import { registerBodySafety, registerHealthWriter } from '@nothing/services/treino/ponte';
import { hcWriteWeight, hcWriteWorkout } from './health/connect';
import { bodyDataAllowed } from './hub/metrics';

// O Treino escreve treinos e peso no Health Connect através da Saúde, e pergunta-lhe se os números do corpo podem
// aparecer (não aparecem com a perturbação do comportamento alimentar marcada no Jejum).
registerHealthWriter({ writeWorkout: (start, end, title) => hcWriteWorkout(start, end, title), writeWeight: (kg) => hcWriteWeight(kg) });
registerBodySafety(bodyDataAllowed);

// Saúde Hoje é a entrada da Saúde no launcher: o ecrã inicial da Saúde passa a ser o do Saúde Hoje e o resumo
// anterior (passos, relógio, visão 360) fica em 'resumo'. Na app autónoma, 'health-today' é o primeiro módulo.
const health = getModule('health');
if (health && health.screens.index !== HUB_SCREENS.index) {
  health.screens = { ...health.screens, resumo: health.screens.index, ...HUB_SCREENS };
  health.tagline = 'Saúde Hoje: jejum, treino, bem-estar e calorias num só dia';
  health.en = { ...health.en, tagline: 'Health Today: fasting, workouts, wellbeing and calories in one day' };
  if (!health.HomeCard) health.HomeCard = HubCard;
}

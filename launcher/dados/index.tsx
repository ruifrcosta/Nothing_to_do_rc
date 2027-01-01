import { registerModule } from '@nothing/core/registry';
import { registerAppMetrics } from '@nothing/services/dados/fontes';
import { startAppHealth } from '@nothing/services/dados/saude-app';
import { DadosScreen } from './DadosScreen';
import { MetricaScreen } from './MetricaScreen';
import { SistemaScreen } from './SistemaScreen';
import { SobreScreen } from './SobreScreen';

/*
 * Dados: a camada de ciência de dados do NOTHING, dentro do launcher (precisa de ler as métricas de
 * todas as apps). Regista as métricas do próprio NOTHING e liga a auto-análise da app.
 */

registerAppMetrics();
startAppHealth();

registerModule({
  id: 'dados',
  en: { title: "Data", tagline: "Readings, forecasts and the state of the app, worked out on the phone" },
  title: 'Dados',
  glyph: 'D',
  tagline: 'Leituras, previsões e o estado da app, calculados no telefone',
  order: 12,
  screens: { index: DadosScreen, metrica: MetricaScreen, sistema: SistemaScreen, sobre: SobreScreen },
  sources: [
    { name: 'Modelos estatísticos do NOTHING', url: 'https://github.com/ruifrcosta/Nothing_to_do_rc/blob/main/packages/services/dados/models.ts', licence: 'MIT, código do NOTHING' },
  ],
});

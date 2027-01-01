import { registerModule } from '@nothing/core/registry';
import { registerApiTools } from '@nothing/services/agente/apiTools';
import { AgentesScreen } from './AgentesScreen';
import { registerFdaieTools } from './tools';

/*
 * Agentes: o ecrã para ligar e desligar os agentes automáticos do FDAIE, ver as últimas execuções e mudar o
 * interruptor "Agente pode agir". Faz parte do launcher (precisa do FDAIE e do modelo no telefone).
 */

registerApiTools();
registerFdaieTools();

registerModule({
  id: 'agentes',
  en: { title: "Agents", tagline: "The FDAIE agent: what it can do, automatic agents and the log" },
  title: 'Agentes',
  glyph: 'A',
  tagline: 'O agente do FDAIE: o que pode fazer, agentes automáticos e registo',
  order: 13,
  screens: { index: AgentesScreen },
  sources: [
    { name: 'Agente do FDAIE, no telefone', url: 'https://github.com/ruifrcosta/Nothing_to_do_rc/blob/main/docs/AGENTE.md', licence: 'MIT, código do NOTHING' },
  ],
});

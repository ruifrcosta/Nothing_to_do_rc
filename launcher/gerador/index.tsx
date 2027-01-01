import { registerModule } from '@nothing/core/registry';
import { BibliotecaScreen } from './BibliotecaScreen';
import { PainelScreen } from './PainelScreen';
import { registarFerramentasGerador, observarExecucoes } from './ferramentas';
import { definirJuntarAoInicio, registarWidgetsGerados } from './inicio';

/*
 * Ecrã por pedido: a pessoa descreve o que quer ver e o NOTHING monta um widget ou um painel com os seus dados e
 * acções, no telefone. Faz parte do launcher (usa o ecrã inicial, o agente e o modelo local).
 * Lógica pura em packages/services/gerador; documento em docs/ecossistema/ECRA-POR-PEDIDO.md.
 */

registarFerramentasGerador();
registarWidgetsGerados();
observarExecucoes();

// Pôr no ecrã inicial: junta à primeira página, no primeiro espaço livre, com a especificação na instância.
// Carregado só quando é preciso (o motor das páginas é pesado). O ecrã inicial pode substituir esta função para
// usar a página que está à vista.
definirJuntarAoInicio(async (tipo, opts, t) => {
  const { addWidget } = await import('../home/widgets');
  await addWidget(tipo, 0, [t.w, t.h], opts);
  return true;
});

registerModule({
  id: 'gerador',
  en: { title: "Screen on request", tagline: "Widgets and panels made from what you ask for, with your data" },
  title: 'Ecrã por pedido',
  glyph: 'G',
  tagline: 'Widgets e painéis feitos a partir do que pede, com os seus dados',
  order: 14,
  screens: { index: BibliotecaScreen, painel: PainelScreen },
  sources: [
    { name: 'Ecrã por pedido, no telefone', url: 'https://github.com/ruifrcosta/Nothing_to_do_rc/blob/main/docs/ecossistema/ECRA-POR-PEDIDO.md', licence: 'MIT, código do NOTHING' },
  ],
});

export { GeneratedWidget } from './GeneratedWidget';
export { CriarSheet } from './CriarSheet';
export { definirJuntarAoInicio, porNoInicio, registarWidgetsGerados, TIPO as TIPO_WIDGET_GERADO } from './inicio';

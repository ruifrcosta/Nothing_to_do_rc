// Família: app do FDAIE para a família, com consentimento de cada membro (docs/FAMILIA.md).
// Localização, bateria, lugares, "cheguei bem" e SOS para todos; tempo de ecrã, limites, hora de deitar, filtro
// e pedidos de autorização para crianças. Tudo aceite no telefone de cada pessoa e cifrado ponta a ponta.
import React from 'react';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { Card, T } from '@nothing/ui/componentes';
import { efectivo } from '@nothing/services/familia/consentimento';
import { arrancar, familiaActual, meusConsentimentos, useFamilia } from '@nothing/services/familia/familia';
import { InicioScreen } from './inicio';
import { ConvidarScreen, EntrarScreen } from './convites';
import { MembroScreen } from './membro';
import { PartilhaScreen } from './partilha';
import { RegrasScreen } from './regras';
import { LugarScreen, LugaresScreen } from './lugares';
import { PedidosScreen } from './pedidos';
import { MapaScreen } from './mapa';
import { DefinicoesScreen } from './definicoes';
import { haQuanto } from './comum';
import './tools';

void arrancar();

/** Cartão do ecrã inicial: só aparece a quem tem família; diz se há SOS, pedidos ou o que está a partilhar. */
function FamiliaCard() {
  const est = useFamilia();
  const { go } = useNav();
  const f = familiaActual();
  if (!est.pronto || !f || !est.conta) return null;
  const d = est.dados[f.id];
  const sos = d?.sos.filter((x) => x.de !== est.conta!.id && Date.now() - x.t < 6 * 3600_000).pop();
  const nome = (id: string) => f.membros.find((m) => m.userId === id)?.nome ?? 'Alguém';
  const pendentes = meusConsentimentos(f.id).filter((c) => efectivo(c) === 'pedido').length;
  const pedidos = (d?.pedidos ?? []).filter((p) => p.aprovado === null && p.de !== est.conta!.id).length;
  const partilho = meusConsentimentos(f.id).filter((c) => efectivo(c) === 'aceite').length;
  const linha = sos ? `SOS de ${nome(sos.de)} ${haQuanto(sos.t)}`
    : pendentes ? 'Tem pedidos de partilha à espera'
    : pedidos ? `${pedidos} ${pedidos === 1 ? 'pedido' : 'pedidos'} para decidir`
    : partilho ? `A partilhar ${partilho === 1 ? '1 coisa' : `${partilho} coisas`} com a família`
    : 'Não está a partilhar nada';
  return (
    <Card onPress={() => go('family')} tone={sos ? 'accent' : 'card'} accessibilityLabel={`Família. ${linha}`}>
      <T weight="700">{d?.nome ?? 'Família'}</T>
      <T size={14} muted={!sos} style={{ marginTop: 4 }}>{linha}</T>
    </Card>
  );
}

registerModule({
  id: 'family',
  en: { title: "Family", tagline: "Together, with everyone's agreement" },
  title: 'Família',
  glyph: 'F',
  tagline: 'Juntos, com o acordo de todos',
  order: 12,
  screens: {
    index: InicioScreen,
    join: EntrarScreen,
    convidar: ConvidarScreen,
    membro: MembroScreen,
    partilha: PartilhaScreen,
    regras: RegrasScreen,
    lugares: LugaresScreen,
    lugar: LugarScreen,
    pedidos: PedidosScreen,
    mapa: MapaScreen,
    definicoes: DefinicoesScreen,
  },
  HomeCard: FamiliaCard,
  sources: [
    { name: 'Neon (projecto FDAIE)', url: 'https://neon.com/', licence: 'Contas e envelopes cifrados; o servidor não vê o conteúdo' },
    { name: 'TweetNaCl', url: 'https://tweetnacl.js.org/', licence: 'Domínio público (Unlicense)' },
    { name: 'StevenBlack hosts, só conteúdo para adultos', url: 'https://github.com/StevenBlack/hosts', licence: 'MIT; filtro de conteúdo descarregado no telefone' },
    { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/', licence: 'ODbL; mapa completo quando não há a app Mapas' },
  ],
});

/* Folhas dos Mapas: camadas e privacidade, relatar um problema na estrada e detalhe de um relato. */
import React from 'react';
import { View } from 'react-native';
import { Button, ESPACO, Row, Segmented, Sheet, SwitchRow, T, alerta, aviso, tap } from '@nothing/ui/componentes';
import { FONTES_SATELITE, RELEVO, SATELITE_EOX, SATELITE_GIBS, VECTOR, atribuicoes } from '@nothing/services/mapas/fontes';
import { TIPOS_RELATO, activo, novoRelato, votar, type Relato, type TipoRelato } from '@nothing/services/mapas/multidao';
import type { LatLon } from '@nothing/services/mapas/geo';
import { desligarPartilha, mudarPrefs, pendentes, prefs, relatos, type Prefs } from '../estado';
import { enviarRelato, temServidor, votarRelato } from '../multidaoRede';

export function FolhaCamadas({ visible, onClose, onOffline }: { visible: boolean; onClose: () => void; onOffline: () => void }) {
  const p = prefs.usar();
  const espera = pendentes.usar();
  const visiveis = [VECTOR, ...(p.satelite === 'gibs' ? [SATELITE_GIBS] : p.satelite === 'eox' ? [SATELITE_EOX] : []), ...(p.relevo ? [RELEVO] : [])];
  const partilha = (v: boolean) => {
    if (!v) { desligarPartilha(); aviso('Partilha desligada. As amostras por enviar foram apagadas.'); return; }
    alerta('Partilhar a velocidade sem identidade?', 'Durante a navegação, o telefone guarda a velocidade por troço de estrada e hora, sem conta, sem aparelho e sem o percurso. Os primeiros e os últimos 300 m de cada viagem ficam de fora. Um troço só aparece no trânsito com pelo menos 5 pessoas. Pode desligar quando quiser.', [
      { text: 'Agora não', style: 'cancel' },
      { text: 'Partilhar', onPress: () => { mudarPrefs({ partilharVelocidade: true }); tap('success'); } },
    ]);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Camadas do mapa">
      <View style={{ gap: ESPACO.m }}>
        <Segmented label="Imagem de satélite" options={[['nenhum', 'Mapa'], ['gibs', 'Satélite NASA'], ['eox', 'Satélite 10 m']]} value={p.satelite} onChange={(v) => mudarPrefs({ satelite: v as Prefs['satelite'] })} />
        <T size="nota" muted>
          {p.satelite === 'gibs' ? 'Blue Marble da NASA: todo o planeta sem nuvens, 500 m por píxel. Ao aproximar, a imagem fica desfocada; os nomes e as ruas continuam nítidos.'
            : p.satelite === 'eox' ? 'Sentinel-2 da EOX: cerca de 10 m por píxel. Licença CC BY-NC-SA 4.0, só para uso não comercial.'
              : 'Mapa vectorial: nítido em qualquer nível. Não há imagem aérea aberta com o pormenor das casas para Angola.'}
        </T>
        <SwitchRow title="Relevo" subtitle="Sombreado das montanhas e vales" value={p.relevo} onValueChange={(v) => mudarPrefs({ relevo: v })} />
        <SwitchRow title="Relatos no mapa" subtitle="Acidentes, obras, buracos e outros avisos" value={p.relatosNoMapa} onValueChange={(v) => mudarPrefs({ relatosNoMapa: v })} />
        <SwitchRow title="Partilhar a velocidade sem identidade" subtitle={p.partilharVelocidade ? `Ligado. ${espera.length} amostras à espera de envio${temServidor() ? '' : ' (o servidor ainda não está ligado)'}` : 'Desligado. Ajuda a calcular o trânsito de todos'} value={p.partilharVelocidade} onValueChange={partilha} />
        <Row title="Mapas sem rede" subtitle="Descarregar Luanda, outras cidades ou a zona visível" onPress={() => { onClose(); onOffline(); }} />
        <T size="legenda" muted>{atribuicoes(visiveis)}</T>
        {FONTES_SATELITE.length > 0 && <T size="legenda" muted>Pormenor máximo: o mapa amplia até ao nível 24 (cerca de 1 cm por píxel) mas os dados abertos vão até ao nível 14 nas linhas e até 10 m por píxel nas imagens. O indicador no topo diz quando está a ver o último nível ampliado.</T>}
      </View>
    </Sheet>
  );
}

const NOTA_RELATO: Record<TipoRelato, string> = {
  acidente: 'Dura 2 horas', parado: 'Dura 1 hora', obra: 'Dura 14 dias', buraco: 'Dura 30 dias', inundacao: 'Dura 12 horas', controlo: 'Dura 1 hora', perigo: 'Dura 3 horas',
};

export function FolhaRelatar({ ponto, onClose }: { ponto: LatLon | null; onClose: () => void }) {
  const escolher = async (tipo: TipoRelato) => {
    if (!ponto) return;
    const local = novoRelato(tipo, ponto);
    const id = await enviarRelato(tipo, ponto.lat, ponto.lon).catch(() => null);
    relatos.escrever([{ ...local, id: id ?? local.id }, ...(await relatos.ler())].filter((r) => activo(r)).slice(0, 300));
    tap('success');
    aviso(id ? 'Relato enviado. Obrigado.' : 'Relato guardado no telefone.');
    onClose();
  };
  return (
    <Sheet visible={!!ponto} onClose={onClose} title="O que se passa aqui?" subtitle="Só o tipo, a posição arredondada a 10 m e a hora. Sem o seu nome.">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: ESPACO.s }}>
        {TIPOS_RELATO.map((t) => <Button key={t.id} kind="ghost" label={t.nome} onPress={() => escolher(t.id)} accessibilityHint={NOTA_RELATO[t.id]} />)}
      </View>
    </Sheet>
  );
}

export function FolhaRelato({ relato, onClose }: { relato: Relato | null; onClose: () => void }) {
  const nome = relato ? TIPOS_RELATO.find((t) => t.id === relato.tipo)?.nome ?? 'Aviso' : '';
  const responder = async (sim: boolean) => {
    if (!relato) return;
    votarRelato(relato.id, sim).catch(() => {});
    const lista = await relatos.ler();
    relatos.escrever(lista.map((r) => (r.id === relato.id ? votar(r, sim) : r)).filter((r) => activo(r)));
    tap('select');
    aviso(sim ? 'Obrigado por confirmar' : 'Obrigado. O aviso sai com mais respostas iguais');
    onClose();
  };
  const min = relato ? Math.max(1, Math.round((Date.now() - relato.criado) / 60000)) : 0;
  return (
    <Sheet visible={!!relato} onClose={onClose} title={nome} subtitle={relato ? `Relatado há ${min < 60 ? `${min} min` : `${Math.round(min / 60)} h`}, ${relato.sim} ${relato.sim === 1 ? 'confirmação' : 'confirmações'}` : undefined}>
      <View style={{ flexDirection: 'row', gap: ESPACO.s }}>
        <Button label="Ainda está" onPress={() => responder(true)} />
        <Button kind="ghost" label="Já não está" onPress={() => responder(false)} />
      </View>
    </Sheet>
  );
}

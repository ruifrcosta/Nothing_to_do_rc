/* Folhas dos Mapas: camadas e privacidade, relatar um problema na estrada e detalhe de um relato. */
import React from 'react';
import { View } from 'react-native';
import { Button, ESPACO, Row, Segmented, Sheet, SwitchRow, T, alerta, aviso, tap } from '@nothing/ui/componentes';
import { FONTES_SATELITE, RELEVO, SATELITE_EOX, SATELITE_GIBS, VECTOR, atribuicoes } from '@nothing/services/mapas/fontes';
import { TIPOS_RELATO, activo, novoRelato, votar, type Relato, type TipoRelato } from '@nothing/services/mapas/multidao';
import type { LatLon } from '@nothing/services/mapas/geo';
import { desligarPartilha, mudarPrefs, pendentes, prefs, relatos, type Prefs } from '../estado';
import { enviarRelato, temServidor, votarRelato } from '../multidaoRede';
import { tMapas } from '../i18n';

export function FolhaCamadas({ visible, onClose, onOffline }: { visible: boolean; onClose: () => void; onOffline: () => void }) {
  const p = prefs.usar();
  const espera = pendentes.usar();
  const visiveis = [VECTOR, ...(p.satelite === 'gibs' ? [SATELITE_GIBS] : p.satelite === 'eox' ? [SATELITE_EOX] : []), ...(p.relevo ? [RELEVO] : [])];
  const partilha = (v: boolean) => {
    if (!v) { desligarPartilha(); aviso(tMapas('folhas.partilha_desligada_amostras_enviar')); return; }
    alerta(tMapas('folhas.partilhar_velocidade_sem_identidade'), tMapas('folhas.durante_navegacao_telefone_guarda'), [
      { text: tMapas('folhas.agora_nao'), style: 'cancel' },
      { text: tMapas('folhas.partilhar'), onPress: () => { mudarPrefs({ partilharVelocidade: true }); tap('success'); } },
    ]);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={tMapas('folhas.camadas_mapa')}>
      <View style={{ gap: ESPACO.m }}>
        <Segmented label={tMapas('folhas.imagem_satelite')} options={[['nenhum', tMapas('folhas.mapa')], ['gibs', tMapas('folhas.satelite_nasa')], ['eox', tMapas('folhas.satelite_10_m')]]} value={p.satelite} onChange={(v) => mudarPrefs({ satelite: v as Prefs['satelite'] })} />
        <T size="nota" muted>
          {p.satelite === 'gibs' ? tMapas('folhas.blue_marble_nasa_todo')
            : p.satelite === 'eox' ? tMapas('folhas.sentinel_2_eox_cerca')
              : tMapas('folhas.mapa_vectorial_nitido_qualquer')}
        </T>
        <SwitchRow title={tMapas('folhas.relevo')} subtitle={tMapas('folhas.sombreado_montanhas_vales')} value={p.relevo} onValueChange={(v) => mudarPrefs({ relevo: v })} />
        <SwitchRow title={tMapas('folhas.relatos_mapa')} subtitle={tMapas('folhas.acidentes_obras_buracos_outros')} value={p.relatosNoMapa} onValueChange={(v) => mudarPrefs({ relatosNoMapa: v })} />
        <SwitchRow title={tMapas('folhas.partilhar_velocidade_sem_identidade_2')} subtitle={p.partilharVelocidade ? tMapas('folhas.ligado_amostras_espera_envio', { esperaLength: espera.length, v: temServidor() ? '' : tMapas('folhas.servidor_ainda_nao_esta') }) : tMapas('folhas.desligado_ajuda_calcular_transito')} value={p.partilharVelocidade} onValueChange={partilha} />
        <Row title={tMapas('folhas.mapas_sem_rede')} subtitle={tMapas('folhas.descarregar_luanda_outras_cidades')} onPress={() => { onClose(); onOffline(); }} />
        <T size="legenda" muted>{atribuicoes(visiveis)}</T>
        {FONTES_SATELITE.length > 0 && <T size="legenda" muted>{tMapas('folhas.pormenor_maximo_mapa_amplia')}</T>}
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
    aviso(id ? tMapas('folhas.relato_enviado_obrigado') : tMapas('folhas.relato_guardado_telefone'));
    onClose();
  };
  return (
    <Sheet visible={!!ponto} onClose={onClose} title={tMapas('folhas.passa_aqui')} subtitle={tMapas('folhas.so_tipo_posicao_arredondada')}>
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
    aviso(sim ? tMapas('folhas.obrigado_confirmar') : tMapas('folhas.obrigado_aviso_sai_mais'));
    onClose();
  };
  const min = relato ? Math.max(1, Math.round((Date.now() - relato.criado) / 60000)) : 0;
  return (
    <Sheet visible={!!relato} onClose={onClose} title={nome} subtitle={relato ? tMapas('folhas.relatado_ha', { v: min < 60 ? `${min} min` : `${Math.round(min / 60)} h`, sim: relato.sim, v2: relato.sim === 1 ? tMapas('folhas.confirmacao') : tMapas('folhas.confirmacoes') }) : undefined}>
      <View style={{ flexDirection: 'row', gap: ESPACO.s }}>
        <Button label={tMapas('folhas.ainda_esta')} onPress={() => responder(true)} />
        <Button kind="ghost" label={tMapas('folhas.ja_nao_esta')} onPress={() => responder(false)} />
      </View>
    </Sheet>
  );
}

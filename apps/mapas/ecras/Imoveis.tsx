/*
 * Imóveis (protótipo, docs/MAPAS.md): o proprietário, ou quem tem autorização escrita dele, escreve um anúncio de
 * venda ou arrendamento, marcado no centro do mapa. Sem o servidor (migração 015 e função precos por aprovar), o
 * anúncio fica como rascunho neste telefone: ninguém mais o vê. Nada de classificações de bairros.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Chip, Chips, ESPACO, EmptyState, Field, Row, SectionTitle, Segmented, Sheet, Stepper, SwitchRow, T, alerta, aviso, tap } from '@nothing/ui/componentes';
import { IMOVEIS, NEGOCIOS, NOME_ESTADO, VALIDADE_DIAS, estadoActual, validarAnuncio, type Anuncio, type TipoImovel, type TipoNegocio } from '@nothing/services/mapas/imoveis';
import { fmtKz } from '@nothing/services/mapas/procurarCompra';
import type { LatLon } from '@nothing/services/mapas/geo';
import { anunciosLocais } from '../estado';
import { temServidorPrecos } from '../comprarRede';
import { tMapas } from '../i18n';

export function FolhaImoveis({ visible, onClose, centro }: { visible: boolean; onClose: () => void; centro: LatLon | null }) {
  const lista = anunciosLocais.usar();
  const [novo, setNovo] = useState(false);
  const [negocio, setNegocio] = useState<TipoNegocio>('arrendamento');
  const [imovel, setImovel] = useState<TipoImovel>('apartamento');
  const [titulo, setTitulo] = useState('');
  const [preco, setPreco] = useState('');
  const [quartos, setQuartos] = useState(2);
  const [bairro, setBairro] = useState('');
  const [municipio, setMunicipio] = useState('');
  const [descricao, setDescricao] = useState('');
  const [dono, setDono] = useState(false);
  const [exacto, setExacto] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const agora = Date.now();

  const guardar = () => {
    if (!centro) return;
    const a: Anuncio = {
      id: `a-${agora.toString(36)}`, negocio, imovel, titulo: titulo.trim(), preco: Number(preco.replace(/\s/g, '')), porMes: negocio === 'arrendamento',
      quartos: ['terreno', 'loja', 'armazem'].includes(imovel) ? undefined : quartos, bairro: bairro.trim(), municipio: municipio.trim(),
      lat: centro.lat, lon: centro.lon, pontoExacto: exacto, descricao: descricao.trim(), fotos: [],
      consentimento: dono ? { proprietario: true, autorizacao: false, data: agora } : null,
      estado: 'rascunho', denuncias: [], criado: agora, expira: agora + VALIDADE_DIAS * 86_400_000,
    };
    const e = validarAnuncio(a);
    setErros(e);
    if (e.length) { tap('warn'); return; }
    const antes = lista;
    anunciosLocais.escrever([a, ...antes]);
    tap('success');
    aviso(tMapas('imoveis.rascunho_guardado_neste_telefone'), { label: tMapas('imoveis.desfazer'), run: () => anunciosLocais.escrever(antes) });
    setNovo(false); setTitulo(''); setPreco(''); setDescricao(''); setDono(false);
  };
  const publicar = () => alerta(temServidorPrecos() ? tMapas('imoveis.enviar_revisao') : tMapas('imoveis.ainda_sem_servidor'),
    temServidorPrecos() ? tMapas('imoveis.anuncio_fica_revisao_antes') : tMapas('imoveis.outras_pessoas_verem_anuncios'));
  const apagar = (a: Anuncio) => alerta(tMapas('imoveis.apagar_rascunho'), a.titulo, [
    { text: tMapas('imoveis.cancelar'), style: 'cancel' },
    { text: tMapas('imoveis.apagar'), style: 'destructive', onPress: () => { const antes = lista; anunciosLocais.escrever(lista.filter((x) => x.id !== a.id)); aviso(tMapas('imoveis.rascunho_apagado'), { label: tMapas('imoveis.desfazer'), run: () => anunciosLocais.escrever(antes) }); } },
  ]);

  return (
    <Sheet visible={visible} onClose={onClose} title={tMapas('imoveis.imoveis')} subtitle={tMapas('imoveis.venda_arrendamento_anunciados_pelo')}>
      {novo ? (
        <View style={{ gap: ESPACO.m }}>
          <Segmented label={tMapas('imoveis.negocio')} options={NEGOCIOS} value={negocio} onChange={setNegocio} />
          <Chips wrap>{IMOVEIS.map(([k, n]) => <Chip key={k} label={n} active={imovel === k} onPress={() => setImovel(k)} />)}</Chips>
          <Field label={tMapas('imoveis.titulo')} placeholder={tMapas('imoveis.exemplo_t2_kilamba_bloco')} value={titulo} onChangeText={setTitulo} maxLength={90} />
          <Field label={negocio === 'arrendamento' ? tMapas('imoveis.renda_mes_kz') : tMapas('imoveis.preco_kz')} value={preco} onChangeText={(v) => setPreco(v.replace(/[^\d\s]/g, ''))} keyboardType="numeric" />
          {!['terreno', 'loja', 'armazem'].includes(imovel) && <T size="apoio" weight="600">{tMapas('imoveis.quartos')}</T>}
          {!['terreno', 'loja', 'armazem'].includes(imovel) && <Stepper label={tMapas('imoveis.quartos')} value={quartos} min={0} max={30} onChange={setQuartos} unit="quartos" />}
          <View style={{ flexDirection: 'row', gap: ESPACO.m }}>
            <View style={{ flex: 1 }}><Field label={tMapas('imoveis.bairro')} value={bairro} onChangeText={setBairro} /></View>
            <View style={{ flex: 1 }}><Field label={tMapas('imoveis.municipio')} value={municipio} onChangeText={setMunicipio} /></View>
          </View>
          <Field label={tMapas('imoveis.descricao_opcional')} value={descricao} onChangeText={setDescricao} multiline maxLength={2000} />
          <T size="nota" muted>{tMapas('imoveis.imovel_fica_marcado_centro')}</T>
          <SwitchRow title={tMapas('imoveis.mostrar_ponto_exacto')} subtitle={exacto ? tMapas('imoveis.outros_veem_ponto_exacto') : tMapas('imoveis.outros_veem_zona_arredondada')} value={exacto} onValueChange={setExacto} />
          <SwitchRow title={tMapas('imoveis.sou_proprietario_ou_tenho')} subtitle={tMapas('imoveis.obrigatorio_anuncios_outros_imoveis')} value={dono} onValueChange={setDono} />
          {!!erros.length && <T size="apoio" tone="danger" accessibilityLiveRegion="polite">{erros.join(' ')}</T>}
          <View style={{ flexDirection: 'row', gap: ESPACO.s }}>
            <Button kind="ghost" label={tMapas('imoveis.cancelar')} onPress={() => { setNovo(false); setErros([]); }} />
            <Button label={tMapas('imoveis.guardar_rascunho')} onPress={guardar} />
          </View>
        </View>
      ) : (
        <View style={{ gap: ESPACO.m }}>
          {lista.length === 0 ? (
            <EmptyState title={tMapas('imoveis.sem_anuncios_neste_telefone')} hint={tMapas('imoveis.ver_casas_venda_arrendar')} />
          ) : (
            <View>
              <SectionTitle>{tMapas('imoveis.seus_anuncios')}</SectionTitle>
              <Card>
                {lista.map((a) => (
                  <Row key={a.id} title={a.titulo} subtitle={`${fmtKz(a.preco)}${a.porMes ? ' por mês' : ''}, ${a.bairro}. ${NOME_ESTADO[estadoActual(a, agora)]}`} onPress={publicar} onLongPress={() => apagar(a)} accessibilityHint={tMapas('imoveis.toque_longo_apagar')} />
                ))}
              </Card>
            </View>
          )}
          <Button label={tMapas('imoveis.novo_anuncio')} onPress={() => { setNovo(true); setErros([]); }} disabled={!centro} />
          <T size="legenda" muted>{tMapas('imoveis.regras_so_proprietario_ou')}</T>
        </View>
      )}
    </Sheet>
  );
}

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
    aviso('Rascunho guardado neste telefone', { label: 'Desfazer', run: () => anunciosLocais.escrever(antes) });
    setNovo(false); setTitulo(''); setPreco(''); setDescricao(''); setDono(false);
  };
  const publicar = () => alerta(temServidorPrecos() ? 'Enviar para revisão?' : 'Ainda sem servidor',
    temServidorPrecos() ? 'O anúncio fica em revisão antes de outras pessoas o verem.' : 'Para outras pessoas verem anúncios, falta ligar o servidor dos Mapas (migração 015 e função precos). Até lá, o rascunho fica só neste telefone.');
  const apagar = (a: Anuncio) => alerta('Apagar o rascunho?', a.titulo, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { const antes = lista; anunciosLocais.escrever(lista.filter((x) => x.id !== a.id)); aviso('Rascunho apagado', { label: 'Desfazer', run: () => anunciosLocais.escrever(antes) }); } },
  ]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Imóveis" subtitle="Venda e arrendamento anunciados pelo proprietário">
      {novo ? (
        <View style={{ gap: ESPACO.m }}>
          <Segmented label="Negócio" options={NEGOCIOS} value={negocio} onChange={setNegocio} />
          <Chips wrap>{IMOVEIS.map(([k, n]) => <Chip key={k} label={n} active={imovel === k} onPress={() => setImovel(k)} />)}</Chips>
          <Field label="Título" placeholder="Por exemplo, T2 no Kilamba, bloco Q" value={titulo} onChangeText={setTitulo} maxLength={90} />
          <Field label={negocio === 'arrendamento' ? 'Renda por mês (Kz)' : 'Preço (Kz)'} value={preco} onChangeText={(v) => setPreco(v.replace(/[^\d\s]/g, ''))} keyboardType="numeric" />
          {!['terreno', 'loja', 'armazem'].includes(imovel) && <T size="apoio" weight="600">Quartos</T>}
          {!['terreno', 'loja', 'armazem'].includes(imovel) && <Stepper label="Quartos" value={quartos} min={0} max={30} onChange={setQuartos} unit="quartos" />}
          <View style={{ flexDirection: 'row', gap: ESPACO.m }}>
            <View style={{ flex: 1 }}><Field label="Bairro" value={bairro} onChangeText={setBairro} /></View>
            <View style={{ flex: 1 }}><Field label="Município" value={municipio} onChangeText={setMunicipio} /></View>
          </View>
          <Field label="Descrição (opcional)" value={descricao} onChangeText={setDescricao} multiline maxLength={2000} />
          <T size="nota" muted>O imóvel fica marcado no centro do mapa. Arraste o mapa antes de abrir esta folha para o pôr no sítio certo.</T>
          <SwitchRow title="Mostrar o ponto exacto" subtitle={exacto ? 'Os outros vêem o ponto exacto' : 'Os outros vêem a zona, arredondada a cerca de 110 m'} value={exacto} onValueChange={setExacto} />
          <SwitchRow title="Sou o proprietário ou tenho autorização escrita dele" subtitle="Obrigatório. Anúncios de outros imóveis são retirados." value={dono} onValueChange={setDono} />
          {!!erros.length && <T size="apoio" tone="danger" accessibilityLiveRegion="polite">{erros.join(' ')}</T>}
          <View style={{ flexDirection: 'row', gap: ESPACO.s }}>
            <Button kind="ghost" label="Cancelar" onPress={() => { setNovo(false); setErros([]); }} />
            <Button label="Guardar rascunho" onPress={guardar} />
          </View>
        </View>
      ) : (
        <View style={{ gap: ESPACO.m }}>
          {lista.length === 0 ? (
            <EmptyState title="Sem anúncios neste telefone" hint="Para ver casas à venda e para arrendar de outras pessoas, falta o servidor dos Mapas. Pode já preparar o anúncio do seu imóvel." />
          ) : (
            <View>
              <SectionTitle>Os seus anúncios</SectionTitle>
              <Card>
                {lista.map((a) => (
                  <Row key={a.id} title={a.titulo} subtitle={`${fmtKz(a.preco)}${a.porMes ? ' por mês' : ''}, ${a.bairro}. ${NOME_ESTADO[estadoActual(a, agora)]}`} onPress={publicar} onLongPress={() => apagar(a)} accessibilityHint="Toque longo para apagar" />
                ))}
              </Card>
            </View>
          )}
          <Button label="Novo anúncio" onPress={() => { setNovo(true); setErros([]); }} disabled={!centro} />
          <T size="legenda" muted>Regras: só o proprietário ou alguém com autorização escrita anuncia; cada anúncio passa por revisão; três denúncias de pessoas diferentes escondem-no; expira ao fim de 60 dias. Nunca mostramos o seu nome nem o seu telefone. Não há classificações de bairros.</T>
        </View>
      )}
    </Sheet>
  );
}

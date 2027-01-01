/*
 * Procurar para comprar (docs/MAPAS.md): lista de lojas com o intervalo de preços, ordem por preço, distância ou
 * valor, comparação de um produto entre lojas, registo de um preço (com Desfazer e fotografia opcional da etiqueta,
 * que fica no telefone) e os preços de um lugar na ficha do lugar. Nenhum preço é inventado: sem dados, a loja
 * aparece com "Seja o primeiro a indicar o preço".
 */
import React, { useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { useTheme } from '@nothing/core/theme';
import { Badge, Button, Card, Chip, Chips, ESPACO, EmptyState, ErrorState, Field, Loading, Row, SectionTitle, Segmented, Sheet, Stepper, T, alerta, aviso, tap } from '@nothing/ui/componentes';
import { takePhoto, PHOTO_ERROR } from '@nothing/services/camara';
import { fmtDistancia } from '@nothing/services/mapas/geo';
import { fraseHorario } from '@nothing/services/mapas/horario';
import { PRODUTOS, produto as produtoPorId, type Categoria, type Produto } from '@nothing/services/mapas/produtos';
import { fmtKz, resumoIntencao, type Intencao } from '@nothing/services/mapas/procurarCompra';
import { agregar, foraDoComum, fmtFrescura, fmtIntervalo, precoPorBase, sufixoBase, validarRelato, type ModoOrdem, type RelatoPreco, type Unidade } from '@nothing/services/mapas/precos';
import type { Linha, Resultado } from '@nothing/services/mapas/ofertas';
import { fmtMin } from '../logica';
import { mudarPrefs, precosLocais, prefs } from '../estado';
import { enviarPreco, openPrices, temServidorPrecos, type LugarCompra } from '../comprarRede';

/** Lugar da lista: id do OpenStreetMap, posição em números e o resultado do mapa para a ficha do lugar. */
export type LugarLinha = { id: string; lat: number; lon: number; tags?: Record<string, string>; name: string; categoria: Categoria | null; hit: LugarCompra };
const IDS = PRODUTOS.map((p) => p.id);
const ORDENS: [ModoOrdem, string][] = [['valor', 'Melhor valor'], ['barato', 'Mais barato'], ['perto', 'Mais perto']];
const UNIDADES: [Unidade, string][] = [['kg', 'kg'], ['g', 'g'], ['l', 'litro'], ['ml', 'ml'], ['un', 'unidade']];

/** Texto do preço numa linha da lista, com a frescura, ou o convite a indicar. */
function textoPreco(l: Linha<LugarLinha>, agora: number): string {
  if (!l.preco) return 'Seja o primeiro a indicar o preço';
  const fonte = l.exemplo ? 'dados de exemplo' : l.precoLocal ? 'relatado neste telefone' : 'comunidade';
  return `${fmtIntervalo(l.preco)}. ${fmtFrescura(l.preco, agora)}, ${fonte}`;
}

export function ListaComprar({ intencao, res, status, erro, onRetry, onPick, onIndicar, onComparar, semRede }: {
  intencao: Intencao; res: Resultado<LugarLinha> | null; status: 'loading' | 'ready' | 'error'; erro?: string | null; onRetry: () => void;
  onPick: (i: number) => void; onIndicar: (l: LugarLinha) => void; onComparar: () => void; semRede?: boolean;
}) {
  const p = prefs.usar();
  const agora = Date.now();
  if (status === 'loading' && !res) return <Loading label="A procurar lojas perto" />;
  if (status === 'error' && !res) return <ErrorState message={erro ?? 'O mapa das lojas não respondeu. Verifique a ligação e tente de novo.'} onRetry={onRetry} />;
  if (!res) return null;
  const comPreco = res.linhas.filter((l) => l.preco).length;
  const notas: string[] = [];
  if (res.fechados) notas.push(`${res.fechados} ${res.fechados === 1 ? 'lugar fechado ficou' : 'lugares fechados ficaram'} de fora`);
  if (res.acimaDoLimite) notas.push(`${res.acimaDoLimite} acima de ${fmtKz(intencao.precoMax ?? 0)}`);
  if (intencao.restricoes.abertoAgora && res.semHorario) notas.push(`${res.semHorario} sem horário no mapa`);
  if (intencao.restricoes.entrega) notas.push('poucos lugares indicam entregas no OpenStreetMap');
  return (
    <View style={{ gap: ESPACO.m }}>
      {resumoIntencao(intencao).includes(',') && <T size="nota" muted>{resumoIntencao(intencao)}</T>}
      {intencao.produto && (
        <Segmented label="Ordenar" options={ORDENS} value={p.ordemComprar} onChange={(v) => mudarPrefs({ ordemComprar: v })} />
      )}
      {res.zona && (
        <Card onPress={onComparar} accessibilityLabel="Comparar o preço entre as lojas">
          <T size="nota" muted>{`Nesta zona, ${res.zona.lojas} ${res.zona.lojas === 1 ? 'loja' : 'lojas'} com preço recente`}</T>
          <T weight="700" size="destaque">{fmtIntervalo({ min: res.zona.min, max: res.zona.max, base: res.zona.base })}</T>
          <T size="nota" tone="accent">Comparar as lojas</T>
        </Card>
      )}
      {semRede && <T size="nota" muted>Sem rede: resultados do mapa guardado no telefone.</T>}
      {!!notas.length && <T size="nota" muted>{`${notas.join('; ')}.`}</T>}
      {res.linhas.length === 0 ? (
        <EmptyState title="Nenhuma loja nesta zona no mapa" hint="Mova o mapa para outro bairro ou tire um filtro. Muitas cantinas e praças ainda não estão no OpenStreetMap." />
      ) : res.linhas.map((l, i) => (
        <Card key={l.lugar.id} onPress={() => onPick(i)} accessibilityLabel={`${l.lugar.name}. ${intencao.produto ? textoPreco(l, agora) : fraseHorario(l.horario)}`} accessibilityHint="Abre a ficha do lugar">
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: ESPACO.s }}>
            <View style={{ flex: 1, gap: ESPACO.xxs }}>
              <T weight="700" numberOfLines={1}>{l.lugar.name}</T>
              <T size="nota" muted>{`${l.lugar.categoria?.nome ?? 'Loja'}, ${fmtDistancia(l.distM)}, ${l.minutosDaRota ? '' : 'cerca de '}${fmtMin(l.minutos)} de carro. ${fraseHorario(l.horario)}${l.entrega ? '. Faz entregas' : ''}`}</T>
            </View>
            {l.exemplo && <Badge label="Exemplo" />}
          </View>
          {intencao.produto && (
            <View style={{ marginTop: ESPACO.s, gap: ESPACO.xxs }}>
              <T size="apoio" weight={l.preco ? '700' : '400'} muted={!l.preco || l.preco.antigo}>{l.preco ? fmtIntervalo(l.preco) : 'Seja o primeiro a indicar o preço'}</T>
              {l.preco && <T size="legenda" muted>{`${fmtFrescura(l.preco, agora)}, ${l.exemplo ? 'dados de exemplo' : l.precoLocal ? 'relatado neste telefone' : 'comunidade'}${l.custo != null && p.ordemComprar === 'valor' ? `. Com a ida e volta, cerca de ${fmtKz(l.custo)}` : ''}`}</T>}
              <View style={{ flexDirection: 'row' }}>
                <Button kind={l.preco ? 'text' : 'ghost'} size="s" label={l.preco ? 'Indicar preço' : 'Indicar o preço'} onPress={() => onIndicar(l.lugar)} />
              </View>
            </View>
          )}
        </Card>
      ))}
      {intencao.produto && comPreco === 0 && res.linhas.length > 0 && (
        <T size="nota" muted>Ainda ninguém indicou preços destas lojas. Os preços vêm só de quem compra e os relata; nenhum é inventado.</T>
      )}
      <T size="legenda" muted>{!intencao.produto ? 'Lugares do OpenStreetMap (ODbL). Horários indicados no mapa: confirme antes de ir.' : `Lojas do OpenStreetMap (ODbL). Preços da comunidade${temServidorPrecos() ? ', só com 3 pessoas ou mais por loja' : ', por agora só os relatados neste telefone'}, sem atípicos, dos últimos 30 dias. Tempo de carro pelo motor de rotas quando disponível; custo da ida e volta a ${fmtKz(p.custoKm)} por km, ajustável na comparação.`}</T>
    </View>
  );
}

/** Comparar um produto entre as lojas, com a quantidade e o custo da deslocação; Open Prices para um código de barras. */
export function FolhaComparar({ visible, onClose, intencao, res }: { visible: boolean; onClose: () => void; intencao: Intencao; res: Resultado<LugarLinha> | null }) {
  const p = prefs.usar();
  const [codigo, setCodigo] = useState('');
  const [op, setOp] = useState<{ estado: 'nada' | 'a-procurar' | 'feito' | 'erro'; relatos: RelatoPreco[] }>({ estado: 'nada', relatos: [] });
  const prod = intencao.produto;
  const linhas = (res?.linhas ?? []).filter((l) => l.preco);
  const procurarCodigo = async () => {
    if (!prod) return;
    setOp({ estado: 'a-procurar', relatos: [] });
    try { setOp({ estado: 'feito', relatos: await openPrices(codigo.trim(), prod.id) }); } catch { setOp({ estado: 'erro', relatos: [] }); }
  };
  const agOP = op.relatos.length ? agregar(op.relatos, Date.now()) : null;
  return (
    <Sheet visible={visible} onClose={onClose} title={prod ? `Comparar ${prod.nome.toLowerCase()}` : 'Comparar'} subtitle={intencao.quantidade ? `Para ${resumoIntencao({ ...intencao, produto: null, lugar: null, restricoes: { barato: false, abertoAgora: false, perto: false, entrega: false }, precoMax: null })}` : 'Preço por unidade de venda'}>
      <View style={{ gap: ESPACO.m }}>
        {linhas.length === 0 ? <T muted>Nenhuma loja com preço ainda.</T> : (
          <Card>
            {linhas.map((l) => (
              <Row key={l.lugar.id} title={l.lugar.name} subtitle={`${fmtIntervalo(l.preco!)}, ${fmtDistancia(l.distM)}${l.preco!.antigo ? ', antigo' : ''}`} value={l.custo != null ? fmtKz(l.custo) : undefined} />
            ))}
          </Card>
        )}
        <T size="apoio" weight="600">Custo da deslocação por km</T>
        <Stepper label="Custo da deslocação por km" value={p.custoKm} min={0} max={2000} step={25} unit="Kz por km" onChange={(v) => mudarPrefs({ custoKm: v })} />
        <T size="nota" muted>O valor à direita soma o produto e a ida e volta a este custo por km (combustível, táxi ou candongueiro). É uma estimativa sua.</T>
        {prod && (
          <View style={{ gap: ESPACO.s }}>
            <SectionTitle>Open Prices</SectionTitle>
            <Field label="Código de barras (opcional)" value={codigo} onChangeText={(v) => setCodigo(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={14} placeholder="8 a 14 algarismos" />
            <Button kind="ghost" label="Procurar no Open Prices" disabled={codigo.length < 8} loading={op.estado === 'a-procurar'} onPress={procurarCodigo} />
            {op.estado === 'feito' && <T size="apoio">{agOP ? `${fmtIntervalo(agOP)}, ${op.relatos.length} preços em kwanzas` : 'Sem preços em kwanzas para este código. A cobertura em Angola ainda é pequena.'}</T>}
            {op.estado === 'erro' && <T size="apoio" tone="danger">O Open Prices não respondeu. Tente mais tarde.</T>}
            <T size="legenda" muted>Open Prices, do Open Food Facts: dados abertos (ODbL) de quem fotografa etiquetas e talões. Só produtos com código de barras.</T>
          </View>
        )}
      </View>
    </Sheet>
  );
}

const hojeMenos = (dias: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime() - dias * 86_400_000; };

/** Registar o preço de um produto numa loja. Fica no telefone; com servidor e sessão, vai também para a comunidade. */
export function FolhaPreco({ lugar, produtoInicial, onClose }: { lugar: LugarLinha | null; produtoInicial: Produto | null; onClose: () => void }) {
  const { theme } = useTheme();
  const [prod, setProd] = useState<Produto | null>(produtoInicial);
  const [filtro, setFiltro] = useState('');
  const [preco, setPreco] = useState('');
  const [qt, setQt] = useState('1');
  const [un, setUn] = useState<Unidade>(produtoInicial?.unidade === 'l' ? 'l' : produtoInicial?.unidade === 'un' ? 'un' : 'kg');
  const [quando, setQuando] = useState<'0' | '1' | '3'>('0');
  const [foto, setFoto] = useState<string | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  React.useEffect(() => {
    if (!lugar) return;
    setProd(produtoInicial); setPreco(''); setFoto(null); setErros([]); setFiltro('');
    const emb = produtoInicial?.embalagem;
    setQt(emb && emb.un !== 'un' ? String(emb.qt) : '1');
    setUn(produtoInicial?.unidade === 'l' ? 'l' : produtoInicial?.unidade === 'un' ? 'un' : 'kg');
  }, [lugar, produtoInicial]);
  const lista = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    return f ? PRODUTOS.filter((x) => x.nome.toLowerCase().includes(f) || x.sinonimos.some((s) => s.includes(f))).slice(0, 12) : PRODUTOS.slice(0, 12);
  }, [filtro]);
  const fotografar = async () => {
    const r = await takePhoto({ quality: 60, maxSide: 1280 });
    if (!r.ok) { if (r.reason !== 'cancelada') aviso(PHOTO_ERROR[r.reason]); return; }
    try {
      const dir = `${FS.documentDirectory}mapas-precos/`;
      await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const dest = `${dir}${Date.now()}.jpg`;
      await FS.copyAsync({ from: r.photo.uri, to: dest });
      setFoto(dest);
    } catch { setFoto(r.photo.uri); }
  };
  const guardar = async (confirmado = false) => {
    if (!lugar) return;
    const agora = Date.now();
    const rel: RelatoPreco = {
      id: `p-${agora.toString(36)}`, produto: prod?.id ?? '', preco: Number(preco.replace(/\s/g, '').replace(',', '.')), quantidade: Number(qt.replace(',', '.')), unidade: un,
      lugar: lugar.id, lugarNome: lugar.name, lat: lugar.lat, lon: lugar.lon, data: hojeMenos(Number(quando)), autor: 'eu', fonte: 'comunidade', ...(foto ? { foto } : {}),
    };
    const e = validarRelato(rel, agora, IDS);
    setErros(e);
    if (e.length) { tap('warn'); return; }
    const antes = await precosLocais.ler();
    const zona = agregar(antes.filter((r) => r.produto === rel.produto), agora);
    const base = precoPorBase(rel.preco, rel.quantidade, rel.unidade)!;
    if (!confirmado && zona && zona.base === base.base && foraDoComum(base.valor, zona)) {
      alerta('Confirmar o preço?', `${fmtKz(base.valor)} por ${sufixoBase(base.base)} está muito longe do habitual aqui (${fmtIntervalo(zona)}). Confira os zeros e a quantidade.`, [
        { text: 'Corrigir', style: 'cancel' }, { text: 'Está certo', onPress: () => { guardar(true); } },
      ]);
      return;
    }
    precosLocais.escrever([rel, ...antes].slice(0, 1000));
    const id = await enviarPreco(rel);
    tap('success');
    aviso(id ? 'Preço enviado. Obrigado.' : 'Preço guardado no telefone. Obrigado.', { label: 'Desfazer', run: () => precosLocais.escrever(antes) });
    onClose();
  };
  return (
    <Sheet visible={!!lugar} onClose={onClose} title="Indicar um preço" subtitle={lugar ? `${lugar.name}. Só o produto, o preço, a quantidade, a loja e o dia.` : undefined}>
      <View style={{ gap: ESPACO.m }}>
        {!prod || filtro ? (
          <View style={{ gap: ESPACO.s }}>
            <Field label="Produto" placeholder="Por exemplo, fuba, carne, gás" value={filtro} onChangeText={setFiltro} autoCorrect={false} />
            <Chips wrap>{lista.map((x) => <Chip key={x.id} label={x.nome} active={prod?.id === x.id} onPress={() => { setProd(x); setFiltro(''); setUn(x.unidade === 'l' ? 'l' : x.unidade === 'un' ? 'un' : 'kg'); }} />)}</Chips>
          </View>
        ) : (
          <Row title={prod.nome} subtitle="Produto" value="Mudar" onPress={() => setFiltro(' ')} />
        )}
        <Field label="Preço pago (Kz)" placeholder="Por exemplo, 2 500" value={preco} onChangeText={(v) => setPreco(v.replace(/[^\d\s,]/g, ''))} keyboardType="numeric" />
        <View style={{ flexDirection: 'row', gap: ESPACO.m, alignItems: 'flex-end' }}>
          <View style={{ width: 120 }}><Field label="Quantidade" value={qt} onChangeText={(v) => setQt(v.replace(/[^\d,.]/g, ''))} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Chips wrap>{UNIDADES.map(([k, n]) => <Chip key={k} label={n} active={un === k} onPress={() => setUn(k)} />)}</Chips></View>
        </View>
        {(() => { const b = precoPorBase(Number(preco.replace(/\s/g, '').replace(',', '.')), Number(qt.replace(',', '.')), un); return b ? <T size="nota" muted>{`Dá ${fmtKz(b.valor, b.valor < 100 ? 2 : 0)} por ${sufixoBase(b.base)}.`}</T> : null; })()}
        <Segmented label="Quando" options={[['0', 'Hoje'], ['1', 'Ontem'], ['3', 'Esta semana']]} value={quando} onChange={setQuando} />
        <View style={{ flexDirection: 'row', gap: ESPACO.m, alignItems: 'center' }}>
          <Button kind="ghost" size="s" label={foto ? 'Outra fotografia' : 'Fotografar a etiqueta'} onPress={fotografar} accessibilityHint="A fotografia fica só no telefone" />
          {foto && <Image source={{ uri: foto }} style={{ width: 48, height: 48, borderRadius: 8, borderWidth: 1, borderColor: theme.line }} accessibilityLabel="Fotografia da etiqueta" />}
        </View>
        {!!erros.length && <T size="apoio" tone="danger" accessibilityLiveRegion="polite">{erros.join(' ')}</T>}
        <Button label="Guardar o preço" onPress={() => guardar()} />
        <T size="legenda" muted>{temServidorPrecos() ? 'Com sessão iniciada, o preço vai para a comunidade sem o seu nome; a fotografia fica no telefone.' : 'Sem servidor, o preço fica neste telefone. A fotografia fica sempre no telefone.'}</T>
      </View>
    </Sheet>
  );
}

/** Preços deste lugar (relatos do telefone), na ficha do lugar. */
export function PrecosAqui({ lugarId, onIndicar }: { lugarId: string; onIndicar: () => void }) {
  const todos = precosLocais.usar();
  const agora = Date.now();
  const porProduto = useMemo(() => {
    const m = new Map<string, RelatoPreco[]>();
    for (const r of todos) if (r.lugar === lugarId) { const g = m.get(r.produto) ?? []; g.push(r); m.set(r.produto, g); }
    return [...m.entries()].map(([id, rs]) => ({ p: produtoPorId(id), a: agregar(rs, agora), exemplo: rs.every((r) => r.exemplo) })).filter((x) => x.p && x.a);
  }, [todos, lugarId, agora]);
  return (
    <View style={{ gap: ESPACO.s }}>
      <SectionTitle>Preços aqui</SectionTitle>
      {porProduto.length === 0 ? <T size="apoio" muted>Ainda sem preços deste lugar. Seja o primeiro a indicar o preço.</T> : (
        <Card>
          {porProduto.map(({ p, a, exemplo }) => <Row key={p!.id} title={p!.nome} subtitle={`${fmtFrescura(a!, agora)}${exemplo ? ', dados de exemplo' : ''}`} value={fmtIntervalo(a!)} />)}
        </Card>
      )}
      <View style={{ flexDirection: 'row' }}><Button kind="ghost" size="s" label="Indicar um preço" onPress={onIndicar} /></View>
    </View>
  );
}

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
import { tMapas } from '../i18n';

/** Lugar da lista: id do OpenStreetMap, posição em números e o resultado do mapa para a ficha do lugar. */
export type LugarLinha = { id: string; lat: number; lon: number; tags?: Record<string, string>; name: string; categoria: Categoria | null; hit: LugarCompra };
const IDS = PRODUTOS.map((p) => p.id);
const ORDENS = (): [ModoOrdem, string][] => ([['valor', tMapas('comprar.melhor_valor')], ['barato', tMapas('comprar.mais_barato')], ['perto', tMapas('comprar.mais_perto')]]);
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
  if (status === 'loading' && !res) return <Loading label={tMapas('comprar.procurar_lojas_perto')} />;
  if (status === 'error' && !res) return <ErrorState message={erro ?? tMapas('comprar.mapa_lojas_nao_respondeu')} onRetry={onRetry} />;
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
        <Segmented label={tMapas('comprar.ordenar')} options={ORDENS()} value={p.ordemComprar} onChange={(v) => mudarPrefs({ ordemComprar: v })} />
      )}
      {res.zona && (
        <Card onPress={onComparar} accessibilityLabel={tMapas('comprar.comparar_preco_entre_lojas')}>
          <T size="nota" muted>{tMapas('comprar.nesta_zona_preco_recente', { lojas: res.zona.lojas, v: res.zona.lojas === 1 ? 'loja' : 'lojas' })}</T>
          <T weight="700" size="destaque">{fmtIntervalo({ min: res.zona.min, max: res.zona.max, base: res.zona.base })}</T>
          <T size="nota" tone="accent">{tMapas('comprar.comparar_lojas')}</T>
        </Card>
      )}
      {semRede && <T size="nota" muted>{tMapas('comprar.sem_rede_resultados_mapa')}</T>}
      {!!notas.length && <T size="nota" muted>{`${notas.join('; ')}.`}</T>}
      {res.linhas.length === 0 ? (
        <EmptyState title={tMapas('comprar.nenhuma_loja_nesta_zona')} hint={tMapas('comprar.mova_mapa_outro_bairro')} />
      ) : res.linhas.map((l, i) => (
        <Card key={l.lugar.id} onPress={() => onPick(i)} accessibilityLabel={`${l.lugar.name}. ${intencao.produto ? textoPreco(l, agora) : fraseHorario(l.horario)}`} accessibilityHint={tMapas('comprar.abre_ficha_lugar')}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: ESPACO.s }}>
            <View style={{ flex: 1, gap: ESPACO.xxs }}>
              <T weight="700" numberOfLines={1}>{l.lugar.name}</T>
              <T size="nota" muted>{tMapas('comprar.carro', { v: l.lugar.categoria?.nome ?? tMapas('comprar.loja'), v2: fmtDistancia(l.distM), v3: l.minutosDaRota ? '' : tMapas('comprar.cerca'), v4: fmtMin(l.minutos), v5: fraseHorario(l.horario), v6: l.entrega ? tMapas('comprar.faz_entregas') : '' })}</T>
            </View>
            {l.exemplo && <Badge label={tMapas('comprar.exemplo')} />}
          </View>
          {intencao.produto && (
            <View style={{ marginTop: ESPACO.s, gap: ESPACO.xxs }}>
              <T size="apoio" weight={l.preco ? '700' : '400'} muted={!l.preco || l.preco.antigo}>{l.preco ? fmtIntervalo(l.preco) : tMapas('comprar.seja_primeiro_indicar_preco')}</T>
              {l.preco && <T size="legenda" muted>{`${fmtFrescura(l.preco, agora)}, ${l.exemplo ? 'dados de exemplo' : l.precoLocal ? 'relatado neste telefone' : 'comunidade'}${l.custo != null && p.ordemComprar === 'valor' ? `. Com a ida e volta, cerca de ${fmtKz(l.custo)}` : ''}`}</T>}
              <View style={{ flexDirection: 'row' }}>
                <Button kind={l.preco ? 'text' : 'ghost'} size="s" label={l.preco ? tMapas('comprar.indicar_preco') : tMapas('comprar.indicar_preco_2')} onPress={() => onIndicar(l.lugar)} />
              </View>
            </View>
          )}
        </Card>
      ))}
      {intencao.produto && comPreco === 0 && res.linhas.length > 0 && (
        <T size="nota" muted>{tMapas('comprar.ainda_ninguem_indicou_precos')}</T>
      )}
      <T size="legenda" muted>{!intencao.produto ? tMapas('comprar.lugares_openstreetmap_odbl_horarios') : tMapas('comprar.lojas_openstreetmap_odbl_precos', { v: temServidorPrecos() ? tMapas('comprar.so_3_pessoas_ou') : tMapas('comprar.agora_so_relatados_neste'), v2: fmtKz(p.custoKm) })}</T>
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
    <Sheet visible={visible} onClose={onClose} title={prod ? tMapas('comprar.comparar', { nome: prod.nome.toLowerCase() }) : tMapas('comprar.comparar_2')} subtitle={intencao.quantidade ? tMapas('comprar.para', { v: resumoIntencao({ ...intencao, produto: null, lugar: null, restricoes: { barato: false, abertoAgora: false, perto: false, entrega: false }, precoMax: null }) }) : tMapas('comprar.preco_unidade_venda')}>
      <View style={{ gap: ESPACO.m }}>
        {linhas.length === 0 ? <T muted>{tMapas('comprar.nenhuma_loja_preco_ainda')}</T> : (
          <Card>
            {linhas.map((l) => (
              <Row key={l.lugar.id} title={l.lugar.name} subtitle={`${fmtIntervalo(l.preco!)}, ${fmtDistancia(l.distM)}${l.preco!.antigo ? ', antigo' : ''}`} value={l.custo != null ? fmtKz(l.custo) : undefined} />
            ))}
          </Card>
        )}
        <T size="apoio" weight="600">{tMapas('comprar.custo_deslocacao_km')}</T>
        <Stepper label={tMapas('comprar.custo_deslocacao_km')} value={p.custoKm} min={0} max={2000} step={25} unit="Kz por km" onChange={(v) => mudarPrefs({ custoKm: v })} />
        <T size="nota" muted>{tMapas('comprar.valor_direita_soma_produto')}</T>
        {prod && (
          <View style={{ gap: ESPACO.s }}>
            <SectionTitle>{tMapas('comprar.open_prices')}</SectionTitle>
            <Field label={tMapas('comprar.codigo_barras_opcional')} value={codigo} onChangeText={(v) => setCodigo(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={14} placeholder={tMapas('comprar.8_14_algarismos')} />
            <Button kind="ghost" label={tMapas('comprar.procurar_open_prices')} disabled={codigo.length < 8} loading={op.estado === 'a-procurar'} onPress={procurarCodigo} />
            {op.estado === 'feito' && <T size="apoio">{agOP ? tMapas('comprar.precos_kwanzas', { v: fmtIntervalo(agOP), relatosLength: op.relatos.length }) : tMapas('comprar.sem_precos_kwanzas_este')}</T>}
            {op.estado === 'erro' && <T size="apoio" tone="danger">{tMapas('comprar.open_prices_nao_respondeu')}</T>}
            <T size="legenda" muted>{tMapas('comprar.open_prices_open_food')}</T>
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
      alerta(tMapas('comprar.confirmar_preco'), tMapas('comprar.esta_muito_longe_habitual', { v: fmtKz(base.valor), v2: sufixoBase(base.base), v3: fmtIntervalo(zona) }), [
        { text: tMapas('comprar.corrigir'), style: 'cancel' }, { text: tMapas('comprar.esta_certo'), onPress: () => { guardar(true); } },
      ]);
      return;
    }
    precosLocais.escrever([rel, ...antes].slice(0, 1000));
    const id = await enviarPreco(rel);
    tap('success');
    aviso(id ? tMapas('comprar.preco_enviado_obrigado') : tMapas('comprar.preco_guardado_telefone_obrigado'), { label: tMapas('comprar.desfazer'), run: () => precosLocais.escrever(antes) });
    onClose();
  };
  return (
    <Sheet visible={!!lugar} onClose={onClose} title={tMapas('comprar.indicar_preco_3')} subtitle={lugar ? tMapas('comprar.so_produto_preco_quantidade', { lugarName: lugar.name }) : undefined}>
      <View style={{ gap: ESPACO.m }}>
        {!prod || filtro ? (
          <View style={{ gap: ESPACO.s }}>
            <Field label={tMapas('comprar.produto')} placeholder={tMapas('comprar.exemplo_fuba_carne_gas')} value={filtro} onChangeText={setFiltro} autoCorrect={false} />
            <Chips wrap>{lista.map((x) => <Chip key={x.id} label={x.nome} active={prod?.id === x.id} onPress={() => { setProd(x); setFiltro(''); setUn(x.unidade === 'l' ? 'l' : x.unidade === 'un' ? 'un' : 'kg'); }} />)}</Chips>
          </View>
        ) : (
          <Row title={prod.nome} subtitle={tMapas('comprar.produto')} value="Mudar" onPress={() => setFiltro(' ')} />
        )}
        <Field label={tMapas('comprar.preco_pago_kz')} placeholder={tMapas('comprar.exemplo_2_500')} value={preco} onChangeText={(v) => setPreco(v.replace(/[^\d\s,]/g, ''))} keyboardType="numeric" />
        <View style={{ flexDirection: 'row', gap: ESPACO.m, alignItems: 'flex-end' }}>
          <View style={{ width: 120 }}><Field label={tMapas('comprar.quantidade')} value={qt} onChangeText={(v) => setQt(v.replace(/[^\d,.]/g, ''))} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Chips wrap>{UNIDADES.map(([k, n]) => <Chip key={k} label={n} active={un === k} onPress={() => setUn(k)} />)}</Chips></View>
        </View>
        {(() => { const b = precoPorBase(Number(preco.replace(/\s/g, '').replace(',', '.')), Number(qt.replace(',', '.')), un); return b ? <T size="nota" muted>{tMapas('comprar.da_por', { v: fmtKz(b.valor, b.valor < 100 ? 2 : 0), v2: sufixoBase(b.base) })}</T> : null; })()}
        <Segmented label={tMapas('comprar.quando')} options={[['0', tMapas('comprar.hoje')], ['1', tMapas('comprar.ontem')], ['3', tMapas('comprar.esta_semana')]]} value={quando} onChange={setQuando} />
        <View style={{ flexDirection: 'row', gap: ESPACO.m, alignItems: 'center' }}>
          <Button kind="ghost" size="s" label={foto ? tMapas('comprar.outra_fotografia') : tMapas('comprar.fotografar_etiqueta')} onPress={fotografar} accessibilityHint={tMapas('comprar.fotografia_fica_so_telefone')} />
          {foto && <Image source={{ uri: foto }} style={{ width: 48, height: 48, borderRadius: 8, borderWidth: 1, borderColor: theme.line }} accessibilityLabel={tMapas('comprar.fotografia_etiqueta')} />}
        </View>
        {!!erros.length && <T size="apoio" tone="danger" accessibilityLiveRegion="polite">{erros.join(' ')}</T>}
        <Button label={tMapas('comprar.guardar_preco')} onPress={() => guardar()} />
        <T size="legenda" muted>{temServidorPrecos() ? tMapas('comprar.sessao_iniciada_preco_vai') : tMapas('comprar.sem_servidor_preco_fica')}</T>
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
      <SectionTitle>{tMapas('comprar.precos_aqui')}</SectionTitle>
      {porProduto.length === 0 ? <T size="apoio" muted>{tMapas('comprar.ainda_sem_precos_deste')}</T> : (
        <Card>
          {porProduto.map(({ p, a, exemplo }) => <Row key={p!.id} title={p!.nome} subtitle={`${fmtFrescura(a!, agora)}${exemplo ? ', dados de exemplo' : ''}`} value={fmtIntervalo(a!)} />)}
        </Card>
      )}
      <View style={{ flexDirection: 'row' }}><Button kind="ghost" size="s" label={tMapas('comprar.indicar_preco_3')} onPress={onIndicar} /></View>
    </View>
  );
}

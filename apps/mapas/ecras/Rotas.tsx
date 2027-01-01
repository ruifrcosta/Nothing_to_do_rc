/*
 * Planeador de rotas, dentro da folha do mapa: modo (carro, a pé, bicicleta, transportes), paragens com ordem
 * optimizada, evitar portagens, auto-estradas, terra batida e ferries, hora de partida, até três alternativas com
 * tempo (perfil de trânsito da hora), distância e hora de chegada. Sem rede: rota guardada ou rota no grafo do
 * pacote descarregado.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Badge, Button, Card, Chip, Chips, Dot, ESPACO, Loading, Row, SectionTitle, Segmented, Sheet, SwitchRow, T, aviso, tap, SearchField } from '@nothing/ui/componentes';
import { fmtDistancia, haversineM, type LatLon } from '@nothing/services/mapas/geo';
import { etaDeDuracao, fmtHora, perfilPorOmissao } from '@nothing/services/mapas/eta';
import { chaveRota, cobre } from '@nothing/services/mapas/offline';
import { etiquetar, type Evitar, type Modo, type Rota } from '@nothing/services/mapas/rotas';
import { matrizHaversine, optimizarParagens } from '@nothing/services/mapas/tsp';
import { aEstrelaBidireccional, construirGrafo, indiceEspacial, linhaDoCaminho } from '@nothing/services/mapas/grafo';
import { minutosAPe, type Paragem } from '@nothing/services/mapas/transportes';
import { calcularRotas, paragensPerto, procurar, tabela, type Hit } from '../rede';
import { guardarRotas, mudarPrefs, prefs, rotasGuardadas } from '../estado';
import { lerGrafo, pacotes } from '../offlineStore';
import { fmtMin } from '../logica';
import { tMapas } from '../i18n';

export type PontoRota = { nome: string; lat: number; lon: number };
type ModoUi = Modo | 'transportes';
const MODOS_UI = (): [ModoUi, string][] => ([['carro', tMapas('rotas.carro')], ['pe', tMapas('rotas.pe')], ['bicicleta', tMapas('rotas.bicicleta')], ['transportes', tMapas('rotas.publico')]]);
const PARTIDAS = (): [string, string, (agora: number) => number][] => ([
  ['agora', tMapas('rotas.agora'), (a) => a],
  ['30', tMapas('rotas.daqui_30_min'), (a) => a + 30 * 60_000],
  ['60', tMapas('rotas.daqui_1_h'), (a) => a + 60 * 60_000],
  ['amanha8', tMapas('rotas.amanha_8_00'), (a) => { const d = new Date(a); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); }],
]);
const perfil = perfilPorOmissao();

/** Rota no grafo de um pacote sem rede que cubra os dois pontos (carro). */
async function rotaSemRede(pontos: LatLon[]): Promise<Rota | null> {
  const pk = pacotes.agora().find((p) => p.comRotas && pontos.every((x) => cobre(p, x, p.zMin)));
  if (!pk) return null;
  const j = await lerGrafo(pk.id);
  if (!j) return null;
  const g = construirGrafo(j);
  const perto = indiceEspacial(g);
  const linha: [number, number][] = [];
  let metros = 0, segundos = 0;
  for (let i = 1; i < pontos.length; i++) {
    const c = aEstrelaBidireccional(g, perto(pontos[i - 1]), perto(pontos[i]));
    if (!c) return null;
    linha.push(...linhaDoCaminho(g, c));
    metros += c.metros; segundos += c.custo;
  }
  const fim = pontos[pontos.length - 1];
  return {
    metros, segundos, linha, resumo: 'Calculada no telefone, sem rede', motor: 'local', evitou: {},
    manobras: [
      { tipo: 'depart', modificador: '', via: '', metros, segundos, local: pontos[0] },
      { tipo: 'arrive', modificador: '', via: '', metros: 0, segundos: 0, local: fim },
    ],
  };
}

export function PlaneadorRotas({ origem, destino, onRotas, onIniciar, onParagens }: {
  origem: PontoRota | null;
  destino: PontoRota;
  onRotas: (rotas: Rota[], escolhida: number) => void;
  onIniciar: (r: Rota, destino: PontoRota, paragens: PontoRota[], modo: Modo) => void;
  onParagens?: (p: LatLon[]) => void;
}) {
  const { theme } = useTheme();
  const p = prefs.usar();
  const [modo, setModo] = useState<ModoUi>('carro');
  const [paragens, setParagens] = useState<PontoRota[]>([]);
  const [partida, setPartida] = useState('agora');
  const [estado, setEstado] = useState<{ s: 'a-calcular' | 'ok' | 'erro'; rotas: Rota[]; nota?: string }>({ s: 'a-calcular', rotas: [] });
  const [escolhida, setEscolhida] = useState(0);
  const [opcoes, setOpcoes] = useState(false);
  const [juntar, setJuntar] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const evitar = p.evitar;
  const pontos = useMemo(() => (origem ? [origem, ...paragens, destino] : []), [origem, paragens, destino]);
  const modoRota: Modo = modo === 'transportes' ? 'pe' : modo;

  useEffect(() => { onParagens?.(paragens); }, [paragens]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!origem) return;
    let vivo = true;
    setEstado({ s: 'a-calcular', rotas: [] });
    setEscolhida(0);
    const chave = chaveRota(modoRota, pontos, modoRota === 'carro' ? evitar : {});
    (async () => {
      try {
        const r = await calcularRotas(modoRota, pontos, modoRota === 'carro' ? evitar : {});
        if (!vivo) return;
        if (!r.rotas.length) { setEstado({ s: 'erro', rotas: [], nota: 'Não há rota entre estes pontos.' }); return; }
        guardarRotas(chave, r.rotas);
        const pedidos = [evitar.portagens && 'portagens', evitar.autoestradas && 'auto-estradas', evitar.terraBatida && 'terra batida', evitar.ferries && 'ferries'].filter(Boolean);
        setEstado({ s: 'ok', rotas: r.rotas, nota: r.evitarNaoAplicado && pedidos.length ? `O servidor de rotas não aplicou todos os evitamentos pedidos (${pedidos.join(', ')}). Verifique o percurso.` : undefined });
      } catch {
        const guardada = (await rotasGuardadas.ler()).find((x) => x.chave === chave);
        if (guardada && vivo) { setEstado({ s: 'ok', rotas: guardada.rotas, nota: `Sem rede: rota guardada de ${fmtHora(guardada.at)}.` }); return; }
        const local = modoRota === 'carro' ? await rotaSemRede(pontos).catch(() => null) : null;
        if (!vivo) return;
        if (local) setEstado({ s: 'ok', rotas: [local], nota: 'Sem rede: rota calculada no telefone com o mapa descarregado. Sem instruções curva a curva.' });
        else setEstado({ s: 'erro', rotas: [], nota: 'O serviço de rotas não respondeu e não há rota guardada nem mapa sem rede desta zona.' });
      }
    })();
    return () => { vivo = false; };
  }, [origem?.lat, origem?.lon, destino.lat, destino.lon, modoRota, JSON.stringify(paragens), JSON.stringify(evitar), tentativa]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { onRotas(estado.rotas, escolhida); }, [estado.rotas, escolhida]); // eslint-disable-line react-hooks/exhaustive-deps

  const partidaMs = (PARTIDAS().find((x) => x[0] === partida) ?? PARTIDAS()[0])[2](Date.now());
  const nomes = etiquetar(estado.rotas);

  const optimizar = async () => {
    if (!origem || paragens.length < 2) return;
    const pts = [origem, ...paragens, destino];
    const tempos = await tabela(modoRota, pts);
    const o = optimizarParagens(tempos ?? matrizHaversine(pts), true);
    if (o.poupanca <= 0) { aviso(tMapas('rotas.ordem_actual_ja_melhor')); return; }
    setParagens(o.ordem.slice(1, -1).map((i) => pts[i]));
    tap('success');
    aviso(tMapas('rotas.ordem_optimizada_poupa_cerca', { v: tempos ? fmtMin(o.poupanca / 60) : fmtDistancia(o.poupanca) }));
  };

  if (!origem) {
    return <T size="apoio" muted>{tMapas('rotas.calcular_rota_autorize_localizacao')}</T>;
  }

  return (
    <View style={{ gap: ESPACO.l }}>
      <Segmented label={tMapas('rotas.modo_viagem')} options={MODOS_UI()} value={modo} onChange={(m) => setModo(m as ModoUi)} />
      <Card>
        <Row title={tMapas('rotas.partida')} subtitle={origem.nome} />
        {paragens.map((x, i) => (
          <Row key={`${x.lat},${x.lon},${i}`} title={tMapas('rotas.paragem', { v: i + 1 })} subtitle={x.nome} onPress={() => setParagens(paragens.filter((_, k) => k !== i))} accessibilityHint={tMapas('rotas.retira_esta_paragem')} />
        ))}
        <Row title={tMapas('rotas.destino')} subtitle={destino.nome} />
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: ESPACO.s }}>
        {modo !== 'transportes' && paragens.length < 8 && <Button kind="ghost" size="s" label={tMapas('rotas.juntar_paragem')} onPress={() => setJuntar(true)} />}
        {paragens.length >= 2 && <Button kind="ghost" size="s" label={tMapas('rotas.optimizar_ordem')} onPress={optimizar} />}
        {modo === 'carro' && <Button kind="ghost" size="s" label={tMapas('rotas.opcoes_rota')} onPress={() => setOpcoes(true)} />}
      </View>
      {modo !== 'transportes' && (
        <Chips>
          {PARTIDAS().map(([k, n]) => <Chip key={k} label={n} active={partida === k} onPress={() => setPartida(k)} />)}
        </Chips>
      )}

      {modo === 'transportes' ? (
        <Transportes origem={origem} destino={destino} />
      ) : estado.s === 'a-calcular' ? (
        <Loading label={tMapas('rotas.calcular_rotas')} />
      ) : estado.s === 'erro' ? (
        <View style={{ gap: ESPACO.s }}>
          <T size="apoio">{tMapas('rotas.linha_recta', { v: fmtDistancia(haversineM(origem, destino)) })}</T>
          <T size="nota" muted>{estado.nota}</T>
          <View style={{ flexDirection: 'row' }}><Button kind="ghost" label={tMapas('rotas.tentar_novo')} onPress={() => setTentativa((t) => t + 1)} /></View>
        </View>
      ) : (
        <View style={{ gap: ESPACO.s }}>
          {estado.rotas.map((r, i) => {
            const s = modo === 'carro' ? etaDeDuracao(r.segundos, partidaMs, perfil) : r.segundos;
            const sel = i === escolhida;
            return (
              <Card key={i} tone={sel ? 'invert' : 'card'} onPress={() => { setEscolhida(i); }} accessibilityLabel={tMapas('rotas.chegada', { v: nomes[i], v2: fmtMin(s / 60), v3: fmtDistancia(r.metros), v4: fmtHora(partidaMs + s * 1000) })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: ESPACO.m }}>
                  <View style={{ flex: 1, gap: ESPACO.xs }}>
                    <Dot size={28} color={sel ? theme.onInvert : theme.ink}>{fmtMin(s / 60)}</Dot>
                    <T size="apoio" style={{ color: sel ? theme.onInvert : theme.muted }} numberOfLines={1}>{tMapas('rotas.chegada_2', { v: fmtHora(partidaMs + s * 1000), v2: fmtDistancia(r.metros) })}</T>
                    {!!r.resumo && <T size="nota" style={{ color: sel ? theme.onInvert : theme.muted }} numberOfLines={1}>{tMapas('rotas.por', { resumo: r.resumo })}</T>}
                  </View>
                  <Badge label={nomes[i]} tone={sel ? 'accent' : 'neutral'} />
                </View>
              </Card>
            );
          })}
          {modo === 'carro' && <T size="legenda" muted>{tMapas('rotas.tempo_perfil_transito_omissao')}</T>}
          {!!estado.nota && <T size="nota" muted>{estado.nota}</T>}
          {estado.rotas[escolhida] && (
            <Button label={modo === 'pe' ? tMapas('rotas.comecar_caminhar') : tMapas('rotas.iniciar_navegacao')} onPress={() => onIniciar(estado.rotas[escolhida], destino, paragens, modoRota)} />
          )}
        </View>
      )}

      <Sheet visible={opcoes} onClose={() => setOpcoes(false)} title={tMapas('rotas.opcoes_rota')} subtitle={tMapas('rotas.aplicam_rotas_carro')}>
        <SwitchRow title={tMapas('rotas.evitar_portagens')} value={evitar.portagens} onValueChange={(v) => mudarPrefs({ evitar: { ...evitar, portagens: v } })} />
        <SwitchRow title={tMapas('rotas.evitar_auto_estradas')} value={evitar.autoestradas} onValueChange={(v) => mudarPrefs({ evitar: { ...evitar, autoestradas: v } })} />
        <SwitchRow title={tMapas('rotas.evitar_terra_batida')} subtitle={tMapas('rotas.so_servidor_valhalla_configurado')} value={evitar.terraBatida} onValueChange={(v) => mudarPrefs({ evitar: { ...evitar, terraBatida: v } })} />
        <SwitchRow title={tMapas('rotas.evitar_ferries')} value={evitar.ferries} onValueChange={(v) => mudarPrefs({ evitar: { ...evitar, ferries: v } })} />
      </Sheet>
      <JuntarParagem visible={juntar} perto={origem} onClose={() => setJuntar(false)} onEscolher={(x) => { setParagens([...paragens, x]); setJuntar(false); }} />
    </View>
  );
}

function JuntarParagem({ visible, perto, onClose, onEscolher }: { visible: boolean; perto: LatLon; onClose: () => void; onEscolher: (p: PontoRota) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Hit[] | null>(null);
  const [erro, setErro] = useState(false);
  const ir = async () => {
    const t = q.trim();
    if (!t) return;
    setRes(null); setErro(false);
    try { setRes((await procurar(t, perto)).slice(0, 8)); } catch { setErro(true); setRes([]); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={tMapas('rotas.juntar_paragem')}>
      <SearchField value={q} onChangeText={setQ} onSubmit={ir} placeholder={tMapas('rotas.lugar_ou_morada')} />
      {erro && <T size="nota" muted>{tMapas('rotas.pesquisa_falhou_verifique_ligacao')}</T>}
      {(res ?? []).map((h) => (
        <Row key={h.place_id} title={h.name || h.display_name.split(',')[0]} subtitle={h.display_name.split(',').slice(1, 3).join(',').trim()}
          onPress={() => onEscolher({ nome: h.name || h.display_name.split(',')[0], lat: +h.lat, lon: +h.lon })} />
      ))}
    </Sheet>
  );
}

/** Transportes públicos: paragens do OpenStreetMap perto da partida e do destino e as linhas que as servem. */
function Transportes({ origem, destino }: { origem: PontoRota; destino: PontoRota }) {
  const [d, setD] = useState<{ o: Paragem[]; f: Paragem[] } | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    setD(null); setErro(false);
    Promise.all([paragensPerto(origem), paragensPerto(destino)])
      .then(([o, f]) => { if (vivo) setD({ o: o.slice(0, 6), f: f.slice(0, 6) }); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [origem.lat, origem.lon, destino.lat, destino.lon]);
  if (erro) return <T size="nota" muted>{tMapas('rotas.nao_consegui_ler_paragens')}</T>;
  if (!d) return <Loading label={tMapas('rotas.procurar_paragens')} />;
  const linhasO = new Set(d.o.flatMap((x) => x.linhas));
  const comuns = [...new Set(d.f.flatMap((x) => x.linhas))].filter((l) => linhasO.has(l));
  const lista = (ps: Paragem[]) => ps.length
    ? ps.map((x) => <Row key={x.id} title={x.nome} subtitle={tMapas('rotas.min_pe', { tipos: x.tipos.join(', '), v: minutosAPe(x.distM), v2: x.linhas.length ? `, ${x.linhas.slice(0, 3).join('; ')}` : '' })} />)
    : <T size="nota" muted>{tMapas('rotas.sem_paragens_registadas_openstreetmap')}</T>;
  return (
    <View style={{ gap: ESPACO.m }}>
      {comuns.length > 0 && <Card><Row title={tMapas('rotas.linhas_servem_partida_destino')} subtitle={comuns.slice(0, 5).join('; ')} /></Card>}
      <SectionTitle>{tMapas('rotas.perto_partida')}</SectionTitle>
      {lista(d.o)}
      <SectionTitle>{tMapas('rotas.perto_destino')}</SectionTitle>
      {lista(d.f)}
      <T size="legenda" muted>{tMapas('rotas.paragens_linhas_openstreetmap_autocarro')}</T>
    </View>
  );
}

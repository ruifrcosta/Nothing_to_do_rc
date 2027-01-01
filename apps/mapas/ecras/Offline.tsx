/*
 * Mapas sem rede: zonas sugeridas e a zona visível, estimativa do tamanho antes de descarregar, descarga por
 * partes (cada parte começa por um toque, como pedem os termos do OpenFreeMap), espaço livre e apagar.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ESPACO, EmptyState, Progress, Row, Screen, SectionTitle, T, alerta, aviso, tap } from '@nothing/ui/componentes';
import { estimar, fmtBytes, niveisPorOmissao, planear, ZONAS, type PacoteGuardado, type Parte, type Zona } from '@nothing/services/mapas/offline';
import type { Caixa } from '@nothing/services/mapas/geo';
import { apagarPacote, descarregarExtras, descarregarParte, disponivel, espacoLivre, novoPacote, pacotes } from '../offlineStore';

type EmCurso = { id: string; parte: number; feitos: number; total: number; bytes: number } | null;
const partesDe = new Map<string, Parte[]>();

export function OfflineScreen({ params }: { params?: Record<string, unknown> }) {
  const lista = pacotes.usar();
  const [livre, setLivre] = useState<number | null>(null);
  const [curso, setCurso] = useState<EmCurso>(null);
  const cancelar = useRef(false);
  const visivel = Array.isArray(params?.caixa) && (params!.caixa as number[]).length === 4 ? (params!.caixa as Caixa) : null;
  useEffect(() => { espacoLivre().then(setLivre); }, [lista.length]);

  const zonas: Zona[] = visivel ? [{ id: 'visivel', nome: 'Zona visível no mapa', caixa: visivel, centro: { lat: (visivel[1] + visivel[3]) / 2, lon: (visivel[0] + visivel[2]) / 2 } }, ...ZONAS] : ZONAS;

  const criar = (z: Zona) => {
    const [z0, z1] = niveisPorOmissao(z.caixa);
    const e = estimar(z.caixa, z0, z1);
    const partes = planear(z.caixa, z0, z1);
    const falta = livre != null && e.bytes * 1.2 > livre;
    alerta(`Descarregar ${z.nome}?`, `Cerca de ${fmtBytes(e.bytes)} em ${partes.length} ${partes.length === 1 ? 'parte' : 'partes'}, até ao nível ${z1}. ${falta ? 'Pode não haver espaço livre suficiente. ' : ''}Cada parte começa com um toque seu.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Preparar', onPress: () => { const r = novoPacote(z.nome, z.caixa, z0, z1); partesDe.set(r.pacote.id, r.partes); tap('success'); } },
    ]);
  };

  const continuar = async (p: PacoteGuardado) => {
    const partes = partesDe.get(p.id) ?? planear(p.caixa, p.zMin, p.zMax);
    partesDe.set(p.id, partes);
    const i = p.partesFeitas;
    if (i >= partes.length) return;
    cancelar.current = false;
    setCurso({ id: p.id, parte: i, feitos: 0, total: partes[i].mosaicos, bytes: 0 });
    try {
      await descarregarParte(p, partes[i], (x) => setCurso({ id: p.id, parte: i, ...x }), () => cancelar.current);
      if (!cancelar.current && i + 1 >= partes.length && (p.comPesquisa || p.comRotas)) {
        setCurso({ id: p.id, parte: i, feitos: 1, total: 1, bytes: 0 });
        const x = await descarregarExtras(p).catch(() => null);
        aviso(x ? `Pronto sem rede: ${x.lugares} lugares para pesquisar${p.comRotas ? ` e ${x.nos} cruzamentos para rotas` : ''}` : 'Mapa guardado. A pesquisa sem rede falhou; tente de novo mais tarde.');
      }
    } catch { aviso('A descarga falhou. Verifique a ligação e continue mais tarde.'); }
    setCurso(null);
  };

  const apagar = (p: PacoteGuardado) => alerta(`Apagar ${p.nome}?`, `Liberta cerca de ${fmtBytes(p.bytes)}. O mapa desta zona deixa de funcionar sem rede.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { apagarPacote(p.id).then(() => aviso('Mapa apagado')); } },
  ]);

  return (
    <Screen title="Mapas sem rede" subtitle={livre != null ? `${fmtBytes(livre)} livres no telefone` : undefined}>
      {!disponivel && <Card><T size="apoio" muted>Os mapas sem rede só funcionam na app instalada no telefone.</T></Card>}
      <T size="apoio" muted>O mapa guarda as linhas da zona até ao nível 14 e amplia-as sem perder nitidez. Em zonas do tamanho de uma cidade guarda também a pesquisa de lugares e as rotas de carro.</T>
      {lista.length > 0 && (
        <View>
          <SectionTitle>Guardados</SectionTitle>
          <Card>
            {lista.map((p) => {
              const c = curso?.id === p.id ? curso : null;
              const completo = p.partesFeitas >= p.partesTotal;
              return (
                <View key={p.id} style={{ paddingVertical: ESPACO.s, gap: ESPACO.s }}>
                  <Row title={p.nome} subtitle={completo ? `${fmtBytes(p.bytes)}, pronto sem rede${p.comRotas ? ', com rotas' : ''}` : `Parte ${p.partesFeitas + 1} de ${p.partesTotal} por descarregar`} />
                  {c && <Progress value={c.total ? c.feitos / c.total : 0} label={`Parte ${c.parte + 1}: ${c.feitos} de ${c.total} mosaicos`} />}
                  <View style={{ flexDirection: 'row', gap: ESPACO.s, flexWrap: 'wrap' }}>
                    {!completo && !c && <Button size="s" label={p.partesFeitas ? `Descarregar a parte ${p.partesFeitas + 1}` : 'Descarregar'} onPress={() => continuar(p)} disabled={!!curso || !disponivel} />}
                    {c && <Button kind="ghost" size="s" label="Parar" onPress={() => { cancelar.current = true; }} />}
                    {!c && <Button kind="danger" size="s" label="Apagar" onPress={() => apagar(p)} />}
                  </View>
                </View>
              );
            })}
          </Card>
        </View>
      )}
      <View>
        <SectionTitle>Zonas</SectionTitle>
        {zonas.length === 0 ? <EmptyState title="Sem zonas" hint="Mova o mapa para a zona que quer guardar." /> : (
          <Card>
            {zonas.map((z) => {
              const [z0, z1] = niveisPorOmissao(z.caixa);
              const e = estimar(z.caixa, z0, z1);
              return <Row key={z.id} title={z.nome} subtitle={`Cerca de ${fmtBytes(e.bytes)}, até ao nível ${z1}`} onPress={() => criar(z)} accessibilityHint="Prepara a descarga desta zona" />;
            })}
          </Card>
        )}
      </View>
      <T size="legenda" muted>Mosaicos do OpenFreeMap (dados © colaboradores do OpenStreetMap, OpenMapTiles). Cada parte tem no máximo 3000 mosaicos e 50 MB, como pedem os termos do OpenFreeMap. A pesquisa e as rotas sem rede vêm do Overpass.</T>
    </Screen>
  );
}

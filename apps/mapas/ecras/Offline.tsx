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
import { tMapas } from '../i18n';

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
    alerta(tMapas('offline.descarregar', { nome: z.nome }), tMapas('offline.cerca_ate_ao_nivel', { v: fmtBytes(e.bytes), partesLength: partes.length, v2: partes.length === 1 ? 'parte' : 'partes', z1, v3: falta ? tMapas('offline.pode_nao_haver_espaco') : '' }), [
      { text: tMapas('offline.cancelar'), style: 'cancel' },
      { text: tMapas('offline.preparar'), onPress: () => { const r = novoPacote(z.nome, z.caixa, z0, z1); partesDe.set(r.pacote.id, r.partes); tap('success'); } },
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
        aviso(x ? tMapas('offline.pronto_sem_rede_lugares', { lugares: x.lugares, v: p.comRotas ? tMapas('offline.cruzamentos_rotas', { nos: x.nos }) : '' }) : tMapas('offline.mapa_guardado_pesquisa_sem'));
      }
    } catch { aviso(tMapas('offline.descarga_falhou_verifique_ligacao')); }
    setCurso(null);
  };

  const apagar = (p: PacoteGuardado) => alerta(tMapas('offline.apagar', { nome: p.nome }), tMapas('offline.liberta_cerca_mapa_desta', { v: fmtBytes(p.bytes) }), [
    { text: tMapas('offline.cancelar'), style: 'cancel' },
    { text: tMapas('offline.apagar_2'), style: 'destructive', onPress: () => { apagarPacote(p.id).then(() => aviso(tMapas('offline.mapa_apagado'))); } },
  ]);

  return (
    <Screen title={tMapas('offline.mapas_sem_rede')} subtitle={livre != null ? tMapas('offline.livres_telefone', { v: fmtBytes(livre) }) : undefined}>
      {!disponivel && <Card><T size="apoio" muted>{tMapas('offline.mapas_sem_rede_so')}</T></Card>}
      <T size="apoio" muted>{tMapas('offline.mapa_guarda_linhas_zona')}</T>
      {lista.length > 0 && (
        <View>
          <SectionTitle>{tMapas('offline.guardados')}</SectionTitle>
          <Card>
            {lista.map((p) => {
              const c = curso?.id === p.id ? curso : null;
              const completo = p.partesFeitas >= p.partesTotal;
              return (
                <View key={p.id} style={{ paddingVertical: ESPACO.s, gap: ESPACO.s }}>
                  <Row title={p.nome} subtitle={completo ? tMapas('offline.pronto_sem_rede', { v: fmtBytes(p.bytes), v2: p.comRotas ? tMapas('offline.rotas') : '' }) : tMapas('offline.parte_descarregar', { v: p.partesFeitas + 1, partesTotal: p.partesTotal })} />
                  {c && <Progress value={c.total ? c.feitos / c.total : 0} label={tMapas('offline.parte_mosaicos', { v: c.parte + 1, feitos: c.feitos, cTotal: c.total })} />}
                  <View style={{ flexDirection: 'row', gap: ESPACO.s, flexWrap: 'wrap' }}>
                    {!completo && !c && <Button size="s" label={p.partesFeitas ? tMapas('offline.descarregar_parte', { v: p.partesFeitas + 1 }) : tMapas('offline.descarregar_2')} onPress={() => continuar(p)} disabled={!!curso || !disponivel} />}
                    {c && <Button kind="ghost" size="s" label={tMapas('offline.parar')} onPress={() => { cancelar.current = true; }} />}
                    {!c && <Button kind="danger" size="s" label={tMapas('offline.apagar_2')} onPress={() => apagar(p)} />}
                  </View>
                </View>
              );
            })}
          </Card>
        </View>
      )}
      <View>
        <SectionTitle>{tMapas('offline.zonas')}</SectionTitle>
        {zonas.length === 0 ? <EmptyState title={tMapas('offline.sem_zonas')} hint={tMapas('offline.mova_mapa_zona_quer')} /> : (
          <Card>
            {zonas.map((z) => {
              const [z0, z1] = niveisPorOmissao(z.caixa);
              const e = estimar(z.caixa, z0, z1);
              return <Row key={z.id} title={z.nome} subtitle={tMapas('offline.cerca_ate_ao_nivel_2', { v: fmtBytes(e.bytes), z1 })} onPress={() => criar(z)} accessibilityHint={tMapas('offline.prepara_descarga_desta_zona')} />;
            })}
          </Card>
        )}
      </View>
      <T size="legenda" muted>{tMapas('offline.mosaicos_openfreemap_dados_colaboradores')}</T>
    </Screen>
  );
}

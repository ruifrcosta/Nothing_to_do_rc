// Carteira: cartões de cliente e de sócio (supermercado, farmácia, ginásio, biblioteca), guardados só no telefone.
// Mostra o código em ecrã grande, sobre papel, para o leitor da caixa; o número fica sempre legível por baixo.
import React, { useEffect, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Fab, Row, Screen, SearchField, Sheet, T, tap, alerta, aviso, MEDIA } from '@nothing/ui/componentes';
import { qrMatriz } from '@nothing/services/familia/qr';
import { FORMATO_NOME, barras, blocos, marcarUso, numeroLegivel, ordenarCartoes, problemaNumero, procurarCartoes, sugerirFormato, type Cartao, type Formato } from './codigos';
import { apagarCartao, existeCartao, guardarCartao, novoCartao, useCartoes } from './cartoesStore';

export { useCartoes };

/** Código desenhado com vistas sobre papel: barras em blocos, QR em linhas. */
function Codigo({ c, largura }: { c: Cartao; largura: number }) {
  const mod = useMemo(() => barras(c.numero, c.formato), [c.numero, c.formato]);
  const qr = useMemo(() => { if (c.formato !== 'qr') return null; try { return qrMatriz(c.numero); } catch { return null; } }, [c.numero, c.formato]);
  if (c.formato === 'qr' && qr) {
    const n = qr.length + 8;
    const lado = Math.min(largura, 300);
    const px = lado / n;
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={`Código QR do cartão ${c.nome}`} style={{ width: lado, height: lado, backgroundColor: MEDIA.papel, borderRadius: 12, alignSelf: 'center' }}>
        {qr.map((linha, y) => blocos(linha.map((b) => (b ? '1' : '0')).join('')).map(([x, w]) => (
          <View key={`${y}-${x}`} style={{ position: 'absolute', left: (x + 4) * px, top: (y + 4) * px, width: w * px + 0.5, height: px + 0.5, backgroundColor: MEDIA.tinta }} />
        )))}
      </View>
    );
  }
  if (mod) {
    const quieto = 10;
    const total = mod.length + quieto * 2;
    const px = largura / total;
    const alto = Math.max(96, Math.min(160, largura * 0.42));
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={`Código de barras do cartão ${c.nome}`} style={{ width: largura, height: alto + 24, backgroundColor: MEDIA.papel, borderRadius: 12, alignSelf: 'center' }}>
        {blocos(mod).map(([x, w]) => (
          <View key={x} style={{ position: 'absolute', left: (x + quieto) * px, top: 12, width: w * px + 0.3, height: alto, backgroundColor: MEDIA.tinta }} />
        ))}
      </View>
    );
  }
  if (c.formato === 'texto') return null;
  return <T muted style={{ textAlign: 'center' }}>Este número não dá um código válido. Mostre o número na caixa ou mude o tipo de código em Editar.</T>;
}

/** Lista dos cartões: os mais usados primeiro, com pesquisa a partir de seis. */
export function CartoesScreen() {
  const { go } = useNav();
  const lista = useCartoes();
  const [q, setQ] = useState('');
  const [editar, setEditar] = useState<Cartao | null>(null);
  const vis = useMemo(() => procurarCartoes(ordenarCartoes(lista), q), [lista, q]);
  return (
    <Screen title="Cartões de cliente" subtitle="Guardados só neste telefone">
      {lista.length >= 6 && <SearchField value={q} onChangeText={setQ} placeholder="Procurar cartão" />}
      {lista.length === 0 ? (
        <EmptyState title="Ainda sem cartões" hint="Junte os cartões do supermercado, da farmácia ou do ginásio e mostre o código na caixa sem levar a carteira." action={{ label: 'Juntar cartão', onPress: () => setEditar(novoCartao()) }} />
      ) : vis.length === 0 ? <EmptyState title="Nenhum cartão encontrado" hint="Experimente outro nome ou parte do número." /> : (
        <Card>
          {vis.map((c) => <Row key={c.id} title={c.nome} subtitle={`${FORMATO_NOME[c.formato]}, ${numeroLegivel(c.numero)}`} onPress={() => go('wallet', 'cartao', { id: c.id })} onLongPress={() => setEditar(c)} accessibilityHint="Abre o código. Mantenha premido para editar." />)}
        </Card>
      )}
      {lista.length > 0 && <T size={12} muted style={{ paddingEnd: 72 }}>Os cartões mais usados ficam no topo. Mantenha premido um cartão para o editar.</T>}
      {lista.length > 0 && <Fab label="Juntar cartão" onPress={() => setEditar(novoCartao())} />}
      <EditorCartao cartao={editar} onClose={() => setEditar(null)} />
    </Screen>
  );
}

/** Um cartão em ecrã grande, para mostrar na caixa. */
export function CartaoScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const { width } = useWindowDimensions();
  const lista = useCartoes();
  const c = lista.find((x) => x.id === params.id);
  const [editar, setEditar] = useState<Cartao | null>(null);
  useEffect(() => { if (c) guardarCartao(marcarUso(c, Date.now())); }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return <Screen title="Cartão"><EmptyState title="Cartão não encontrado" hint="Pode ter sido apagado." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  const apagar = () => alerta(`Apagar o cartão ${c.nome}?`, 'Sai só deste telefone. O cartão verdadeiro continua válido.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { const r = apagarCartao(c.id); back(); if (r) aviso('Cartão apagado', { label: 'Desfazer', run: () => guardarCartao(r) }); } },
  ]);
  return (
    <Screen title={c.nome}>
      <Codigo c={c} largura={Math.min(width - 40, 420)} />
      <Dot size={c.numero.length > 24 ? 18 : 28} style={{ textAlign: 'center' }} selectable accessibilityLabel={`Número ${c.numero.split('').join(' ')}`}>{numeroLegivel(c.numero)}</Dot>
      {!!c.nota && <T muted style={{ textAlign: 'center' }}>{c.nota}</T>}
      <T size={12} muted style={{ textAlign: 'center' }}>Suba o brilho do ecrã se o leitor da caixa não ler o código.</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Editar" onPress={() => setEditar(c)} style={{ flex: 1 }} />
        <Button kind="ghost" label="Apagar" onPress={apagar} style={{ flex: 1 }} />
      </View>
      <EditorCartao cartao={editar} onClose={() => setEditar(null)} />
    </Screen>
  );
}

function EditorCartao({ cartao, onClose }: { cartao: Cartao | null; onClose: () => void }) {
  const [c, setC] = useState<Cartao | null>(cartao);
  const [tocouFormato, setTocouFormato] = useState(false);
  useEffect(() => { setC(cartao); setTocouFormato(false); }, [cartao]);
  const novo = !!cartao && !existeCartao(cartao.id);
  const erro = c && c.numero.trim() ? problemaNumero(c.numero, c.formato) : null;
  const pronto = !!c && !!c.nome.trim() && !!c.numero.trim() && !erro;
  const guardar = () => {
    if (!c || !pronto) return;
    guardarCartao({ ...c, nome: c.nome.trim(), numero: c.formato === 'ean13' ? c.numero.replace(/\s/g, '') : c.numero.trim(), nota: c.nota.trim() });
    tap('success');
    onClose();
  };
  return (
    <Sheet visible={!!cartao} onClose={onClose} title={novo ? 'Juntar cartão' : 'Editar cartão'}>
      {c && (
        <>
          <Field label="Nome" value={c.nome} onChangeText={(v) => setC({ ...c, nome: v.slice(0, 40) })} placeholder="Por exemplo, Kero ou Farmácia" autoFocus={novo} />
          <Field label="Número do cartão" value={c.numero} autoCapitalize="characters"
            onChangeText={(v) => setC({ ...c, numero: v.slice(0, 300), formato: tocouFormato ? c.formato : sugerirFormato(v) })}
            error={erro ?? undefined} helper={erro ? undefined : 'O número que está por baixo do código de barras.'} />
          <T size={13} muted>Tipo de código</T>
          <Chips wrap>
            {(Object.keys(FORMATO_NOME) as Formato[]).map((f) => <Chip key={f} label={FORMATO_NOME[f]} active={c.formato === f} onPress={() => { setTocouFormato(true); setC({ ...c, formato: f }); }} />)}
          </Chips>
          <Field label="Nota (opcional)" value={c.nota} onChangeText={(v) => setC({ ...c, nota: v.slice(0, 120) })} placeholder="Por exemplo, pontos ou validade" />
          <Button label={novo ? 'Juntar cartão' : 'Guardar'} disabled={!pronto} onPress={guardar} />
        </>
      )}
    </Sheet>
  );
}

import React, { useEffect, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Chevron, Field, IconButton, Row, Segmented, Sheet, Switch, T, aviso } from '@nothing/ui/componentes';
import {
  CATEGORIAS, categoriaAutomatica, chaveDe, completarOrdem, moverNaOrdem, moverPara, nomeDa, nomeOriginal,
  type AppParaCategoria, type CatId,
} from './categorias';
import { setArrumacao, useArrumacao } from './estado';
import { tLauncher } from '../../i18n';

/*
 * Folhas da gaveta por categorias: Mover para categoria (no menu de uma app), Gerir uma categoria (nome,
 * esconder) e Gerir categorias (todas: ordem, mostrar ou esconder, nomes). Tudo guardado no telefone.
 */

/** Ponto da escolha actual, à direita de uma linha. */
function Escolhida({ on }: { on: boolean }) {
  const { theme } = useTheme();
  return <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? theme.accent : 'transparent', borderWidth: on ? 0 : 1, borderColor: theme.line }} />;
}

/** Mover uma app para outra categoria. A categoria automática aparece marcada e repõe a escolha do FDAIE. */
export function MoverFolha({ app, actual, onFechar }: { app: (AppParaCategoria & { label: string }) | null; actual: CatId | null; onFechar: () => void }) {
  const a = useArrumacao();
  const { height } = useWindowDimensions();
  if (!app) return null;
  const auto = categoriaAutomatica(app).cat;
  const escolher = (c: CatId) => {
    const antes = a.mover[chaveDe(app)];
    setArrumacao((x) => moverPara(x, app, c)).catch(() => {});
    onFechar();
    if (c !== actual) {
      aviso(`${app.label} em ${nomeDa(c, a)}`, {
        label: tLauncher('gaveta_gerir.desfazer'),
        run: () => { setArrumacao((x) => ({ ...x, mover: antes ? { ...x.mover, [chaveDe(app)]: antes } : Object.fromEntries(Object.entries(x.mover).filter(([k]) => k !== chaveDe(app))) })).catch(() => {}); },
      });
    }
  };
  return (
    <Sheet visible onClose={onFechar} title={tLauncher('gaveta_gerir.mover_categoria')} subtitle={tLauncher('gaveta_gerir.marcada_automatica_fdaie_escolhe', { appLabel: app.label })}>
      <ScrollView style={{ maxHeight: height * 0.6 }} keyboardShouldPersistTaps="handled">
        {CATEGORIAS.map((c) => (
          <Row key={c.id} title={nomeDa(c.id, a)} value={c.id === auto ? tLauncher('gaveta_gerir.automatica') : undefined} right={<Escolhida on={c.id === actual} />} onPress={() => escolher(c.id)} />
        ))}
      </ScrollView>
    </Sheet>
  );
}

/** Nome e visibilidade de uma categoria (toque sem largar no nome do mosaico). */
export function GerirCategoria({ id, onFechar, onTodas }: { id: CatId | null; onFechar: () => void; onTodas: () => void }) {
  const a = useArrumacao();
  const [nome, setNome] = useState('');
  useEffect(() => { if (id) setNome(nomeDa(id, a)); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id) return null;
  const guardar = () => {
    const n = nome.trim();
    setArrumacao((x) => {
      const nomes = { ...x.nomes };
      if (!n || n === nomeOriginal(id)) delete nomes[id]; else nomes[id] = n;
      return { ...x, nomes };
    }).catch(() => {});
  };
  const esconder = () => {
    guardar();
    setArrumacao((x) => ({ ...x, escondidas: [...x.escondidas, id] })).catch(() => {});
    onFechar();
    aviso(`${nomeDa(id, a)} escondida`, { label: tLauncher('gaveta_gerir.desfazer'), run: () => { setArrumacao((x) => ({ ...x, escondidas: x.escondidas.filter((c) => c !== id) })).catch(() => {}); } });
  };
  return (
    <Sheet visible onClose={() => { guardar(); onFechar(); }} title={tLauncher('gaveta_gerir.categoria')} subtitle={tLauncher('gaveta_gerir.apps_categoria_escondida_continuam')}>
      <Field label={tLauncher('gaveta_gerir.nome')} value={nome} onChangeText={setNome} onSubmitEditing={guardar} onEndEditing={guardar} maxLength={30} returnKeyType="done" clearable accessibilityLabel={tLauncher('gaveta_gerir.nome_categoria')} />
      {a.nomes[id] && <Row title={tLauncher('gaveta_gerir.repor_nome')} subtitle={nomeOriginal(id)} onPress={() => { setNome(nomeOriginal(id)); setArrumacao((x) => { const nomes = { ...x.nomes }; delete nomes[id]; return { ...x, nomes }; }).catch(() => {}); }} />}
      <Row title={tLauncher('gaveta_gerir.esconder_esta_categoria')} onPress={esconder} />
      <Row title={tLauncher('gaveta_gerir.todas_categorias')} subtitle={tLauncher('gaveta_gerir.ordem_nomes_categorias_escondidas')} onPress={() => { guardar(); onFechar(); onTodas(); }} />
    </Sheet>
  );
}

/** Todas as categorias: ordem (pelo uso ou escolhida), mostrar ou esconder, nomes, e repor tudo. */
export function GerirCategorias({ aberta, onFechar, contagem }: { aberta: boolean; onFechar: () => void; contagem?: Partial<Record<CatId, number>> }) {
  const { theme } = useTheme();
  const { height } = useWindowDimensions();
  const a = useArrumacao();
  const [aEditar, setAEditar] = useState<CatId | null>(null);
  const [nome, setNome] = useState('');
  if (!aberta) return null;
  const ordem = completarOrdem(a.ordem ?? []);
  const escolhida = !!a.ordem;
  const guardarNome = () => {
    if (!aEditar) return;
    const id = aEditar;
    const n = nome.trim();
    setArrumacao((x) => { const nomes = { ...x.nomes }; if (!n || n === nomeOriginal(id)) delete nomes[id]; else nomes[id] = n; return { ...x, nomes }; }).catch(() => {});
    setAEditar(null);
  };
  const seta = (rot: string) => <View style={{ transform: [{ rotate: rot }] }}><Chevron color={theme.ink} /></View>;
  return (
    <Sheet visible onClose={() => { guardarNome(); onFechar(); }} title={tLauncher('gaveta_gerir.categorias_gaveta')} subtitle={tLauncher('gaveta_gerir.muda_logo_sem_aplicar')}>
      <Segmented label={tLauncher('gaveta_gerir.ordem_categorias')} options={[['uso', tLauncher('gaveta_gerir.pelo_uso')], ['minha', tLauncher('gaveta_gerir.minha_ordem')]] as const} value={escolhida ? 'minha' : 'uso'}
        onChange={(k) => setArrumacao({ ordem: k === 'minha' ? ordem : null }).catch(() => {})} />
      <ScrollView style={{ maxHeight: height * 0.52 }} keyboardShouldPersistTaps="handled">
        {ordem.map((id, i) => {
          const vis = !a.escondidas.includes(id);
          const n = contagem?.[id];
          if (aEditar === id) {
            return (
              <View key={id} style={{ gap: 8, paddingVertical: 8 }}>
                <Field label={tLauncher('gaveta_gerir.nome_2', { v: nomeOriginal(id) })} value={nome} onChangeText={setNome} onSubmitEditing={guardarNome} maxLength={30} autoFocus returnKeyType="done" clearable />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}><Button kind="ghost" label={tLauncher('gaveta_gerir.cancelar')} onPress={() => setAEditar(null)} /></View>
                  <View style={{ flex: 1 }}><Button kind="solid" label={tLauncher('gaveta_gerir.guardar')} onPress={guardarNome} /></View>
                </View>
              </View>
            );
          }
          return (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56 }}>
              <View style={{ flex: 1 }}>
                <Row title={nomeDa(id, a)} subtitle={[a.nomes[id] ? nomeOriginal(id) : '', n !== undefined ? (n === 1 ? tLauncher('gaveta_gerir.1_app') : `${n} apps`) : ''].filter(Boolean).join('. ') || undefined}
                  right={<View />} onPress={() => { setNome(nomeDa(id, a)); setAEditar(id); }} accessibilityHint={tLauncher('gaveta_gerir.toque_mudar_nome')} />
              </View>
              {escolhida && (
                <>
                  <IconButton label={tLauncher('gaveta_gerir.subir', { v: nomeDa(id, a) })} size={36} kind="nu" disabled={i === 0} haptic="select" onPress={() => setArrumacao({ ordem: moverNaOrdem(ordem, id, -1) }).catch(() => {})}>{seta('-90deg')}</IconButton>
                  <IconButton label={tLauncher('gaveta_gerir.descer', { v: nomeDa(id, a) })} size={36} kind="nu" disabled={i === ordem.length - 1} haptic="select" onPress={() => setArrumacao({ ordem: moverNaOrdem(ordem, id, 1) }).catch(() => {})}>{seta('90deg')}</IconButton>
                </>
              )}
              <Switch label={tLauncher('gaveta_gerir.mostrar', { v: nomeDa(id, a) })} value={vis} onValueChange={(v) => { setArrumacao((x) => ({ ...x, escondidas: v ? x.escondidas.filter((c) => c !== id) : [...x.escondidas, id] })).catch(() => {}); }} />
            </View>
          );
        })}
      </ScrollView>
      <T size="nota" muted>{tLauncher('gaveta_gerir.toque_nome_mudar_apps', { length: Object.keys(a.mover).length })}</T>
      <Row title={tLauncher('gaveta_gerir.repor_categorias')} subtitle={tLauncher('gaveta_gerir.nomes_ordem_categorias_escondidas')} destructive
        onPress={() => {
          const antes = a;
          setArrumacao((x) => ({ ...x, mover: {}, nomes: {}, escondidas: [], ordem: null })).catch(() => {});
          aviso(tLauncher('gaveta_gerir.categorias_repostas'), { label: tLauncher('gaveta_gerir.desfazer'), run: () => { setArrumacao(antes).catch(() => {}); } });
        }} />
    </Sheet>
  );
}

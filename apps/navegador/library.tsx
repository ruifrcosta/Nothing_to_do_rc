import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { Button, Card, Chip, EmptyState, Row, Screen, SearchField, SectionTitle, T, tap } from '@nothing/ui/kit';
import { ReaderView } from '@nothing/ui/reader';
import { ENGINES, hostOf } from '@nothing/services/web/engine';
import { ZOOMS, dayLabel, favourites, history, prefs, type Visit } from './store';

/** Botão pequeno para retirar uma linha (cruz desenhada com linhas finas). */
function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={10}
      style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: 12, height: 1.5, backgroundColor: theme.muted, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', width: 12, height: 1.5, backgroundColor: theme.muted, transform: [{ rotate: '-45deg' }] }} />
    </Pressable>
  );
}

const match = (v: Visit, q: string) => {
  const t = q.trim().toLowerCase();
  return !t || v.title.toLowerCase().includes(t) || v.url.toLowerCase().includes(t);
};

type OpenFn = (url: string) => void;

/** Histórico, por dias, com pesquisa e remoção. Fica por cima do navegador para não perder as páginas abertas. */
export function HistoryPanel({ open }: { open: OpenFn }) {
  const list = history.use();
  const [q, setQ] = useState('');
  const shown = useMemo(() => list.filter((v) => match(v, q)), [list, q]);
  const groups = useMemo(() => {
    const out: { label: string; items: Visit[] }[] = [];
    shown.forEach((v) => {
      const l = dayLabel(v.time);
      const g = out[out.length - 1];
      if (g && g.label === l) g.items.push(v); else out.push({ label: l, items: [v] });
    });
    return out;
  }, [shown]);
  const clear = () => Alert.alert('Limpar histórico', 'Apagar todas as páginas visitadas deste telefone?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Limpar', style: 'destructive', onPress: () => history.set([]) },
  ]);
  return (
    <Screen title="Histórico" subtitle="Páginas visitadas neste telefone">
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar no histórico" />
      {shown.length === 0 ? <EmptyState title={q ? 'Nada encontrado' : 'Histórico vazio'} hint={q ? undefined : 'As páginas que abrir aparecem aqui. Os separadores privados não deixam registo.'} /> : groups.map((g) => (
        <React.Fragment key={g.label}>
          <SectionTitle>{g.label}</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {g.items.map((v) => (
              <Row key={v.url} title={v.title} subtitle={hostOf(v.url)} onPress={() => open(v.url)}
                right={<RemoveButton label={`Retirar ${v.title} do histórico`} onPress={() => history.set(history.get().filter((x) => x.url !== v.url))} />} />
            ))}
          </Card>
        </React.Fragment>
      ))}
      {list.length > 0 && <Button kind="ghost" label="Limpar todo o histórico" onPress={clear} />}
    </Screen>
  );
}

export function FavouritesPanel({ open }: { open: OpenFn }) {
  const list = favourites.use();
  const [q, setQ] = useState('');
  const shown = list.filter((v) => match(v, q));
  return (
    <Screen title="Favoritos" subtitle="Os seus sites guardados">
      <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar nos favoritos" />
      {shown.length === 0 ? <EmptyState title={q ? 'Nada encontrado' : 'Sem favoritos'} hint={q ? undefined : 'Numa página aberta, toque em Mais e depois em Juntar aos favoritos.'} /> : (
        <Card style={{ paddingVertical: 4 }}>
          {shown.map((v) => (
            <Row key={v.url} title={v.title} subtitle={hostOf(v.url)} onPress={() => open(v.url)}
              onLongPress={() => Share.share({ message: v.url }).catch(() => {})}
              right={<RemoveButton label={`Retirar ${v.title} dos favoritos`} onPress={() => favourites.set(favourites.get().filter((x) => x.url !== v.url))} />} />
          ))}
        </Card>
      )}
      {shown.length > 0 && <T size={12} muted>Toque longo num favorito para o partilhar.</T>}
    </Screen>
  );
}

export type Article = { title: string; byline: string; paras: string[]; site: string; url: string };

/** Modo de leitura com o leitor partilhado do NOTHING (temas, tamanho e tipo de letra). */
export function ReaderPanel({ article, open }: { article: Article; open: OpenFn }) {
  const params = article;
  const paras = article.paras;
  const url = article.url;
  return (
    <ReaderView
      title={String(params.title || 'Artigo')}
      subtitle={[params.byline, params.site].filter(Boolean).join(', ')}
      paragraphs={paras.length ? paras : ['Esta página não tem texto para ler em modo de leitura.']}
      footer={url ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Ver página original" onPress={() => open(url)} style={{ flex: 1 }} />
          <Button kind="ghost" label="Partilhar" onPress={() => Share.share({ message: url }).catch(() => {})} style={{ flex: 1 }} />
        </View>
      ) : undefined}
    />
  );
}

export function SettingsPanel() {
  const { theme } = useTheme();
  const p = prefs.use();
  const hist = history.use();
  const set = (patch: Partial<typeof p>) => prefs.set({ ...p, ...patch });
  const zi = ZOOMS.indexOf(p.zoom);
  const { go } = useNav();
  return (
    <Screen title="Definições do navegador" subtitle="Pesquisa, texto e privacidade">
      <SectionTitle>Motor de pesquisa</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {ENGINES.map((e) => (
          <Row key={e.id} title={e.label} subtitle={e.id === 'duckduckgo' ? 'Não guarda o que pesquisa' : e.id === 'startpage' ? 'Resultados do Google sem registo' : e.id === 'ecosia' ? 'Usa as receitas para plantar árvores' : undefined}
            onPress={() => set({ engine: e.id })}
            right={<View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: p.engine === e.id ? theme.accent : theme.line, alignItems: 'center', justifyContent: 'center' }}>
              {p.engine === e.id && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />}
            </View>} />
        ))}
      </Card>
      <SectionTitle>Tamanho do texto nas páginas</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Button kind="ghost" label="A-" onPress={() => zi > 0 && set({ zoom: ZOOMS[zi - 1] })} disabled={zi <= 0} />
        <T size={16} weight="600" style={{ flex: 1, textAlign: 'center' }}>{`${p.zoom}%`}</T>
        <Button kind="ghost" label="A+" onPress={() => zi < ZOOMS.length - 1 && set({ zoom: ZOOMS[zi + 1] })} disabled={zi >= ZOOMS.length - 1} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[90, 100, 125, 150].map((z) => <Chip key={z} label={`${z}%`} active={p.zoom === z} onPress={() => set({ zoom: z })} />)}
      </View>
      <SectionTitle>Privacidade</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        <Row title="Limpar histórico" subtitle={hist.length === 1 ? '1 página guardada' : `${hist.length} páginas guardadas`}
          onPress={() => Alert.alert('Limpar histórico', 'Apagar todas as páginas visitadas deste telefone?', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Limpar', style: 'destructive', onPress: () => history.set([]) },
          ])} />
        <Row title="Bloqueio de anúncios" subtitle="Listas, permitidos e bloqueio nas páginas" onPress={() => go('adblock')} />
      </Card>
      <T size={12} muted>As janelas que os sites tentam abrir sozinhos ficam bloqueadas. As que abre com um toque seguem para um separador novo. Os separadores privados não guardam histórico, cache nem dados de formulários.</T>
      <View style={{ height: StyleSheet.hairlineWidth }} />
    </Screen>
  );
}

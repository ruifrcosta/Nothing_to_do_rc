import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import type { ScreenProps } from '@nothing/core/registry';
import { useResource } from '@nothing/core/useResource';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Dot, DotArt, EmptyState, ErrorState, Field, Loading, Row, Screen, SectionTitle, SourceNote, T } from '@nothing/ui/componentes';
import { isoLabel } from '@nothing/services/net/net';
import { OriginalText } from '@nothing/services/net/translateUi';
import { checkGoogleKey, freeEdition, getGoogleKey, googleSearch, googleSearchKey, googleVolume, setGoogleKey, type GBook } from './googleBooks';
import { erroComDica } from '@nothing/services/ui-apps/erro';

/*
 * Google Livros na Leitura: pesquisa (português primeiro), ficha do livro e ligação para a página oficial.
 * Só se lê na app um livro em domínio público, numa edição livre do Gutenberg ou do Internet Archive.
 */

const LANG_PT: Record<string, string> = { pt: 'português', en: 'inglês', es: 'espanhol', fr: 'francês', de: 'alemão', it: 'italiano', la: 'latim', nl: 'neerlandês', ru: 'russo', ja: 'japonês', zh: 'chinês' };
/** Pré-visualizações e páginas do Google Livros abrem dentro do NOTHING. */
const open = (url?: string) => { if (url) openInside(url); };

function BookCover({ uri, seed, width }: { uri?: string; seed: string; width: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <DotArt seed={seed} size={width} dots={width > 60 ? 7 : 5} />;
  return <Image source={{ uri }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors
    style={{ width, height: Math.round(width * 1.45), borderRadius: width > 60 ? 16 : 10, backgroundColor: theme.line }} />;
}

const byline = (b: GBook) => [b.authors.join(', '), b.date?.slice(0, 4)].filter(Boolean).join(', ') || 'Autor desconhecido';

/** Painel de pesquisa no Google Livros, para a lista de fontes da Leitura. */
export function GoogleBooksPanel({ term, pt }: { term: string; pt: boolean }) {
  const { go } = useNav();
  const r = useResource({ load: () => googleSearch(term, pt), cacheUrl: googleSearchKey(term, pt), deps: [term, pt], enabled: !!term });
  return (
    <>
      <SectionTitle>{term ? `Google Livros: ${term}` : 'Google Livros'}</SectionTitle>
      {!term && <T size={14} muted>Escreva um título, um autor ou um ISBN para procurar no catálogo do Google Livros. Os livros em português aparecem primeiro.</T>}
      {!!term && (
        <>
          <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
          {r.status === 'loading' && !r.data && <Loading label="A procurar no Google Livros" />}
          {r.status === 'error' && (
            <ErrorState message={erroComDica(r.error, 'O Google Books não respondeu.', 'Verifique a ligação e tente de novo.')} onRetry={r.reload}>
              <Button kind="ghost" label="Chave do Google Books" onPress={() => go('reading', 'googlechave')} />
            </ErrorState>
          )}
          {r.data && !r.data.length && <EmptyState title="Nenhum livro encontrado" hint="Experimente outro título ou só o apelido do autor." />}
          {!!r.data?.length && (
            <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
              {r.data.map((b) => (
                <Row key={b.id} left={<BookCover uri={b.cover} seed={b.title} width={40} />} title={b.title}
                  subtitle={[byline(b), b.publicDomain ? 'domínio público' : ''].filter(Boolean).join(', ')}
                  onPress={() => go('reading', 'gbook', { id: b.id, title: b.title })} />
              ))}
            </Card>
          )}
        </>
      )}
      <Button kind="ghost" label="Chave do Google Books, opcional" onPress={() => go('reading', 'googlechave')} />
      <Attribution>Catálogo: Google Books. As fichas abrem a página oficial do livro.</Attribution>
    </>
  );
}

export function GoogleBookScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const id = String(params.id ?? '');
  const r = useResource({ load: () => googleVolume(id), cacheUrl: `gbooks:volume:${id}`, deps: [id], enabled: !!id });
  const b = r.data;
  const [finding, setFinding] = useState(false);
  const [msg, setMsg] = useState('');

  if (!id) return <Screen title="Livro"><EmptyState title="Livro não encontrado" hint="Volte à Leitura e escolha outro livro." action={{ label: 'Voltar', onPress: back }} /></Screen>;

  const read = async () => {
    if (!b) return;
    setFinding(true); setMsg('');
    const ed = await freeEdition(b);
    setFinding(false);
    if (!ed) return setMsg('Não encontrei uma edição livre deste livro no Gutenberg nem no Internet Archive. Pode lê-lo na página do Google Livros.');
    if (ed.src === 'gutenberg') go('reading', 'book', { id: ed.id, title: ed.title });
    else go('reading', 'texto', { src: 'ia', id: ed.id, title: ed.title });
  };

  const facts = b ? [
    ['Autor', b.authors.join(', ')], ['Editora', b.publisher ?? ''], ['Publicação', isoLabel(b.date)], ['Páginas', b.pages ? String(b.pages) : ''],
    ['Língua', b.language ? LANG_PT[b.language] ?? b.language : ''], ['ISBN', b.isbn ?? ''], ['Temas', b.categories.join(', ')],
  ].filter(([, v]) => v) : [];

  return (
    <Screen title="Livro" onRefresh={r.reload} refreshing={r.status === 'loading' && !!b}>
      <SourceNote source={r.source} error={r.error} onRetry={r.reload} />
      {r.status === 'loading' && !b && <Loading label="A abrir a ficha do livro" />}
      {r.status === 'error' && <ErrorState message={erroComDica(r.error, 'O Google Books não respondeu.', 'Tente de novo.')} onRetry={r.reload} />}
      {b && (
        <>
          <Card>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <BookCover uri={b.cover} seed={b.title} width={104} />
              <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
                <Dot size={26} numberOfLines={4} style={{ letterSpacing: 0 }}>{b.title}</Dot>
                {!!b.subtitle && <T size={14} muted numberOfLines={2}>{b.subtitle}</T>}
                <T size={14} muted numberOfLines={2}>{byline(b)}</T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
              {b.publicDomain && <Button label={finding ? 'A procurar edição livre' : 'Ler'} disabled={finding} onPress={read} />}
              {!!(b.preview || b.info) && <Button kind="ghost" label={b.viewability && b.viewability !== 'NO_PAGES' ? 'Pré-visualizar no Google Livros' : 'Abrir no Google Livros'} onPress={() => open(b.preview ?? b.info)} />}
            </View>
            {!!msg && <T size={13} muted style={{ marginTop: 8 }}>{msg}</T>}
            {!b.publicDomain && <T size={13} muted style={{ marginTop: 8 }}>Este livro tem direitos de autor: lê-se ou compra-se na página oficial.</T>}
          </Card>

          {!!b.description && (
            <>
              <SectionTitle>Descrição</SectionTitle>
              {b.language === 'pt' ? <T size={16} style={{ lineHeight: 26 }} selectable>{b.description}</T>
                : <OriginalText text={b.description} cacheKey={`gbooks:${b.id}`} noun="Descrição" language={LANG_PT[b.language ?? ''] ?? 'outra língua'} />}
            </>
          )}

          {facts.length > 0 && (
            <>
              <SectionTitle>Ficha</SectionTitle>
              <View>
                {facts.map(([k, v], i) => (
                  <View key={k} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: i === facts.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                    <T size={14} muted style={{ width: 92 }}>{k}</T>
                    <T size={15} style={{ flex: 1 }}>{v}</T>
                  </View>
                ))}
              </View>
            </>
          )}
          <Attribution>Dados: Google Books. Edições livres: Project Gutenberg e Internet Archive.</Attribution>
        </>
      )}
    </Screen>
  );
}

/** Chave opcional do Google Books, guardada só no telefone. */
export function GoogleKeyScreen() {
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getGoogleKey().then((k) => { setKey(k); setSaved(k); }); }, []);
  const check = async () => {
    setBusy(true); setMsg('');
    try {
      if (key.trim()) await checkGoogleKey(key);
      await setGoogleKey(key);
      setSaved(key.trim());
      setMsg(key.trim() ? 'Chave válida e guardada. A pesquisa no Google Livros passa a usá-la.' : 'Chave apagada. A pesquisa volta a funcionar sem chave, com limite de pedidos.');
    } catch (e: any) {
      setMsg(`${e?.message ?? 'Não foi possível confirmar a chave.'} Confirme que a API Books está activa no seu projecto da Google Cloud.`);
    } finally { setBusy(false); }
  };
  return (
    <Screen title="Definições" subtitle="Leitura">
      <SectionTitle>Google Books, opcional</SectionTitle>
      <T size={14} muted>A pesquisa no Google Livros funciona sem chave, com um limite de pedidos partilhado. Para não depender desse limite, crie uma chave de API gratuita na Google Cloud, active a API Books e cole-a aqui. Fica só neste telefone.</T>
      <Field value={key} onChangeText={setKey} placeholder="Chave de API do Google" autoCapitalize="none" autoCorrect={false} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? 'A confirmar' : key.trim() ? 'Confirmar e guardar' : 'Apagar a chave'} disabled={busy || key.trim() === saved} onPress={check} />
        <Button kind="ghost" label="Como criar a chave" onPress={() => open('https://developers.google.com/books/docs/v1/using#APIKey')} />
      </View>
      {!!msg && <T size={14} muted>{msg}</T>}
    </Screen>
  );
}

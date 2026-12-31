import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, Share, StyleSheet, View } from 'react-native';
import { registerModule, type ScreenProps, type SearchResult } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { useResource } from '@nothing/core/useResource';
import { chat, llmErrorText, stopGenerating, useLlm } from '@nothing/core/llm';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, IconButton, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/componentes';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { ReaderView } from '@nothing/ui/reader';
import { SOURCES, SOURCE_WEIGHTS } from './feeds';
import { learnFrom, translatePt, useAi, useInterests } from '@nothing/services/ai';
import {
  clusterItems, extractParagraphs, fold, fullDate, normalizeUrl, parseBullets, rankAi, rankForYou, readingMinutes, related, SAME_STORY,
  SECTIONS, sectionLabel, similarity, timeAgo, topSections, type Cluster, type Item, type SectionId, type Topic,
} from './rss';
import {
  clearHistory, fetchText, getNews, initNews, isSaved, markRead, markVisit, pageImage, refreshNews, setMuted, toggleSaved, useItemImage, useNews,
} from './store';
import { viewerModule } from '@nothing/services/web/viewer';
import { ModelLink } from '@nothing/services/solo/launcherOnly';
import './tools';
import { erroComDica } from '@nothing/services/ui-apps/erro';

/*
 * Notícias em português, a partir dos RSS oficiais de cada jornal (lista em feeds.ts).
 * Tudo fica no telefone: a última versão para ler sem ligação, o histórico de leitura que
 * ordena "Para si", os artigos guardados e as fontes silenciadas. Nada é enviado para fora.
 */

const isItem = (x: any): x is Item => !!x && typeof x.title === 'string' && typeof x.url === 'string' && /^https?:\/\//.test(x.url);
const asItem = (x: any): Item | null => (isItem(x) ? { ...x, sections: Array.isArray(x.sections) ? x.sections : [] } : null);

/* ---------- símbolos ---------- */

function BookmarkGlyph({ filled, color }: { filled?: boolean; color: string }) {
  return (
    <View style={{ width: 14, height: 18 }}>
      <View style={{ width: 14, height: 14, borderWidth: 2, borderBottomWidth: 0, borderColor: color, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: filled ? color : 'transparent' }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ width: 7, height: 2, backgroundColor: color, transform: [{ rotate: '35deg' }, { translateY: -1 }] }} />
        <View style={{ width: 7, height: 2, backgroundColor: color, transform: [{ rotate: '-35deg' }, { translateY: -1 }] }} />
      </View>
    </View>
  );
}
function SourcesGlyph({ color }: { color: string }) {
  return (
    <View style={{ gap: 4 }}>
      {[16, 12, 16].map((w, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: color }} />
          <View style={{ width: w, height: 2, borderRadius: 1, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

/* ---------- peças ---------- */

function Thumb({ uri, size }: { uri?: string; size: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) return null;
  return <Image source={{ uri }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors style={{ width: size, height: size, borderRadius: 14, backgroundColor: theme.line }} />;
}


/**
 * Título em português: as fontes de IA em inglês são traduzidas no telefone pelo modelo do FDAIE (a tradução fica
 * guardada). Sem modelo, mostra o original e indica a língua.
 */
function useTitlePt(item: Item, enabled: boolean): { title: string; note: string | null } {
  const ai = useAi();
  const [pt, setPt] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setPt(null);
    if (item.lang === 'en' && enabled && ai.ready) translatePt(item.title).then((v) => { if (live && v) setPt(v.split('\n')[0].trim()); }).catch(() => {});
    return () => { live = false; };
  }, [item.title, item.lang, enabled, ai.ready]);
  if (item.lang !== 'en') return { title: item.title, note: null };
  return pt ? { title: pt, note: 'traduzido no telefone' } : { title: item.title, note: 'em inglês' };
}

function metaOf(c: Cluster, read: boolean): string {
  const more = c.others.length ? `mais ${c.others.length} ${c.others.length === 1 ? 'fonte' : 'fontes'}` : '';
  return [c.lead.source, timeAgo(c.lead.at), more, read ? 'lida' : ''].filter(Boolean).join(', ');
}

/** Linha de notícia: título, fonte, tempo e imagem pequena à direita. */
function NewsRow({ c, read, last, onPress, onLongPress, translate = false }: { c: Cluster; read: boolean; last: boolean; onPress: () => void; onLongPress: () => void; translate?: boolean }) {
  const { theme } = useTheme();
  const t = useTitlePt(c.lead, translate);
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => { if (!isReduced()) Animated.timing(scale, { toValue: v, duration: DUR.press, easing: EASE_OUT, useNativeDriver: true }).start(); };
  const meta = [metaOf(c, read), t.note].filter(Boolean).join(', ');
  return (
    <Pressable onPress={() => { tap(); onPress(); }} onLongPress={() => { tap('warn'); onLongPress(); }} delayLongPress={350} onPressIn={() => to(0.97)} onPressOut={() => to(1)}
      accessibilityRole="button" accessibilityLabel={`${t.title}. ${meta}`} accessibilityHint="Toque longo para guardar, partilhar ou silenciar a fonte">
      <Animated.View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', paddingVertical: 16, minHeight: 72, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: read ? 0.55 : 1, transform: [{ scale }] }}>
        <View style={{ flex: 1, gap: 8 }}>
          <T size={16} weight="600" numberOfLines={3} style={{ lineHeight: 22 }}>{t.title}</T>
          <T size={13} muted numberOfLines={1}>{meta}</T>
        </View>
        <Thumb uri={c.lead.image} size={72} />
      </Animated.View>
    </Pressable>
  );
}

function List({ items, readSet, onOpen, onMenu }: { items: Cluster[]; readSet: Set<string>; onOpen: (c: Cluster) => void; onMenu: (c: Cluster) => void }) {
  if (!items.length) return null;
  return (
    <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
      {items.map((c, i) => <NewsRow key={c.id} c={c} read={readSet.has(normalizeUrl(c.lead.url))} last={i === items.length - 1} onPress={() => onOpen(c)} onLongPress={() => onMenu(c)} translate={i < 12} />)}
    </Card>
  );
}

/** Notícia principal: imagem grande (do RSS ou da página), fonte, tempo e título. */
function Hero({ c, read, onPress, onLongPress }: { c: Cluster; read: boolean; onPress: () => void; onLongPress: () => void }) {
  const { theme } = useTheme();
  const img = useItemImage(c.lead);
  const [failed, setFailed] = useState(false);
  const t = useTitlePt(c.lead, true);
  useEffect(() => setFailed(false), [img]);
  return (
    <Pressable onPress={() => { tap(); onPress(); }} onLongPress={() => { tap('warn'); onLongPress(); }} delayLongPress={350} accessibilityRole="button" accessibilityLabel={`${t.title}. ${metaOf(c, read)}`}
      style={({ pressed }) => ({ borderRadius: 24, overflow: 'hidden', backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {!!img && !failed && <Image source={{ uri: img }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.line }} />}
      <View style={{ padding: 20, gap: 8, opacity: read ? 0.6 : 1 }}>
        <T size={13} muted>{[metaOf(c, false), t.note].filter(Boolean).join(', ')}</T>
        <T size={22} weight="700" style={{ lineHeight: 29, letterSpacing: -0.3 }} numberOfLines={4}>{t.title}</T>
        {!!c.lead.summary && c.lead.lang !== 'en' && <T size={15} muted numberOfLines={3} style={{ lineHeight: 22 }}>{c.lead.summary}</T>}
      </View>
    </Pressable>
  );
}

/** Esqueleto com a forma da lista, enquanto chega a primeira versão. */
function Skeleton() {
  const { theme } = useTheme();
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (isReduced()) return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [pulse]);
  const bar = (w: `${number}%`, h = 14) => <View style={{ width: w, height: h, borderRadius: 7, backgroundColor: theme.line }} />;
  return (
    <Animated.View style={{ gap: 16, opacity: pulse }} accessibilityLabel="A recolher notícias">
      <View style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: theme.card }}>
        <View style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.line }} />
        <View style={{ padding: 20, gap: 12 }}>{bar('40%', 12)}{bar('92%', 20)}{bar('70%', 20)}</View>
      </View>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <View style={{ flex: 1, gap: 8 }}>{bar('95%')}{bar('75%')}{bar('35%', 10)}</View>
          <View style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: theme.line }} />
        </View>
      ))}
    </Animated.View>
  );
}

function shareItem(item: Item) {
  Share.share({ message: `${item.title}\n${item.url}`, title: item.title }).catch(() => {});
}

function MenuLine({ label, onPress, last }: { label: string; onPress: () => void; last?: boolean }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap('select'); onPress(); }} accessibilityRole="button"
      style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <T size={16}>{label}</T>
    </Pressable>
  );
}

/** Acções de uma notícia: guardar, partilhar, silenciar a fonte. */
function ItemMenu({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const saved = item ? isSaved(item.url) : false;
  const act = (fn: () => void) => () => { fn(); onClose(); };
  return (
    <Sheet visible={!!item} onClose={onClose}>
      {item && (
        <View>
          <T size={13} muted numberOfLines={2} style={{ marginBottom: 8 }}>{`${item.source}: ${item.title}`}</T>
          <MenuLine label={saved ? 'Remover dos guardados' : 'Guardar para ler depois'} onPress={act(() => { toggleSaved(item); tap('success'); })} />
          <MenuLine label="Partilhar" onPress={act(() => shareItem(item))} />
          <MenuLine label={`Silenciar ${item.source}`} onPress={act(() => setMuted(item.sourceId, true))} last />
        </View>
      )}
    </Sheet>
  );
}

/* ---------- ecrã principal ---------- */

function statusLine(s: ReturnType<typeof useNews>, fresh: number): string {
  if (s.loading && !s.items.length) return 'A recolher notícias';
  const parts: string[] = [];
  if (s.offline && s.at) parts.push(`Sem ligação: versão guardada ${timeAgo(s.at)}`);
  else if (s.at) parts.push(`Actualizado ${timeAgo(s.at)}`);
  if (fresh > 0) parts.push(`${fresh} ${fresh === 1 ? 'nova' : 'novas'} desde a última visita`);
  if (s.failed.length && !s.offline) parts.push(`${s.failed.length} ${s.failed.length === 1 ? 'fonte não respondeu' : 'fontes não responderam'}`);
  return parts.join('. ');
}

function NewsHome() {
  const { go } = useNav();
  const { theme } = useTheme();
  const s = useNews();
  const [tab, setTabState] = useRouteState<SectionId>('tab', 'para-si');
  const section: SectionId = SECTIONS.some((x) => x.id === tab) ? tab : 'para-si';
  const scrollRef = useRef<any>(null);
  const setTab = (t: SectionId) => { setTabState(t); scrollRef.current?.scrollTo?.({ y: 0, animated: false }); };
  const [menu, setMenu] = useState<Item | null>(null);
  const [prevSeen, setPrevSeen] = useState<number | null>(null);
  useEffect(() => { initNews().then(() => { setPrevSeen(getNews().lastSeen); markVisit(); }); }, []);

  const readSet = useMemo(() => new Set(s.read), [s.read]);
  const pool = useMemo(() => (section === 'para-si' ? s.items : s.items.filter((i) => i.sections.includes(section as Topic))), [s.items, section]);
  const clusters = useMemo(() => clusterItems(pool), [pool]);
  const interests = useInterests('noticias');
  const ordered = useMemo(() => (
    section === 'para-si' ? rankForYou(clusters, s.affinity, readSet, Date.now(), interests)
      : section === 'ia' ? rankAi(clusters, SOURCE_WEIGHTS, Date.now(), interests, readSet)
        : clusters
  ), [section, clusters, s.affinity, readSet, interests]);
  const hero = useMemo(() => ordered.slice(0, 6).find((c) => c.lead.image && !readSet.has(normalizeUrl(c.lead.url))) ?? ordered[0], [ordered, readSet]);
  const rest = useMemo(() => ordered.filter((c) => c !== hero), [ordered, hero]);
  const fresh = prevSeen ? s.items.filter((i) => i.at && Date.parse(i.at) > prevSeen).length : 0;

  // Cada notícia aberta ensina os temas de interesse (só no telefone).
  const open = (c: Cluster) => { markRead(c.lead); learnFrom('noticias', 'lido', c.lead.title).catch(() => {}); go('news', 'article', { item: c.lead, others: c.others.slice(0, 6) }); };
  const onMenu = (c: Cluster) => setMenu(c.lead);

  // "Para si": as principais e depois as secções mais lidas, três notícias cada.
  const forYou = useMemo(() => {
    if (section !== 'para-si') return null;
    const top = rest.slice(0, 8);
    const used = new Set([hero?.id, ...top.map((c) => c.id)]);
    const groups = topSections(s.affinity, 3).map((t) => {
      const list = rest.filter((c) => !used.has(c.id) && c.sections.includes(t)).slice(0, 3);
      list.forEach((c) => used.add(c.id));
      return { t, list };
    }).filter((g) => g.list.length);
    return { top, groups };
  }, [section, rest, hero, s.affinity]);

  const showSkeleton = !s.ready || (s.loading && !s.items.length);
  const status = statusLine(s, fresh);
  const reload = () => { refreshNews(true).catch(() => {}); };

  return (
    <Screen title="Notícias" scrollRef={scrollRef} onRefresh={reload} refreshing={s.loading && s.items.length > 0}
      right={(
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconButton label={`Artigos guardados${s.saved.length ? `, ${s.saved.length}` : ''}`} onPress={() => go('news', 'guardados')}><BookmarkGlyph color={theme.ink} filled={s.saved.length > 0} /></IconButton>
          <IconButton label="Fontes e preferências" onPress={() => go('news', 'fontes')}><SourcesGlyph color={theme.ink} /></IconButton>
        </View>
      )}>
      <Chips>{SECTIONS.map((x) => <Chip key={x.id} label={x.label} active={x.id === section} onPress={() => setTab(x.id)} />)}</Chips>
      {!!status && !showSkeleton && <T size={13} muted>{status}</T>}

      {showSkeleton && <Skeleton />}
      {!showSkeleton && !s.items.length && !!s.error && (
        <ErrorState message={s.error ?? 'A fonte não respondeu.'} onRetry={reload} />
      )}
      {!showSkeleton && !s.items.length && !s.error && !s.loading && (
        <EmptyState title="Sem notícias guardadas" hint="Ligue-se à internet para recolher as notícias de hoje." action={{ label: 'Actualizar', onPress: reload }} />
      )}
      {!showSkeleton && s.items.length > 0 && !ordered.length && (
        <EmptyState title={`Sem notícias de ${sectionLabel(section)} agora`} hint="As fontes desta secção não trouxeram notícias recentes. Puxe para actualizar ou veja outra secção."
          action={{ label: 'Ver Para si', onPress: () => setTab('para-si') }} />
      )}

      {hero && <Hero c={hero} read={readSet.has(normalizeUrl(hero.lead.url))} onPress={() => open(hero)} onLongPress={() => onMenu(hero)} />}

      {forYou ? (
        <>
          {forYou.top.length > 0 && <SectionTitle>Principais</SectionTitle>}
          <List items={forYou.top} readSet={readSet} onOpen={open} onMenu={onMenu} />
          {forYou.groups.map((g) => (
            <View key={g.t} style={{ gap: 12 }}>
              <SectionTitle action={<Chip label="Ver tudo" onPress={() => setTab(g.t)} />}>{sectionLabel(g.t)}</SectionTitle>
              <List items={g.list} readSet={readSet} onOpen={open} onMenu={onMenu} />
            </View>
          ))}
          {s.items.length > 0 && (
            <T size={13} muted>{Object.keys(s.affinity).length ? 'Ordenado pelas secções que mais lê. O histórico fica só neste telefone.' : 'À medida que lê, esta página dá prioridade às secções que prefere. O histórico fica só neste telefone.'}</T>
          )}
        </>
      ) : (
        <>
          <List items={rest.slice(0, 50)} readSet={readSet} onOpen={open} onMenu={onMenu} />
          {section === 'ia' && <AiNote />}
        </>
      )}

      <Attribution>Texto e imagens de cada jornal, a partir dos seus RSS oficiais. Cada notícia abre em modo de leitura, com ligação ao original.</Attribution>
      <ItemMenu item={menu} onClose={() => setMenu(null)} />
    </Screen>
  );
}

/** Nota da secção IA: como se ordena e, sem modelo, como ter os títulos em português. */
function AiNote() {
  const { go } = useNav();
  const ai = useAi();
  return (
    <View style={{ gap: 8 }}>
      <T size={13} muted>Ordenado por relevância: peso da fonte, importância do assunto, número de fontes com a mesma notícia, actualidade e os temas que costuma ler. As fontes dos laboratórios (OpenAI, Google DeepMind, Hugging Face) e a MIT Technology Review publicam em inglês.</T>
      {ai.ready
        ? <T size={13} muted>Os títulos são traduzidos no telefone pelo modelo do FDAIE, e o resumo de cada artigo sai em português.</T>
        : <ModelLink label="Descarregar o modelo para traduzir" style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

/* ---------- artigo ---------- */

const articleCache = new Map<string, { paragraphs: string[]; image?: string }>();

async function loadArticle(url: string) {
  const hit = articleCache.get(url);
  if (hit) return hit;
  const html = await fetchText(url, 20000);
  const paragraphs = extractParagraphs(html);
  const image = await pageImage(url, html).catch(() => undefined);
  const v = { paragraphs, image };
  if (articleCache.size > 30) { const first = articleCache.keys().next().value; if (first) articleCache.delete(first); }
  articleCache.set(url, v);
  return v;
}

type Summary = { status: 'idle' | 'busy' | 'done' | 'error'; text: string; bullets: string[]; error?: string };

function SummaryBox({ s }: { s: Summary }) {
  const { theme } = useTheme();
  if (s.status === 'idle') return null;
  return (
    <View style={{ borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: theme.card, padding: 16, gap: 12, marginBottom: 20 }} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
        <T size={13} muted weight="700">Resumo feito no telefone</T>
      </View>
      {s.status === 'error' && <T size={15}>{s.error ?? 'Não consegui resumir.'}</T>}
      {s.status === 'busy' && !s.text && <T size={15} muted>A resumir com o modelo do telefone</T>}
      {s.status === 'busy' && !!s.text && <T size={15} style={{ lineHeight: 23 }}>{s.text}</T>}
      {s.status === 'done' && (s.bullets.length ? s.bullets : [s.text]).map((b, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: theme.ink, marginTop: 8 }} />
          <T size={15} style={{ flex: 1, lineHeight: 23 }}>{b}</T>
        </View>
      ))}
      {s.status === 'done' && <T size={12} muted>O texto não saiu do telefone. Pode conter erros: confirme no artigo.</T>}
      {s.status === 'busy' && <View style={{ flexDirection: 'row' }}><Chip label="Parar" onPress={() => { stopGenerating().catch(() => {}); }} /></View>}
    </View>
  );
}

function OtherRow({ x, last, onPress }: { x: Item; last: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${x.title}. ${x.source}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 12, minHeight: 56, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1, gap: 4 }}>
        <T size={15} weight="600" numberOfLines={2}>{x.title}</T>
        <T size={13} muted numberOfLines={1}>{[x.source, timeAgo(x.at)].filter(Boolean).join(', ')}</T>
      </View>
      <Thumb uri={x.image} size={52} />
    </Pressable>
  );
}

function ArticleScreen({ params }: ScreenProps) {
  const { go, replace } = useNav();
  const { theme } = useTheme();
  const item = useMemo(() => asItem(params.item), [params.item]);
  const othersParam = useMemo<Item[]>(() => (Array.isArray(params.others) ? params.others.map(asItem).filter((x: Item | null): x is Item => !!x) : []), [params.others]);
  const news = useNews(false);
  const llm = useLlm();
  const [summary, setSummary] = useState<Summary>({ status: 'idle', text: '', bullets: [] });
  const r = useResource({ load: () => loadArticle(item?.url ?? ''), deps: [item?.url], enabled: !!item });
  const fellBack = useRef(false);

  useEffect(() => { if (item) markRead(item); }, [item?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSummary({ status: 'idle', text: '', bullets: [] }); fellBack.current = false; }, [item?.url]);

  // Sem texto extraível: abre a página dentro do NOTHING, no lugar deste ecrã.
  useEffect(() => {
    if (!item || fellBack.current) return;
    if (r.status === 'ready' && r.data && r.data.paragraphs.length < 2) {
      fellBack.current = true;
      replace(viewerModule(), 'pagina', { url: item.url, title: item.title, reader: true });
    }
  }, [r.status, r.data, item, replace]);

  const pool = news.items;
  const alsoIn = useMemo(() => {
    if (!item) return [];
    const fromPool = pool.filter((x) => x.sourceId !== item.sourceId && normalizeUrl(x.url) !== normalizeUrl(item.url) && similarity(item.title, x.title) >= SAME_STORY);
    const seen = new Set<string>([item.sourceId]);
    return [...othersParam, ...fromPool].filter((x) => (seen.has(x.sourceId) ? false : (seen.add(x.sourceId), true))).slice(0, 5);
  }, [item, pool, othersParam]);
  const more = useMemo(() => {
    if (!item) return [];
    const skip = new Set(alsoIn.map((x) => normalizeUrl(x.url)));
    return related(item, pool.filter((x) => !skip.has(normalizeUrl(x.url))), 4);
  }, [item, pool, alsoIn]);

  if (!item) {
    return (
      <Screen title="Notícias">
        <EmptyState title="Notícia não encontrada" hint="Volte às Notícias e escolha outra." action={{ label: 'Voltar às notícias', onPress: () => go('news') }} />
      </Screen>
    );
  }

  const browse = () => go(viewerModule(), 'pagina', { url: item.url, title: item.title });
  const paragraphs = r.data?.paragraphs ?? [];
  const meta = [item.source, fullDate(item.at)].filter(Boolean).join(', ');
  const image = item.image ?? r.data?.image;
  const saved = news.saved.some((x) => normalizeUrl(x.url) === normalizeUrl(item.url));

  if (r.status === 'loading' && !r.data) {
    return (
      <Screen title={item.source}>
        <T size={22} weight="700" style={{ lineHeight: 29 }}>{item.title}</T>
        <T size={13} muted>{meta}</T>
        <Skeleton />
      </Screen>
    );
  }
  if (r.status === 'error' || paragraphs.length < 2) {
    return (
      <Screen title={item.source}>
        <T size={22} weight="700" style={{ lineHeight: 29 }}>{item.title}</T>
        <T size={13} muted>{meta}</T>
        {!!item.summary && <T size={16} style={{ lineHeight: 26 }}>{item.summary}</T>}
        {r.status === 'error'
          ? <ErrorState message={erroComDica(r.error, 'O artigo não abriu.', 'Tente de novo ou abra a página original.')} onRetry={r.reload}><Button kind="ghost" label="Abrir a página original" onPress={browse} /></ErrorState>
          : <EmptyState title="A abrir a página original" hint="Este site não deixa extrair o texto para o modo de leitura." action={{ label: 'Abrir a página original', onPress: browse }} />}
      </Screen>
    );
  }

  const minutes = readingMinutes(paragraphs);
  const canSummarise = llm.status === 'ready';
  const summarise = async () => {
    if (summary.status === 'busy') return;
    setSummary({ status: 'busy', text: '', bullets: [] });
    const text = paragraphs.join('\n\n').slice(0, 4500);
    try {
      const out = await chat([
        { role: 'system', content: 'Resumes notícias em português europeu. Responde só com três pontos curtos, um por linha, cada um a começar por "- ". Sem introdução, sem opiniões, sem travessões. Usa só factos do texto.' },
        { role: 'user', content: `Título: ${item.title}\n\n${text}` },
      ], (t) => setSummary((cur) => (cur.status === 'busy' ? { ...cur, text: t } : cur)), { maxTokens: 240, temperature: 0.3 });
      setSummary({ status: 'done', text: out.trim(), bullets: parseBullets(out) });
      tap('success');
    } catch (e) {
      setSummary({ status: 'error', text: '', bullets: [], error: llmErrorText(e) });
    }
  };
  const openOther = (x: Item) => { markRead(x); go('news', 'article', { item: x }); };

  return (
    <ReaderView
      title={item.title}
      subtitle={`${meta}. Leitura de ${minutes} min`}
      paragraphs={paragraphs}
      header={(
        <View>
          {!!image && <Image source={{ uri: image }} accessibilityIgnoresInvertColors style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 20, marginBottom: 20, backgroundColor: theme.line }} />}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            <Chip label={saved ? 'Guardado' : 'Guardar'} active={saved} onPress={() => { const on = toggleSaved(item); tap(on ? 'success' : 'select'); }} />
            <Chip label="Partilhar" onPress={() => shareItem(item)} />
            {canSummarise && <Chip label={summary.status === 'busy' ? 'A resumir' : 'Resumir'} active={summary.status !== 'idle'} onPress={summarise} />}
            <Chip label="Original" onPress={browse} />
          </View>
          <SummaryBox s={summary} />
        </View>
      )}
      footer={(
        <View style={{ gap: 12, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          {alsoIn.length > 0 && (
            <View>
              <SectionTitle>Também em</SectionTitle>
              {alsoIn.map((x, i) => <OtherRow key={x.id} x={x} last={i === alsoIn.length - 1} onPress={() => openOther(x)} />)}
            </View>
          )}
          {more.length > 0 && (
            <View>
              <SectionTitle>Relacionadas</SectionTitle>
              {more.map((x, i) => <OtherRow key={x.id} x={x} last={i === more.length - 1} onPress={() => openOther(x)} />)}
            </View>
          )}
          <Attribution>{`Texto de ${item.source}, extraído para leitura. Pode faltar conteúdo que só aparece no original.`}</Attribution>
          <Button kind="ghost" label="Abrir a página original" onPress={browse} />
        </View>
      )}
    />
  );
}

/* ---------- guardados ---------- */

function SavedScreen() {
  const { go } = useNav();
  const s = useNews(false);
  const [menu, setMenu] = useState<Item | null>(null);
  const readSet = useMemo(() => new Set(s.read), [s.read]);
  const clusters = useMemo<Cluster[]>(() => s.saved.map((x) => ({ id: x.id, lead: x, others: [], sections: x.sections, at: x.at })), [s.saved]);
  return (
    <Screen title="Guardados" subtitle={s.saved.length ? `${s.saved.length} ${s.saved.length === 1 ? 'artigo' : 'artigos'} neste telefone` : undefined}>
      {s.ready && !s.saved.length && (
        <EmptyState title="Ainda não guardou artigos" hint="Num artigo, toque em Guardar. Na lista, toque longo numa notícia e escolha Guardar para ler depois." action={{ label: 'Ver notícias', onPress: () => go('news') }} />
      )}
      <List items={clusters} readSet={readSet} onOpen={(c) => go('news', 'article', { item: c.lead })} onMenu={(c) => setMenu(c.lead)} />
      <ItemMenu item={menu} onClose={() => setMenu(null)} />
    </Screen>
  );
}

/* ---------- fontes ---------- */

function SourcesScreen() {
  const { theme } = useTheme();
  const s = useNews(false);
  const groups = (['angola', 'portugal', 'lusofonia', 'mundo', 'desporto', 'economia', 'tecnologia'] as Topic[])
    .map((t) => ({ t, list: SOURCES.filter((x) => x.home === t) })).filter((g) => g.list.length);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const i of s.items) m[i.sourceId] = (m[i.sourceId] ?? 0) + 1;
    return m;
  }, [s.items]);
  const hasHistory = s.read.length > 0;
  return (
    <Screen title="Fontes" subtitle="Silencie as fontes que não quer ver">
      {groups.map((g) => (
        <View key={g.t} style={{ gap: 12 }}>
          <SectionTitle>{sectionLabel(g.t)}</SectionTitle>
          <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
            {g.list.map((src, i) => {
              const muted = s.muted.includes(src.id);
              const failed = s.failed.includes(src.name);
              const sub = muted ? 'Silenciada' : failed ? 'Não respondeu na última actualização' : counts[src.id] ? `${counts[src.id]} notícias recentes` : 'Sem notícias recentes';
              return (
                <View key={src.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 60, borderBottomWidth: i === g.list.length - 1 ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }}>
                  <View style={{ flex: 1, gap: 2, opacity: muted ? 0.5 : 1 }}>
                    <T size={16} weight="600">{src.name}</T>
                    <T size={13} muted>{sub}</T>
                  </View>
                  <Chip label={muted ? 'Activar' : 'Silenciar'} active={muted} onPress={() => setMuted(src.id, !muted)} />
                </View>
              );
            })}
          </Card>
        </View>
      ))}
      <SectionTitle>Para si</SectionTitle>
      <T size={14} muted>A ordem de Para si usa as secções que lê. Esse histórico fica só neste telefone e não é enviado para lado nenhum.</T>
      <Button kind="ghost" label={hasHistory ? 'Apagar histórico de leitura' : 'Sem histórico de leitura'} disabled={!hasHistory} onPress={() => { clearHistory(); tap('success'); }} />
      <Attribution>Só feeds RSS oficiais, em português, mais as fontes de inteligência artificial em inglês, traduzidas no telefone. Jornal de Angola, ANGOP, Novo Jornal, Expansão e Rádio Nacional de Angola não publicam feed RSS oficial; entram quando o publicarem.</Attribution>
    </Screen>
  );
}

/* ---------- cartão do início e pesquisa ---------- */

function NewsCard() {
  const { go } = useNav();
  const s = useNews();
  const top = useMemo(() => rankForYou(clusterItems(s.items.slice(0, 150)), s.affinity, new Set(s.read)).slice(0, 2), [s.items, s.affinity, s.read]);
  return (
    <Card onPress={() => go('news')} accessibilityLabel="Abrir Notícias">
      <Dot size={18} style={{ letterSpacing: 0 }}>Notícias</Dot>
      {top.map((c) => <T key={c.id} size={15} numberOfLines={2} style={{ marginTop: 8 }}>{c.lead.title}</T>)}
      {!top.length && <T muted size={15} style={{ marginTop: 8 }}>{s.loading || !s.ready ? 'A recolher notícias' : 'Abra para ver as notícias'}</T>}
      {!!s.at && <T muted size={12} style={{ marginTop: 8 }}>{`Actualizado ${timeAgo(s.at)}`}</T>}
    </Card>
  );
}

async function searchNews(q: string): Promise<SearchResult[]> {
  await initNews();
  const words = fold(q.trim()).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  return getNews().items
    .filter((i) => { const t = fold(`${i.title} ${i.summary ?? ''}`); return words.every((w) => t.includes(w)); })
    .slice(0, 8)
    .map((i) => ({ id: `news:${i.id}`, moduleId: 'news', title: i.title, subtitle: [i.source, timeAgo(i.at)].filter(Boolean).join(', '), screen: 'article', params: { item: i } }));
}

registerModule({
  id: 'news',
  title: 'Notícias',
  glyph: 'N',
  tagline: 'Angola, Portugal, lusofonia e mundo, em português',
  order: 7,
  screens: { index: NewsHome, article: ArticleScreen, guardados: SavedScreen, fontes: SourcesScreen },
  HomeCard: NewsCard,
  search: searchNews,
  sources: SOURCES.map((s) => ({ name: s.name, url: s.url, licence: 'RSS oficial; texto e imagens do respectivo jornal, com ligação ao original' })),
});

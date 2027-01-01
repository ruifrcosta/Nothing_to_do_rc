import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { hasModule, registerModule } from '@nothing/core/registry';
import { load, save } from '@nothing/core/storage';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { chat, stopGenerating } from '@nothing/core/llm';
import { dayIndex } from '@nothing/services/offline';
import { learnFrom, topInterests, useAi, useInterests } from '@nothing/services/ai';
import { Check } from '@nothing/services/productivity/shared';
import { useUndo } from '@nothing/services/undo';
import { HairIcon } from '@nothing/ui/hairline';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Field, HeroFade, Row, Screen, SearchField, SectionTitle, Sheet, T, tap } from '@nothing/ui/componentes';
import {
  ALL_QUOTES, CATEGORIES, DEFAULT_PREFS, getQuoteOfDay, getQuotePrefs, onQuotePrefs, quoteText, quotesIn, setQuotePrefs,
  type Category, type Quote, type QuoteBg, type QuoteFont, type QuotePrefs,
  searchQuotes,
} from './quotes';
import {
  WEEKDAY_NAME, WEEKDAY_SHORT, addDay, cleanDays, cleanFavs, cleanHistory, cleanIntent, cleanIntentText, dateKey, greeting, isFav, lastDays,
  longDate, parseWord, pickAnother, quoteSize, rememberSeen, rhythmText, shortDay, streak, toggleFav, wordOfDay, wordPrompt,
  INTENT_MAX, type DayCell, type Intent, type Seen, type Word,
} from './logic';
import './tools';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

export { getQuoteOfDay } from './quotes';

/*
 * Motivação: a frase do dia em letra grande, a intenção do dia, uma palavra para hoje (FDAIE com o modelo
 * do telefone, ou escrita para o FDAIE sem modelo), frases guardadas e o ritmo dos últimos dias, sem cobranças.
 * Tudo fica no telefone. A aprendizagem contínua regista as frases guardadas e as intenções (learnFrom).
 */

const LEARN = 'motivacao';
const K = {
  favs: 'motivation:favs',
  history: 'motivation:history',
  opened: 'motivation:opened',
  doneDays: 'motivation:intent-done',
  intent: (day: string) => `motivation:intent:${day}`,
  word: (day: string) => `motivation:word:${day}`,
};

const FONT_LABEL: Record<QuoteFont, string> = { sans: 'Sem serifa', serif: 'Serifa', mono: 'Monoespaçada' };
const BG_LABEL: Record<QuoteBg, string> = { cartao: 'Cartão', invertido: 'Invertido', destaque: 'Destaque', pontos: 'Pontos' };
const fontFamily = (f: QuoteFont) => (f === 'serif' ? (Platform.OS === 'android' ? 'serif' : 'Georgia') : f === 'mono' ? (Platform.OS === 'android' ? 'monospace' : 'Courier') : undefined);

const CHALLENGES = [
  'Escrever três coisas pelas quais estou grato.',
  'Fazer uma caminhada de dez minutos sem o telemóvel.',
  'Agradecer a alguém que me ajudou.',
  'Terminar primeiro a tarefa que mais tenho adiado.',
  'Beber um copo de água a cada refeição.',
  'Ler cinco páginas antes de dormir.',
  'Arrumar o espaço onde trabalho durante cinco minutos.',
];

function useQuotePrefs(): QuotePrefs {
  const [p, setP] = useState<QuotePrefs>(getQuotePrefs());
  useEffect(() => onQuotePrefs(setP), []);
  return p;
}

/** Valor guardado no telefone, lido uma vez, com limpeza e sem actualizar depois de sair do ecrã. */
function useStored<T>(key: string, clean: (v: unknown) => T, initial: T) {
  const [v, setV] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    load<unknown>(key, null).then((raw) => { if (alive) { setV(clean(raw)); setReady(true); } }).catch(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((next: T) => { setV(next); save(key, next); }, [key]);
  return [v, set, ready] as const;
}

/* ---------- peças ---------- */

/** Botão com ícone de traço fino e legenda curta (alvo de toque de 44). */
function IconAction({ icon, label, onPress, active, ink }: { icon: string; label: string; onPress: () => void; active?: boolean; ink: string }) {
  const { theme } = useTheme();
  const [n, setN] = useState(0);
  return (
    <Pressable onPress={() => { setN((x) => x + 1); onPress(); }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} hitSlop={6}
      style={({ pressed }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.6 : 1 })}>
      <HairIcon id={icon} size={24} color={ink} accent={active ? theme.accent : ink} play={n} autoPlay={false} />
      <T size={14} weight="600" style={{ color: ink }}>{label}</T>
    </Pressable>
  );
}

/** Fundo de pontos discreto para o cartão da frase (só cores do tema). */
function DotsBackdrop({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row', flexWrap: 'wrap', padding: 12, opacity: 0.14, overflow: 'hidden' }]}>
      {Array.from({ length: 140 }, (_, i) => <View key={i} style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: color }} /></View>)}
    </View>
  );
}

/** A frase em letra grande, respirada, com o tipo de letra e o fundo escolhidos. */
function QuoteHero({ q, prefs, label, saved, onSave, onShare, onAnother }: {
  q: Quote; prefs: QuotePrefs; label: string; saved: boolean; onSave: () => void; onShare: () => void; onAnother: () => void;
}) {
  const { theme } = useTheme();
  const tone = prefs.bg === 'invertido' ? 'invert' : prefs.bg === 'destaque' ? 'accent' : 'card';
  const ink = tone === 'invert' ? theme.onInvert : tone === 'accent' ? theme.accentInk : theme.ink;
  const sub = tone === 'card' ? theme.muted : ink;
  const size = quoteSize(q.text);
  return (
    <Card tone={tone} style={{ paddingTop: 28, paddingBottom: 16, paddingHorizontal: 24, overflow: 'hidden' }}>
      {prefs.bg === 'pontos' && <DotsBackdrop color={theme.ink} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <Dot size={15} color={tone === 'card' ? theme.accent : ink}>{label}</Dot>
        {!!q.category && <T size={12} style={{ color: sub, opacity: 0.8 }}>{q.category}</T>}
      </View>
      <T size={size} weight={prefs.font === 'sans' ? '600' : '400'} selectable accessibilityRole="header"
        style={{ color: ink, fontFamily: fontFamily(prefs.font), lineHeight: Math.round(size * 1.28), letterSpacing: prefs.font === 'sans' ? -0.5 : 0 }}>{q.text}</T>
      <T size={15} style={{ color: sub, opacity: tone === 'card' ? 1 : 0.85, marginTop: 20 }}>{q.author}</T>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: tone === 'card' ? theme.line : ink, opacity: tone === 'card' ? 1 : 0.3, marginTop: 24, marginBottom: 8 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconAction icon="heart" label={saved ? 'Guardada' : 'Guardar'} active={saved} onPress={onSave} ink={ink} />
        <IconAction icon="share" label="Partilhar" onPress={onShare} ink={ink} />
        <IconAction icon="add" label="Outra" onPress={onAnother} ink={ink} />
      </View>
    </Card>
  );
}

/** Ritmo dos últimos sete dias: pontos cheios nos dias em que abriu, a vermelho quando cumpriu a intenção. */
function Rhythm({ cells, run }: { cells: DayCell[]; run: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessibilityLabel={`Últimos sete dias: abriu a Motivação em ${cells.filter((c) => c.opened).length}`}>
        {cells.map((c) => (
          <View key={c.key} style={{ alignItems: 'center', gap: 8, width: 32 }} accessibilityLabel={`${WEEKDAY_NAME[c.weekday]}, ${c.done ? 'intenção cumprida' : c.opened ? 'abriu' : 'não abriu'}`}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.done ? theme.accent : c.opened ? theme.ink : 'transparent', borderWidth: c.opened || c.done ? 0 : 1, borderColor: theme.line }} />
            <T size={11} muted weight={c.isToday ? '700' : undefined}>{WEEKDAY_SHORT[c.weekday]}</T>
          </View>
        ))}
      </View>
      <T size={13} muted style={{ textAlign: 'center' }}>{rhythmText(cells, run)}</T>
    </View>
  );
}

/** Intenção do dia: uma frase curta escrita pela pessoa, com sugestão e marca de cumprida. */
function IntentCard({ intent, onSet, onToggle, suggestion }: { intent: Intent | null; onSet: (text: string) => void; onToggle: () => void; suggestion: string }) {
  const { theme } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const start = () => { setDraft(intent?.text ?? ''); setEditing(true); };
  const commit = () => { const t = cleanIntentText(draft); if (t) { onSet(t); setEditing(false); } };
  if (intent && !editing) {
    return (
      <Card>
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 2 }}><Check on={intent.done} onPress={onToggle} label={intent.done ? 'Marcar a intenção como por cumprir' : 'Marcar a intenção como cumprida'} /></View>
          <T size={19} weight="600" style={{ flex: 1, lineHeight: 27, textDecorationLine: intent.done ? 'line-through' : 'none', color: intent.done ? theme.muted : theme.ink }}>{intent.text}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
          <T size={13} muted style={{ flex: 1 }}>{intent.done ? 'Cumprida. Bom trabalho.' : 'Toque no círculo quando a cumprir.'}</T>
          <Pressable onPress={() => { tap('select'); start(); }} accessibilityRole="button" accessibilityLabel="Mudar a intenção" hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 12 }}>
            <T size={14} weight="600" style={{ color: theme.accent }}>Mudar</T>
          </Pressable>
        </View>
      </Card>
    );
  }
  return (
    <Card>
      <T size={15} muted style={{ marginBottom: 12 }}>O que quer fazer hoje, numa frase?</T>
      <Field value={draft} onChangeText={setDraft} placeholder="Por exemplo: acabar o relatório antes do almoço" maxLength={INTENT_MAX}
        returnKeyType="done" onSubmitEditing={commit} accessibilityLabel="Intenção para hoje" autoFocus={editing} />
      <Pressable onPress={() => { tap('select'); setDraft(suggestion); }} accessibilityRole="button" accessibilityLabel={`Usar a sugestão: ${suggestion}`}
        style={({ pressed }) => ({ marginTop: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.line, opacity: pressed ? 0.7 : 1 })}>
        <T size={12} muted weight="600">Sugestão</T>
        <T size={14} style={{ marginTop: 2 }}>{suggestion}</T>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
        {editing && <Button kind="ghost" label="Cancelar" onPress={() => setEditing(false)} style={{ flex: 1 }} />}
        <Button kind="accent" label="Guardar intenção" disabled={!cleanIntentText(draft)} onPress={commit} style={{ flex: 2 }} />
      </View>
    </Card>
  );
}

type StoredWord = Word & { byModel: boolean };
const cleanWord = (v: unknown): StoredWord | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<StoredWord>;
  return typeof o.word === 'string' && typeof o.line === 'string' && o.word && o.line ? { word: o.word, line: o.line, byModel: !!o.byModel } : null;
};

/** Uma palavra para hoje: FDAIE com o modelo local (intenção e interesses), ou a palavra escrita do dia. */
function WordCard({ day, intent }: { day: string; intent: Intent | null }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const ai = useAi();
  const likes = useInterests();
  const [stored, setStored] = useStored<StoredWord | null>(K.word(day), cleanWord, null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const curated = wordOfDay(dayIndex(1000, 11));
  const shown: StoredWord = stored ?? { ...curated, byModel: false };
  const hasManager = hasModule('assistant');

  const generate = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const p = wordPrompt(intent?.text ?? '', topInterests(likes, 5));
    let out: string | null = null;
    try { out = await chat([{ role: 'system', content: p.system }, { role: 'user', content: p.user }], undefined, { maxTokens: 80, temperature: 0.7 }); } catch { out = null; }
    if (!alive.current) return;
    const w = parseWord(out);
    if (w) { setStored({ ...w, byModel: true }); tap('success'); } else setFailed(true);
    setBusy(false);
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Dot size={34} style={{ flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>{busy ? '...' : shown.word}</Dot>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {shown.byModel && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent }} />}
          <T size={12} muted>{shown.byModel ? 'Pelo modelo, no telefone' : 'Da biblioteca'}</T>
        </View>
      </View>
      <T size={16} style={{ marginTop: 12, lineHeight: 24 }}>{busy ? 'A pensar na sua palavra.' : shown.line}</T>
      {failed && <T size={13} muted style={{ marginTop: 8 }}>O modelo não respondeu desta vez. Fica a palavra escrita do dia.</T>}
      {ai.ready ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
          {busy
            ? <Button kind="ghost" label="Parar" onPress={() => { stopGenerating(); }} style={{ flex: 1 }} />
            : <Button kind={stored?.byModel ? 'ghost' : 'solid'} label={stored?.byModel ? 'Pedir outra' : intent ? 'Pedir a partir da intenção' : 'Pedir ao FDAIE'} onPress={generate} style={{ flex: 1 }} />}
        </View>
      ) : (
        <View style={{ marginTop: 16, gap: 12 }}>
          <T size={13} muted>
            {hasManager ? 'Com o modelo FDAIE, a palavra parte da sua intenção e do que tem lido. Corre no telefone e nada sai do aparelho.' : 'Nesta versão autónoma, a palavra vem da biblioteca da app. Com o FDAIE instalado, o modelo escreve-a a partir da sua intenção.'}
          </T>
          {hasModule('assistant') && <Button kind="ghost" label="Descarregar o modelo" onPress={() => go('assistant', 'models')} style={{ alignSelf: 'flex-start' }} />}
        </View>
      )}
    </Card>
  );
}

/** Aspecto do cartão (tipo de letra e fundo), numa folha para não ocupar o ecrã principal. */
function LookSheet({ visible, onClose, prefs }: { visible: boolean; onClose: () => void; prefs: QuotePrefs }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Dot size={22}>Aspecto do cartão</Dot>
      <T size={13} muted>Tipo de letra</T>
      <Chips>{(Object.keys(FONT_LABEL) as QuoteFont[]).map((f) => <Chip key={f} label={FONT_LABEL[f]} active={prefs.font === f} onPress={() => setQuotePrefs({ font: f })} />)}</Chips>
      <T size={13} muted>Fundo</T>
      <Chips>{(Object.keys(BG_LABEL) as QuoteBg[]).map((b) => <Chip key={b} label={BG_LABEL[b]} active={prefs.bg === b} onPress={() => setQuotePrefs({ bg: b })} />)}</Chips>
      {(prefs.font !== DEFAULT_PREFS.font || prefs.bg !== DEFAULT_PREFS.bg) && <Button kind="ghost" label="Repor o aspecto" onPress={() => setQuotePrefs({ font: DEFAULT_PREFS.font, bg: DEFAULT_PREFS.bg })} />}
      <Button label="Fechar" onPress={onClose} />
    </Sheet>
  );
}

/** Botão da barra para mudar o aspecto do cartão. */
/* ---------- ecrã principal ---------- */

const FAVS_PREVIEW = 5;
const LIST_PAGE = 40;

function MotivationHome() {
  const { theme } = useTheme();
  const scrollRef = useRef<any>(null);
  const prefs = useQuotePrefs();
  const undo = useUndo();
  const [now] = useState(() => new Date());
  const day = dateKey(now);
  const daily = getQuoteOfDay(prefs.category);
  const [extra, setExtra] = useState<Quote | null>(null);
  const [look, setLook] = useState(false);
  const [allFavs, setAllFavs] = useRouteState('favoritas', false);
  const [showHistory, setShowHistory] = useRouteState('historico', false);
  const [browse, setBrowse] = useRouteState('biblioteca', false);
  const [libLimit, setLibLimit] = useState(LIST_PAGE);
  const [libQuery, setLibQuery] = useState('');

  const [favs, setFavs] = useStored<Quote[]>(K.favs, cleanFavs, []);
  const [history, setHistory, historyReady] = useStored<Seen[]>(K.history, cleanHistory, []);
  const [opened, setOpened, openedReady] = useStored<string[]>(K.opened, cleanDays, []);
  const [doneDays, setDoneDays] = useStored<string[]>(K.doneDays, cleanDays, []);
  const [intent, setIntent] = useStored<Intent | null>(K.intent(day), cleanIntent, null);

  // Regista o dia de hoje e a frase do dia, uma vez, depois de ler o que estava guardado.
  useEffect(() => { if (openedReady && !opened.includes(day)) setOpened(addDay(opened, day)); }, [openedReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (historyReady) { const next = rememberSeen(history, daily, day); if (next !== history) setHistory(next); } }, [historyReady, daily.text]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = extra ?? daily;
  const isToday = shown.text === daily.text;
  const saved = isFav(favs, shown);
  const cells = useMemo(() => lastDays(opened, doneDays, day), [opened, doneDays, day]);
  const run = useMemo(() => streak(opened, day), [opened, day]);
  const list = useMemo(() => quotesIn(prefs.category), [prefs.category]);

  const show = (q: Quote) => {
    setExtra(q.text === daily.text ? null : q);
    setHistory(rememberSeen(history, q, day));
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  };
  const another = () => { const q = pickAnother(list, shown); if (q) show(q); };
  const toggleSaved = () => {
    if (!saved) { tap('success'); learnFrom(LEARN, 'guardado', shown.text, shown.category ? [shown.category] : undefined).catch(() => {}); }
    setFavs(toggleFav(favs, shown));
  };
  const removeFav = (q: Quote) => {
    const before = favs;
    setFavs(favs.filter((f) => f.text !== q.text));
    undo.show('Frase retirada das guardadas.', () => setFavs(before));
  };
  const share = async () => { try { await Share.share({ message: quoteText(shown) }); } catch {} };
  const pickCategory = (c: Category | null) => { setQuotePrefs({ category: c }); setExtra(null); setLibLimit(LIST_PAGE); };
  const setIntentText = (text: string) => {
    setIntent({ text, done: intent?.text === text ? intent.done : false });
    learnFrom(LEARN, 'lido', text).catch(() => {});
  };
  const toggleIntent = () => {
    if (!intent) return;
    const done = !intent.done;
    setIntent({ ...intent, done });
    setDoneDays(done ? addDay(doneDays, day) : doneDays.filter((d) => d !== day));
  };
  const suggestion = CHALLENGES[dayIndex(CHALLENGES.length, 3)];
  const favsShown = allFavs ? favs : favs.slice(0, FAVS_PREVIEW);

  return (
    <Screen title="Motivação" subtitle={`${greeting(now.getHours())}. Hoje é ${longDate(now)}.`} scrollRef={scrollRef}
      right={<AccaoTopo icon="ajustes" label="Aspecto do cartão" onPress={() => setLook(true)} />}>
      <HeroFade id={shown.text}>
        <QuoteHero q={shown} prefs={prefs} label={isToday ? 'Frase do dia' : 'Outra frase'} saved={saved} onSave={toggleSaved} onShare={share} onAnother={another} />
      </HeroFade>
      {!isToday && (
        <Pressable onPress={() => { tap('select'); setExtra(null); }} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
          <T size={14} weight="600" style={{ color: theme.accent }}>Voltar à frase do dia</T>
        </Pressable>
      )}

      <SectionTitle>Intenção de hoje</SectionTitle>
      <IntentCard intent={intent} onSet={setIntentText} onToggle={toggleIntent} suggestion={suggestion} />

      <SectionTitle>Uma palavra para hoje</SectionTitle>
      <WordCard day={day} intent={intent} />

      <Card style={{ paddingVertical: 20 }}><Rhythm cells={cells} run={run} /></Card>

      <SectionTitle>Categoria</SectionTitle>
      <Chips>
        <Chip label="Todas" active={!prefs.category} onPress={() => pickCategory(null)} />
        {CATEGORIES.map((c) => <Chip key={c} label={c} active={prefs.category === c} onPress={() => pickCategory(c)} />)}
      </Chips>
      <T size={12} muted>A frase do dia, o widget do ecrã inicial e Outra seguem a categoria escolhida.</T>

      <SectionTitle action={favs.length > FAVS_PREVIEW ? <Chip label={allFavs ? 'Menos' : `Todas (${favs.length})`} active={allFavs} onPress={() => setAllFavs(!allFavs)} /> : undefined}>Guardadas</SectionTitle>
      {favs.length === 0 ? (
        <EmptyState title="Ainda sem frases guardadas" hint="Toque em Guardar numa frase para a encontrar aqui." />
      ) : (
        <>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {favsShown.map((f) => <Row key={f.text} title={f.text} subtitle={f.author} onPress={() => show(f)} onLongPress={() => removeFav(f)} />)}
          </Card>
          <T size={12} muted>Toque para ver a frase. Mantenha premida para a retirar.</T>
        </>
      )}
      {undo.bar}

      <SectionTitle action={<Chip label={showHistory ? 'Esconder' : 'Mostrar'} active={showHistory} onPress={() => setShowHistory(!showHistory)} />}>Histórico</SectionTitle>
      {showHistory && (history.length === 0 ? <T muted size={14}>As frases que vir aparecem aqui.</T> : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {history.slice(0, 30).map((s, i) => (
            <Row key={`${s.day}-${i}`} title={s.text} subtitle={[s.author, shortDay(s.day)].filter(Boolean).join('. ')} onPress={() => show(ALL_QUOTES.find((q) => q.text === s.text) ?? s)} />
          ))}
        </Card>
      ))}

      <SectionTitle action={<Chip label={browse ? 'Esconder' : `Ver ${list.length}`} active={browse} onPress={() => setBrowse(!browse)} />}>{prefs.category ? `Biblioteca: ${prefs.category}` : 'Biblioteca'}</SectionTitle>
      {browse && (() => {
        const found = searchQuotes(libQuery, list);
        return (
          <>
            <SearchField value={libQuery} onChangeText={(v) => { setLibQuery(v); setLibLimit(LIST_PAGE); }} placeholder="Procurar por palavra ou autor" />
            {found.length ? (
              <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
                {found.slice(0, libLimit).map((q) => <Row key={q.text} title={q.text} subtitle={q.author} onPress={() => show(q)} />)}
              </Card>
            ) : <T size="nota" muted>Nenhuma frase com essas palavras. Experimente outra palavra ou o nome do autor.</T>}
            {found.length > libLimit && <Button kind="ghost" label={`Mostrar mais ${Math.min(LIST_PAGE, found.length - libLimit)}`} onPress={() => setLibLimit((n) => n + LIST_PAGE)} />}
          </>
        );
      })()}
      <Attribution>{`${ALL_QUOTES.length} frases de autores em domínio público e provérbios populares, em português, guardadas no telefone.`}</Attribution>
      <LookSheet visible={look} onClose={() => setLook(false)} prefs={prefs} />
    </Screen>
  );
}

/** Cartão do ecrã inicial com a frase do dia. */
function QuoteHomeCard() {
  const { go } = useNav();
  const { theme } = useTheme();
  const prefs = useQuotePrefs();
  const q = getQuoteOfDay(prefs.category);
  return (
    <Card onPress={() => go('motivation')} accessibilityLabel={`Frase do dia: ${q.text}. ${q.author}`}>
      <Dot size={13} color={theme.accent}>Frase do dia</Dot>
      <T size={18} weight="600" style={{ lineHeight: 25, marginTop: 12, fontFamily: fontFamily(prefs.font) }} numberOfLines={5}>{q.text}</T>
      <T size={14} muted style={{ marginTop: 8 }}>{q.author}</T>
    </Card>
  );
}

registerModule({
  id: 'motivation',
  en: { title: "Motivation", tagline: "Quote of the day, an intention and a word for today" },
  title: 'Motivação',
  glyph: 'F',
  tagline: 'Frase do dia, intenção e uma palavra para hoje',
  order: 8,
  screens: { index: MotivationHome },
  HomeCard: QuoteHomeCard,
  sources: [],
});

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { registerModule, type ScreenProps, type SearchResult } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { useResource } from '@nothing/core/useResource';
import { openInside } from '@nothing/core/openInside';
import {
  Attribution, Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Field, Loading, Screen, SearchField, SectionTitle, Sheet, T, tap, alerta } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import {
  askAbout, explain, forgetInterests, learnFrom, quiz, summarize, topInterests, translatePt, useAi, useInterests, type QuizItem,
} from '@nothing/services/ai';
import { openFullText, recentFor, searchPapers, wikiDefinition } from './api';
import {
  GRADES, SORT_LABEL, SOURCE_LABEL, asPaper, clozeCards, dueCards, dueCountLabel, formatAuthors, intervalLabel, matchesLibrary, paperMeta,
  paperTopics, previewInterval, quizToCards, rankForYou, rankPapers, studyText, streakLabel, suggestSearches, daysBetweenIso,
  type Card as StudyCard, type Paper, type SortMode, type SourceId,
} from './logic';
import {
  addCards, addStudyTopic, cachedFeed, deleteCard, getCards, getLibrary, removePaper, removeStudyTopic, reviewCard, savePaper, setNote,
  storeFeed, today, updateCard, useCards, useLibrary, useReviewedToday, useReviewStreak, useTopics,
} from './store';
import { AiOutput, ModelNotice, PaperBadges, PaperList, QuizView, useAiTask } from './ui';
import './tools';

/*
 * Estudo: literatura científica aberta (OpenAlex, arXiv, Europe PMC) com o modelo FDAIE do próprio telefone
 * para traduzir, resumir, explicar, responder e testar. Biblioteca com notas, cartões com repetição espaçada
 * e temas de estudo. Tudo o que a pessoa estuda fica no telefone; a aprendizagem contínua ordena "Para si".
 */

const APP = 'study';
const LEARN = 'estudo';

/* ---------- início ---------- */

function useDue() {
  const { data: cards, ready } = useCards();
  const t = today();
  return { cards, due: useMemo(() => dueCards(cards, t), [cards, t]), ready };
}

function StudyHome() {
  const { go } = useNav();
  const { theme } = useTheme();
  const [q, setQ] = useState('');
  const { data: topics, ready: topicsReady } = useTopics();
  const { data: library } = useLibrary();
  const { cards, due } = useDue();
  const reviewed = useReviewedToday().data;
  const streak = streakLabel(useReviewStreak().data);
  const interests = useInterests(LEARN);
  const learned = useMemo(() => topInterests(interests, 6), [interests]);
  const feedTopics = useMemo(() => suggestSearches(topics, learned, 3), [topics, learned]);
  const feedKey = feedTopics.join('|');
  const [force, setForce] = useState(0);
  const savedKeys = useMemo(() => new Set(library.map((s) => s.paper.key)), [library]);

  const feed = useResource<Paper[]>({
    enabled: topicsReady && feedTopics.length > 0,
    deps: [feedKey, force],
    load: async () => {
      if (!force) { const hit = await cachedFeed(feedKey); if (hit) return hit; }
      const list = await recentFor(feedTopics, today());
      storeFeed(feedKey, list);
      return list;
    },
  });
  const forYou = useMemo(() => rankForYou(feed.data ?? [], interests, savedKeys).slice(0, 12), [feed.data, interests, savedKeys]);
  const suggestions = suggestSearches(topics, learned, 8);
  const search = (v: string) => { if (v.trim()) go(APP, 'pesquisa', { q: v.trim() }); };
  const open = (p: Paper) => go(APP, 'artigo', { paper: p });

  return (
    <Screen title="Estudo" onRefresh={feedTopics.length ? () => setForce((n) => n + 1) : undefined} refreshing={feed.status === 'loading' && force > 0}>
      <SearchField value={q} onChangeText={setQ} onSubmit={search} placeholder="Pesquisar artigos científicos" />
      {suggestions.length > 0 && <Chips>{suggestions.map((s) => <Chip key={s} label={s} onPress={() => search(s)} />)}</Chips>}

      <Card tone={due.length ? 'invert' : 'card'} onPress={() => go(APP, cards.length ? (due.length ? 'rever' : 'cartoes') : 'cartao')}
        accessibilityLabel={cards.length ? dueCountLabel(due.length) : 'Criar o primeiro cartão'}>
        <T size={12} weight="600" style={{ color: due.length ? theme.onInvert : theme.muted }}>Rever hoje</T>
        <Dot size={26} color={due.length ? theme.onInvert : undefined} style={{ marginTop: 4 }}>
          {cards.length ? (due.length ? String(due.length) : 'Em dia') : 'Sem cartões'}
        </Dot>
        <T size={14} style={{ marginTop: 4, color: due.length ? theme.onInvert : theme.muted }}>
          {cards.length
            ? (due.length ? `${due.length === 1 ? 'cartão' : 'cartões'} à espera. Toque para começar.` : `${reviewed ? `${reviewed} revistos hoje. ` : ''}Volte amanhã para a próxima revisão.`)
            : 'Crie cartões à mão ou a partir de um artigo, com o teste ou a explicação.'}
        </T>
        {!!streak && <T size="nota" weight="600" style={{ marginTop: 8, color: due.length ? theme.onInvert : theme.ink }}>{streak}</T>}
      </Card>

      <SectionTitle action={<Button kind="ghost" size="s" label="Gerir" onPress={() => go(APP, 'temas')} />}>Os seus temas</SectionTitle>
      {topicsReady && !topics.length ? (
        <EmptyState title="Ainda não tem temas" hint="Acrescente o que está a estudar para receber aqui artigos novos." action={{ label: 'Acrescentar tema', onPress: () => go(APP, 'temas') }} />
      ) : (
        <Chips>{topics.map((t) => <Chip key={t} label={t} onPress={() => search(t)} />)}</Chips>
      )}

      <SectionTitle>Para si</SectionTitle>
      {!feedTopics.length ? (
        <T size={14} muted>Os artigos novos aparecem aqui quando acrescentar temas ou fizer as primeiras pesquisas.</T>
      ) : feed.status === 'loading' && !feed.data ? (
        <Loading label="A procurar artigos novos" />
      ) : feed.status === 'error' ? (
        <ErrorState message={feed.error ?? 'Não foi possível carregar.'} onRetry={() => setForce((n) => n + 1)} />
      ) : forYou.length ? (
        <>
          <T size={13} muted>{`Novidades sobre ${feedTopics.join(', ')}, ordenadas pelo que tem estudado.`}</T>
          <PaperList papers={forYou} onOpen={open} />
        </>
      ) : (
        <EmptyState title="Sem artigos novos" hint="Tente outros temas ou puxe para actualizar." />
      )}

      <SectionTitle>Estudo</SectionTitle>
      <Group>
        <Line title="Biblioteca" subtitle={library.length ? `${library.length} ${library.length === 1 ? 'artigo guardado' : 'artigos guardados'}` : 'Artigos guardados e notas'} onPress={() => go(APP, 'biblioteca')} />
        <Line title="Cartões" subtitle={cards.length ? `${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'}, ${dueCountLabel(due.length).toLowerCase()}` : 'Repetição espaçada'} onPress={() => go(APP, 'cartoes')} />
        <Line last title="O que o Estudo aprendeu" subtitle={learned.length ? learned.slice(0, 4).join(', ') : 'Os temas que mais estuda, para ver e apagar'} onPress={() => go(APP, 'temas')} />
      </Group>
      <Attribution>Fontes: OpenAlex, arXiv, Europe PMC e Wikipédia. O que estuda fica no telefone.</Attribution>
    </Screen>
  );
}

/* ---------- pesquisa ---------- */

const SOURCE_FILTERS: { id: 'todas' | SourceId; label: string }[] = [
  { id: 'todas', label: 'Todas as fontes' },
  { id: 'openalex', label: SOURCE_LABEL.openalex },
  { id: 'arxiv', label: 'arXiv (física, matemática, informática)' },
  { id: 'europepmc', label: 'Europe PMC (biomedicina)' },
];

function SearchScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const initial = typeof params.q === 'string' ? params.q : '';
  const [q, setQ] = useRouteState<string>('query', initial);
  const [draft, setDraft] = useState(q);
  const [sort, setSort] = useRouteState<SortMode>('sort', 'relevancia');
  const [oa, setOa] = useRouteState<boolean>('oa', false);
  const [src, setSrc] = useRouteState<'todas' | SourceId>('src', 'todas');
  const interests = useInterests(LEARN);

  const res = useResource({
    enabled: q.trim().length > 1,
    deps: [q, sort, oa],
    load: () => searchPapers(q, { oa, sort }),
  });
  const wiki = useResource({ enabled: q.trim().length > 1, deps: [q], load: () => wikiDefinition(q) });

  const learnedFor = useRef('');
  useEffect(() => {
    if (q.trim().length > 1 && learnedFor.current !== q) { learnedFor.current = q; learnFrom(LEARN, 'pesquisa', q).catch(() => {}); }
  }, [q]);

  const list = useMemo(() => {
    const all = res.data?.papers ?? [];
    const filtered = src === 'todas' ? all : all.filter((p) => p.sources.includes(src));
    return rankPapers(filtered, q, sort, interests);
  }, [res.data, src, q, sort, interests]);

  return (
    <Screen title="Pesquisa" onRefresh={res.reload} refreshing={res.status === 'loading' && !!res.data}>
      <SearchField value={draft} onChangeText={setDraft} onSubmit={(v) => { if (v.trim()) setQ(v.trim()); }} placeholder="Tema, conceito, autor ou DOI" />
      <Chips>{(Object.keys(SORT_LABEL) as SortMode[]).map((m) => <Chip key={m} label={SORT_LABEL[m]} active={sort === m} onPress={() => setSort(m)} />)}<Chip label="Só acesso aberto" active={oa} onPress={() => setOa(!oa)} /></Chips>
      <Chips>{SOURCE_FILTERS.map((f) => <Chip key={f.id} label={f.label} active={src === f.id} onPress={() => setSrc(f.id)} />)}</Chips>

      {wiki.status === 'ready' && wiki.data && (
        <Card onPress={() => openInside(wiki.data!.url, { title: wiki.data!.title, reader: true })} accessibilityLabel={`Definição de ${wiki.data.title} na Wikipédia`}>
          <T size={12} muted weight="600">Definição, Wikipédia</T>
          <T weight="700" style={{ marginTop: 4 }}>{wiki.data.title}</T>
          <T size={14} muted numberOfLines={5} style={{ marginTop: 4 }}>{wiki.data.extract}</T>
        </Card>
      )}

      {q.trim().length < 2 ? (
        <EmptyState title="Escreva o que quer estudar" hint="Por exemplo: fotossíntese, redes neuronais, malária ou um DOI." />
      ) : res.status === 'loading' && !res.data ? (
        <Loading label="A pesquisar no OpenAlex, arXiv e Europe PMC" />
      ) : res.status === 'error' ? (
        <ErrorState message={res.error ?? 'Não foi possível pesquisar.'} onRetry={res.reload} />
      ) : (
        <>
          {!!res.data?.failed.length && <T size={13} muted>{`Sem resposta de ${res.data.failed.join(' e ')}. A mostrar as outras fontes.`}</T>}
          {list.length ? (
            <>
              <T size={13} muted>{`${list.length} ${list.length === 1 ? 'artigo' : 'artigos'}`}</T>
              <PaperList papers={list} onOpen={(p) => go(APP, 'artigo', { paper: p })} />
            </>
          ) : (
            <EmptyState title="Nenhum artigo encontrado" hint={oa || src !== 'todas' ? 'Tire os filtros ou use outras palavras.' : 'Experimente palavras em inglês: a maior parte da literatura científica está em inglês.'} />
          )}
        </>
      )}
      <Attribution>Dados do OpenAlex (CC0), arXiv e Europe PMC. Os resumos pertencem aos autores e editoras.</Attribution>
    </Screen>
  );
}

/* ---------- artigo ---------- */

type Level = 'simples' | 'estudante' | 'especialista';
const LEVEL_LABEL: Record<Level, string> = { simples: 'Simples', estudante: 'Estudante', especialista: 'Especialista' };

function PaperScreen({ params }: ScreenProps) {
  const { go, back } = useNav();
  const { theme } = useTheme();
  const { ready } = useAi();
  const { data: library, ready: libReady } = useLibrary();
  const fromParams = useMemo(() => asPaper(params.paper), [params.paper]);
  const key = fromParams?.key ?? (typeof params.key === 'string' ? params.key : '');
  const saved = library.find((s) => s.paper.key === key);
  const paper = fromParams ?? saved?.paper ?? null;

  const busy = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const tr = useAiTask(busy, setBusy);
  const sum = useAiTask(busy, setBusy);
  const exp = useAiTask(busy, setBusy);
  const ans = useAiTask(busy, setBusy);
  const [showOriginal, setShowOriginal] = useState(false);
  const [level, setLevel] = useState<Level>('estudante');
  const [question, setQuestion] = useState('');
  const [quizItems, setQuizItems] = useState<QuizItem[] | null>(null);
  const [quizState, setQuizState] = useState<'idle' | 'working' | 'empty'>('idle');
  const [sumByModel, setSumByModel] = useState(true);
  const [note, setNoteText] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const studied = useRef(false);

  useEffect(() => { if (saved && note === null) setNoteText(saved.note); }, [saved, note]);

  // Tradução automática do resumo quando o modelo está pronto.
  const abstract = paper?.abstract ?? '';
  useEffect(() => {
    if (!ready || !abstract) return;
    tr.run((onText) => translatePt(abstract, onText));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, abstract]);

  if (!paper) {
    return (
      <Screen title="Artigo">
        {libReady ? <EmptyState title="Artigo não encontrado" hint="Pode ter sido retirado da biblioteca." action={{ label: 'Voltar', onPress: back }} /> : <Loading />}
      </Screen>
    );
  }

  const translated = tr.status === 'done' || tr.status === 'working' ? tr.text : '';
  const shownAbstract = !showOriginal && translated ? translated : abstract;
  const text = studyText(paper, abstract);
  const markStudied = () => {
    if (studied.current) return;
    studied.current = true;
    learnFrom(LEARN, 'estudado', `${paper.title} ${paper.keywords.join(' ')}`, paperTopics(paper)).catch(() => {});
  };

  const toggleSave = async () => {
    if (saved) {
      alerta('Retirar da biblioteca?', 'A nota deste artigo também é apagada. Os cartões ficam.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Retirar', style: 'destructive', onPress: () => { removePaper(paper.key); setNoteText(null); } },
      ]);
      return;
    }
    if (await savePaper(paper)) { tap('success'); learnFrom(LEARN, 'guardado', `${paper.title} ${paper.keywords.join(' ')}`, paperTopics(paper)).catch(() => {}); }
    else alerta('Não foi possível guardar', 'A base de dados do telefone não respondeu. Tente de novo.');
  };

  const openText = async () => {
    setOpening(true);
    const r = await openFullText(paper, go).catch(() => 'none' as const);
    setOpening(false);
    if (r === 'none') alerta('Texto completo indisponível', 'Esta fonte não indica onde ler o artigo completo.');
    else markStudied();
  };

  const makeCards = async (list: { front: string; back: string }[], what: string) => {
    if (!list.length) { alerta('Sem cartões', `Não foi possível criar cartões ${what}.`); return; }
    const n = await addCards(list, paper.key);
    alerta(n ? 'Cartões criados' : 'Sem cartões', n ? `${n} ${n === 1 ? 'cartão novo' : 'cartões novos'} em Cartões. A primeira revisão é hoje.` : 'A base de dados do telefone não respondeu. Tente de novo.', n ? [
      { text: 'Fechar', style: 'cancel' },
      { text: 'Rever agora', onPress: () => go(APP, 'rever') },
    ] : undefined);
  };

  const runQuiz = async () => {
    if (busy.current) return;
    busy.current = true; setBusy(true);
    setQuizState('working'); setQuizItems(null);
    const items = await quiz(text, 4).catch(() => [] as QuizItem[]);
    busy.current = false; setBusy(false);
    if (items.length) { setQuizItems(items); setQuizState('idle'); markStudied(); } else setQuizState('empty');
  };

  const linkedCards = (n: number) => (n ? `${n} ${n === 1 ? 'cartão' : 'cartões'} deste artigo` : '');

  return (
    <Screen title="Artigo">
      <View style={{ gap: 8 }}>
        <T size={22} weight="700" selectable style={{ lineHeight: 30 }}>{paper.title}</T>
        <T size={14} muted>{formatAuthors(paper.authors, 6)}</T>
        {!!paperMeta(paper) && <T size={14} muted>{paperMeta(paper)}</T>}
        <PaperBadges p={paper} />
        {paper.keywords.length > 0 && <T size={13} muted>{`Temas: ${paper.keywords.slice(0, 6).join(', ')}`}</T>}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={saved ? 'Guardado' : 'Guardar'} kind={saved ? 'ghost' : 'solid'} onPress={toggleSave} />
        {!!(paper.pdfUrl || paper.url) && <Button kind="ghost" label={opening ? 'A abrir...' : paper.pdfUrl ? 'Ler o PDF' : 'Abrir o artigo'} disabled={opening} onPress={openText} />}
        <Button kind="ghost" label="Novo cartão" onPress={() => go(APP, 'cartao', { paperKey: paper.key })} />
      </View>

      <SectionTitle action={translated ? (
        <Pressable onPress={() => setShowOriginal(!showOriginal)} hitSlop={8} accessibilityRole="button"><T size={13} weight="600" style={{ color: theme.accent }}>{showOriginal ? 'Ver tradução' : 'Ver original'}</T></Pressable>
      ) : undefined}>Resumo do artigo</SectionTitle>
      {abstract ? (
        <Card>
          <T size={12} muted weight="600">
            {translated && !showOriginal
              ? (tr.status === 'working' ? 'A traduzir com o modelo FDAIE, no telefone...' : 'Tradução para português pelo modelo FDAIE, no telefone. Pode conter erros.')
              : 'Texto original, na língua do artigo'}
          </T>
          <T size={15} selectable style={{ marginTop: 8, lineHeight: 24 }}>{shownAbstract}</T>
          {!ready && <T size={13} muted style={{ marginTop: 8 }}>Para ler a tradução em português, descarregue o modelo FDAIE em Definições, Modelos.</T>}
        </Card>
      ) : (
        <EmptyState title="Esta fonte não tem o resumo" hint={paper.pdfUrl || paper.url ? 'Abra o texto completo para ler o artigo.' : 'Pesquise o título noutra fonte.'} />
      )}

      {!!abstract && (
        <>
          <SectionTitle>Estudar com o FDAIE</SectionTitle>
          {!ready && <ModelNotice what="Explicar, perguntar e testar" />}

          <Card>
            <T weight="700">Resumir</T>
            <T size={13} muted style={{ marginTop: 2 }}>{ready ? 'Três frases em português.' : 'Sem modelo, escolhe as frases mais importantes do texto original.'}</T>
            <Button kind="ghost" label="Resumir" disabled={isBusy} style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={() => sum.run(async (onText) => {
              const r = await summarize(text, { title: paper.title, sentences: 3, onText });
              setSumByModel(r.byModel); markStudied();
              return r.text;
            })} />
            <AiOutput status={sum.status} text={sum.text} label={sum.status === 'done' ? (sumByModel ? 'Resumo pelo modelo FDAIE' : 'Resumo por extracção, sem modelo') : undefined} />
            {sum.status === 'done' && <Button kind="ghost" label="Criar cartões deste resumo" style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={() => makeCards(clozeCards(sum.text, 4, paper.title), 'deste resumo')} />}
          </Card>

          {ready && (
            <>
              <Card>
                <T weight="700">Explicar</T>
                <View style={{ marginTop: 12 }}><Chips>{(Object.keys(LEVEL_LABEL) as Level[]).map((l) => <Chip key={l} label={LEVEL_LABEL[l]} active={level === l} onPress={() => setLevel(l)} />)}</Chips></View>
                <Button kind="ghost" label="Explicar" disabled={isBusy} style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={() => { markStudied(); exp.run((onText) => explain(text, level, onText)); }} />
                <AiOutput status={exp.status} text={exp.text} label={exp.status === 'done' ? `Explicação, nível ${LEVEL_LABEL[level].toLowerCase()}` : undefined} />
                {exp.status === 'done' && <Button kind="ghost" label="Criar cartões desta explicação" style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={() => makeCards(clozeCards(exp.text, 4, paper.title), 'desta explicação')} />}
              </Card>

              <Card>
                <T weight="700">Perguntar</T>
                <Field value={question} onChangeText={setQuestion} placeholder="Por exemplo: que método usaram?" containerStyle={{ marginTop: 12 }} returnKeyType="send"
                  onSubmitEditing={() => { if (question.trim() && !isBusy) { markStudied(); ans.run((onText) => askAbout(text, question.trim(), onText)); } }} />
                <Button kind="ghost" label="Perguntar" disabled={isBusy || !question.trim()} style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={() => { markStudied(); ans.run((onText) => askAbout(text, question.trim(), onText)); }} />
                <AiOutput status={ans.status} text={ans.text} label={ans.status === 'done' ? 'Resposta com base no resumo' : undefined} />
              </Card>

              <Card>
                <T weight="700">Testar-me</T>
                <T size={13} muted style={{ marginTop: 2 }}>Quatro perguntas de escolha múltipla sobre o resumo.</T>
                <Button kind="ghost" label={quizItems ? 'Novo teste' : 'Começar o teste'} disabled={isBusy} style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={runQuiz} />
                {quizState === 'working' && <Loading label="A preparar as perguntas" />}
                {quizState === 'empty' && <T size={14} muted style={{ marginTop: 8 }}>O modelo não conseguiu criar perguntas. Tente de novo.</T>}
                {quizItems && <View style={{ marginTop: 16 }}><QuizView items={quizItems} onMakeCards={() => makeCards(quizToCards(quizItems), 'deste teste')} /></View>}
              </Card>
            </>
          )}
        </>
      )}

      {saved && (
        <>
          <SectionTitle>As suas notas</SectionTitle>
          <Field value={note ?? ''} onChangeText={setNoteText} multiline placeholder="Apontamentos sobre este artigo" maxHeight={320}
            onBlur={() => { if (note !== null && note !== saved.note) setNote(paper.key, note); }} />
          <CardsOfPaper paperKey={paper.key} label={linkedCards} />
        </>
      )}
      {!saved && <T size={13} muted>Guarde o artigo para tomar notas e o ler mais tarde sem ligação.</T>}
    </Screen>
  );
}

function CardsOfPaper({ paperKey, label }: { paperKey: string; label: (n: number) => string }) {
  const { go } = useNav();
  const { data } = useCards();
  const n = data.filter((c) => c.paperKey === paperKey).length;
  if (!n) return null;
  return <Button kind="ghost" label={label(n)} onPress={() => go(APP, 'cartoes', { paperKey })} style={{ alignSelf: 'flex-start' }} />;
}

/* ---------- biblioteca ---------- */

function LibraryScreen() {
  const { go } = useNav();
  const { data, ready } = useLibrary();
  const [q, setQ] = useState('');
  const list = data.filter((s) => matchesLibrary(s.paper, s.note, q));
  const notes = new Map(data.map((s) => [s.paper.key, s.note]));
  return (
    <Screen title="Biblioteca">
      {!ready ? <Loading /> : !data.length ? (
        <EmptyState title="A biblioteca está vazia" hint="Guarde artigos para os ler mais tarde e tomar notas. Fica tudo no telefone." action={{ label: 'Pesquisar artigos', onPress: () => go(APP, 'index') }} />
      ) : (
        <>
          <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder="Procurar na biblioteca" />
          {list.length ? (
            <PaperList papers={list.map((s) => s.paper)} onOpen={(p) => go(APP, 'artigo', { key: p.key })} note={(p) => (notes.get(p.key) ?? '').slice(0, 80) || undefined} />
          ) : <EmptyState title="Nada encontrado" hint="Procure por título, autor, revista ou palavras das suas notas." />}
        </>
      )}
    </Screen>
  );
}

/* ---------- cartões ---------- */

function CardsScreen({ params }: ScreenProps) {
  const { go } = useNav();
  const { cards, due, ready } = useDue();
  const paperKey = typeof params.paperKey === 'string' ? params.paperKey : '';
  const list = paperKey ? cards.filter((c) => c.paperKey === paperKey) : cards;
  const [edit, setEdit] = useState<StudyCard | null>(null);
  const t = today();
  return (
    <Screen title="Cartões">
      <Card tone={due.length ? 'invert' : 'card'}>
        <CardsHeader due={due.length} total={cards.length} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {due.length > 0 && <Button kind="accent" label="Rever agora" onPress={() => go(APP, 'rever')} />}
          <Button kind={due.length ? 'solid' : 'ghost'} label="Novo cartão" onPress={() => go(APP, 'cartao', paperKey ? { paperKey } : {})} />
        </View>
      </Card>
      {!ready ? <Loading /> : !list.length ? (
        <EmptyState title="Ainda não tem cartões" hint="Num artigo, use Testar-me ou Explicar e depois Criar cartões. Também pode escrever cartões à mão." />
      ) : (
        <Group>
          {list.map((c, i) => (
            <Line key={c.id} last={i === list.length - 1} title={c.front} subtitle={`Próxima revisão: ${intervalLabel(daysBetweenIso(t, c.due))}`} onPress={() => setEdit(c)} />
          ))}
        </Group>
      )}
      <EditCardSheet card={edit} onClose={() => setEdit(null)} />
    </Screen>
  );
}

function CardsHeader({ due, total }: { due: number; total: number }) {
  const { theme } = useTheme();
  const color = due ? theme.onInvert : undefined;
  return (
    <>
      <Dot size={24} color={color}>{dueCountLabel(due)}</Dot>
      <T size={14} style={{ marginTop: 4, color: due ? theme.onInvert : theme.muted }}>{`${total} ${total === 1 ? 'cartão' : 'cartões'} no total. Cada resposta marca a próxima revisão: o que sabe bem aparece cada vez menos.`}</T>
    </>
  );
}

function EditCardSheet({ card, onClose }: { card: StudyCard | null; onClose: () => void }) {
  const [front, setFront] = useState('');
  const [backText, setBack] = useState('');
  useEffect(() => { if (card) { setFront(card.front); setBack(card.back); } }, [card]);
  return (
    <Sheet visible={!!card} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <Dot size={22}>Editar cartão</Dot>
        <Field label="Frente" value={front} onChangeText={setFront} multiline />
        <Field label="Verso" value={backText} onChangeText={setBack} multiline />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label="Guardar" disabled={!front.trim() || !backText.trim()} onPress={async () => { if (card) await updateCard(card, front, backText); onClose(); }} />
          <Button kind="ghost" label="Apagar" onPress={() => {
            if (!card) return;
            alerta('Apagar cartão?', card.front.slice(0, 120), [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Apagar', style: 'destructive', onPress: async () => { await deleteCard(card.id); onClose(); } },
            ]);
          }} />
        </View>
      </View>
    </Sheet>
  );
}

function NewCardScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const [front, setFront] = useState(typeof params.front === 'string' ? params.front : '');
  const [backText, setBack] = useState(typeof params.back === 'string' ? params.back : '');
  const paperKey = typeof params.paperKey === 'string' && params.paperKey ? params.paperKey : undefined;
  const [saving, setSaving] = useState(false);
  const save = async (again: boolean) => {
    setSaving(true);
    const n = await addCards([{ front, back: backText }], paperKey);
    setSaving(false);
    if (!n) { alerta('Não foi possível guardar', 'A base de dados do telefone não respondeu. Tente de novo.'); return; }
    tap('success');
    if (again) { setFront(''); setBack(''); } else back();
  };
  const ok = !!front.trim() && !!backText.trim() && !saving;
  return (
    <Screen title="Novo cartão">
      <Field label="Frente" helper="Uma pergunta ou um conceito" value={front} onChangeText={setFront} multiline autoFocus />
      <Field label="Verso" helper="A resposta, curta" value={backText} onChangeText={setBack} multiline />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label="Guardar" disabled={!ok} onPress={() => save(false)} />
        <Button kind="ghost" label="Guardar e criar outro" disabled={!ok} onPress={() => save(true)} />
      </View>
    </Screen>
  );
}

function ReviewScreen() {
  const { back, go } = useNav();
  const { theme } = useTheme();
  const [queue, setQueue] = useState<StudyCard[] | null>(null);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const studiedText = useRef<string[]>([]);
  const t = today();

  useEffect(() => { getCards().then((c) => setQueue(dueCards(c, t))).catch(() => setQueue([])); }, [t]);
  // No fim da sessão, o que foi estudado alimenta os interesses aprendidos.
  useEffect(() => () => { if (studiedText.current.length) learnFrom(LEARN, 'estudado', studiedText.current.join('. ')).catch(() => {}); }, []);

  if (!queue) return <Screen title="Rever"><Loading /></Screen>;
  const card = queue[0];
  if (!card) {
    return (
      <Screen title="Rever">
        {done ? (
          <Card>
            <Dot size={24}>Revisão concluída</Dot>
            <T muted style={{ marginTop: 8 }}>{`${done} ${done === 1 ? 'resposta' : 'respostas'} nesta sessão. Os próximos cartões aparecem nos dias marcados.`}</T>
            <Button label="Voltar" onPress={back} style={{ marginTop: 16, alignSelf: 'flex-start' }} />
          </Card>
        ) : (
          <EmptyState title="Nada para rever hoje" hint="Os cartões aparecem aqui no dia da revisão." action={{ label: 'Ver cartões', onPress: () => go(APP, 'cartoes') }} />
        )}
      </Screen>
    );
  }

  const answer = async (g: (typeof GRADES)[number]['grade']) => {
    tap(g >= 3 ? 'success' : 'warn');
    const next = await reviewCard(card, g);
    studiedText.current.push(card.front);
    setDone((n) => n + 1);
    setShown(false);
    // O que não sabia volta ao fim da fila desta sessão.
    setQueue((qq) => (qq ? [...qq.slice(1), ...(next.due <= t ? [next] : [])] : qq));
  };

  return (
    <Screen title="Rever">
      <T size={13} muted>{`${queue.length} ${queue.length === 1 ? 'cartão' : 'cartões'} por rever`}</T>
      <Card>
        <T size={12} muted weight="600">Pergunta</T>
        <T size={19} weight="600" selectable style={{ marginTop: 8, lineHeight: 28 }}>{card.front}</T>
        {shown && (
          <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderColor: theme.line }}>
            <T size={12} muted weight="600">Resposta</T>
            <T size={17} selectable style={{ marginTop: 8, lineHeight: 26 }}>{card.back}</T>
          </View>
        )}
      </Card>
      {!shown ? (
        <Button label="Mostrar resposta" onPress={() => { tap('select'); setShown(true); }} />
      ) : (
        <>
          <T size={13} muted>Como correu?</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {GRADES.map((g) => (
              <Button key={g.grade} kind={g.grade === 4 ? 'solid' : 'ghost'} label={`${g.label}, ${intervalLabel(previewInterval(card, g.grade, t))}`} onPress={() => answer(g.grade)} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

/* ---------- temas e aprendizagem ---------- */

function TopicsScreen() {
  const { go } = useNav();
  const { theme } = useTheme();
  const { data: topics, ready } = useTopics();
  const interests = useInterests(LEARN);
  const learned = topInterests(interests, 12);
  const [draft, setDraft] = useState('');
  const add = async () => {
    const v = draft.trim();
    if (v.length < 2) return;
    const ok = await addStudyTopic(v);
    if (ok) { setDraft(''); tap('success'); } else alerta('Tema repetido', 'Esse tema já está na lista.');
  };
  return (
    <Screen title="Temas">
      <SectionTitle>O que está a estudar</SectionTitle>
      <Field value={draft} onChangeText={setDraft} placeholder="Por exemplo: genética, cálculo, energia solar" returnKeyType="done" onSubmitEditing={add} />
      <Button label="Acrescentar tema" disabled={draft.trim().length < 2} onPress={add} style={{ alignSelf: 'flex-start' }} />
      {!ready ? <Loading /> : topics.length ? (
        <Group>
          {topics.map((t, i) => (
            <Line key={t} last={i === topics.length - 1} title={t} subtitle="Tocar para pesquisar" onPress={() => go(APP, 'pesquisa', { q: t })}
              right={<Pressable onPress={() => { tap('select'); removeStudyTopic(t); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Retirar ${t}`}><T size={13} weight="600" muted>Retirar</T></Pressable>} />
          ))}
        </Group>
      ) : <EmptyState title="Sem temas" hint="Os temas escolhem os artigos novos que aparecem em Para si." />}

      <SectionTitle>O que o Estudo aprendeu</SectionTitle>
      <T size={14} muted>Temas tirados das suas pesquisas, dos artigos que guarda e do que estuda. Perdem peso com o tempo e ficam só no telefone.</T>
      {learned.length ? (
        <>
          <Group>
            {learned.map((t, i) => (
              <Line key={t} last={i === learned.length - 1} title={t} onPress={() => go(APP, 'pesquisa', { q: t })}
                right={<Pressable onPress={() => { tap('select'); forgetInterests(LEARN, t); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Esquecer ${t}`}><T size={13} weight="600" muted>Esquecer</T></Pressable>} />
            ))}
          </Group>
          <Button kind="ghost" label="Apagar tudo o que aprendeu" style={{ alignSelf: 'flex-start' }} onPress={() => alerta('Apagar o que o Estudo aprendeu?', 'As sugestões voltam ao início. A biblioteca, os cartões e os temas ficam.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Apagar', style: 'destructive', onPress: () => { forgetInterests(LEARN); } },
          ])} />
        </>
      ) : <T size={14} muted>Ainda nada. Pesquise e estude alguns artigos.</T>}
    </Screen>
  );
}

/* ---------- cartão do ecrã inicial ---------- */

function StudyHomeCard() {
  const { go } = useNav();
  const { cards, due } = useDue();
  return (
    <Card onPress={() => go(APP, due.length ? 'rever' : 'index')} accessibilityLabel={`Estudo. ${dueCountLabel(due.length)}`}>
      <T size={12} muted weight="600">Estudo</T>
      <Dot size={22} numberOfLines={1} style={{ marginTop: 4 }}>{cards.length ? dueCountLabel(due.length) : 'Começar a estudar'}</Dot>
      <T size={14} muted numberOfLines={2} style={{ marginTop: 4 }}>
        {due.length ? 'Toque para rever agora.' : cards.length ? 'Está em dia com as revisões.' : 'Pesquise artigos científicos e crie cartões.'}
      </T>
    </Card>
  );
}

/* ---------- pesquisa global ---------- */

async function searchStudy(q: string): Promise<SearchResult[]> {
  const v = q.trim();
  if (v.length < 2) return [];
  const [lib, cards] = await Promise.all([getLibrary(), getCards()]);
  const out: SearchResult[] = lib.filter((s) => matchesLibrary(s.paper, s.note, v)).slice(0, 5)
    .map((s) => ({ id: `p:${s.paper.key}`, moduleId: APP, title: s.paper.title, subtitle: `Biblioteca, ${formatAuthors(s.paper.authors, 1)}`, screen: 'artigo', params: { key: s.paper.key } }));
  const lower = v.toLowerCase();
  for (const c of cards.filter((x) => `${x.front} ${x.back}`.toLowerCase().includes(lower)).slice(0, 3)) {
    out.push({ id: `c:${c.id}`, moduleId: APP, title: c.front, subtitle: 'Cartão de estudo', screen: 'cartoes', params: {} });
  }
  out.push({ id: `q:${v}`, moduleId: APP, title: `Pesquisar artigos científicos: ${v}`, subtitle: 'Estudo, OpenAlex, arXiv e Europe PMC', screen: 'pesquisa', params: { q: v } });
  return out;
}

registerModule({
  id: 'study',
  en: { title: "Study", tagline: "Scientific papers, explained on your phone" },
  title: 'Estudo',
  glyph: 'E',
  tagline: 'Artigos científicos, explicados no telefone',
  order: 18,
  screens: {
    index: StudyHome, pesquisa: SearchScreen, artigo: PaperScreen, biblioteca: LibraryScreen,
    cartoes: CardsScreen, cartao: NewCardScreen, rever: ReviewScreen, temas: TopicsScreen,
  },
  HomeCard: StudyHomeCard,
  search: searchStudy,
  sources: [
    { name: 'OpenAlex (metadados e resumos de artigos científicos)', url: 'https://openalex.org', licence: 'Dados CC0; sem chave tem um limite diário de pedidos' },
    { name: 'arXiv (artigos de física, matemática, informática e outras áreas)', url: 'https://arxiv.org', licence: 'Metadados CC0; obrigado ao arXiv pela interoperabilidade de acesso aberto. Cada artigo tem a licença dos autores' },
    { name: 'Europe PMC (literatura biomédica)', url: 'https://europepmc.org', licence: 'API aberta; os resumos e textos têm os direitos dos autores e editoras' },
    { name: 'Wikipédia em português (definições)', url: 'https://pt.wikipedia.org', licence: 'CC BY-SA 4.0' },
  ],
});

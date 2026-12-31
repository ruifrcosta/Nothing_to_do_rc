// FDAIE na app PDF: resumir o documento, perguntar ao documento e explicar uma passagem,
// com o modelo local do telefone (packages/services/ai.ts). Sem modelo: resumo por extracção
// e as partes do documento que podem responder à pergunta.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { stopGenerating } from '@nothing/core/llm';
import { useTheme } from '@nothing/core/theme';
import { askAbout, explain, learnFrom, summarize, useAi } from '@nothing/services/ai';
import { Button, Chip, Chips, Dot, Field, Loading, Sheet, T, tap } from '@nothing/ui/componentes';
import { AI_MAX_PARTS, documentText, joinPassage, passageOptions, quickSummary, relevantPassages, sampleParts, splitChunks } from './logic';
import { ModelHint, PdfError, Progress } from './ui';

export type DocText = { pages: string[]; read: number; total: number; truncated: boolean };
type Tab = 'resumo' | 'perguntar' | 'explicar';
type Level = 'simples' | 'estudante' | 'especialista';
const LEVEL_LABEL: Record<Level, string> = { simples: 'Simples', estudante: 'Estudante', especialista: 'Especialista' };
const LEARN = 'pdf';

type Task = { status: 'idle' | 'working' | 'done' | 'empty'; text: string; note?: string };
const IDLE: Task = { status: 'idle', text: '' };

function Output({ task, label }: { task: Task; label: string }) {
  const { theme } = useTheme();
  if (task.status === 'idle') return null;
  return (
    <View style={{ gap: 8, paddingTop: 8 }}>
      <T size={12} muted weight="600">{label}</T>
      {task.status === 'empty'
        ? <T size={14} muted>{task.note ?? 'O modelo não respondeu. Tente de novo.'}</T>
        : <T size={15} selectable style={{ lineHeight: 24 }}>{task.text || task.note || 'A pensar...'}</T>}
      {task.status === 'working' && (
        <Pressable onPress={() => { tap('select'); stopGenerating(); }} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
          <T size={13} weight="600" style={{ color: theme.accent }}>Parar</T>
        </Pressable>
      )}
    </View>
  );
}

export function AiSheet({ visible, onClose, title, page, loadText, loadPage }: {
  visible: boolean; onClose: () => void; title: string; page: number;
  loadText: (onProgress: (read: number, total: number) => void) => Promise<DocText | null>;
  loadPage: (n: number) => Promise<string>;
}) {
  const { theme } = useTheme();
  const ai = useAi();
  const [tab, setTab] = useState<Tab>('resumo');
  const [doc, setDoc] = useState<DocText | null>(null);
  const [extract, setExtract] = useState<{ status: 'idle' | 'working' | 'done' | 'error'; read: number; total: number }>({ status: 'idle', read: 0, total: 0 });
  const [sum, setSum] = useState<Task>(IDLE);
  const [answer, setAnswer] = useState<Task>(IDLE);
  const [expl, setExpl] = useState<Task>(IDLE);
  const [question, setQuestion] = useState('');
  const [passages, setPassages] = useState<string[]>([]);
  const [options, setOptions] = useState<{ page: number; list: string[] } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [level, setLevel] = useState<Level>('estudante');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const cancel = useRef(false);
  useEffect(() => () => { alive.current = false; cancel.current = true; }, []);
  const text = doc ? documentText(doc.pages) : '';
  const hasText = text.replace(/\s/g, '').length >= 60;

  const getText = useCallback(async () => {
    if (doc) return doc;
    setExtract({ status: 'working', read: 0, total: 0 });
    const d = await loadText((read, total) => { if (alive.current) setExtract({ status: 'working', read, total }); });
    if (!alive.current) return null;
    if (d) { setDoc(d); setExtract({ status: 'done', read: d.read, total: d.total }); } else setExtract({ status: 'error', read: 0, total: 0 });
    return d;
  }, [doc, loadText]);

  // Lê o texto do documento quando a folha abre pela primeira vez.
  useEffect(() => { if (visible && extract.status === 'idle') getText(); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const guard = async (run: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    cancel.current = false;
    try { await run(); } catch { /* o estado da tarefa já explica */ } finally { if (alive.current) setBusy(false); }
  };

  /** Resumo progressivo: resume cada parte e depois junta os resumos num só. */
  const runSummary = () => guard(async () => {
    const d = await getText();
    if (!d) return;
    const all = documentText(d.pages);
    if (!ai.ready) {
      const lines = quickSummary(all, 6, title);
      setSum(lines.length ? { status: 'done', text: lines.map((l) => `- ${l}`).join('\n') } : { status: 'empty', text: '', note: 'Não foi possível tirar frases deste documento.' });
      return;
    }
    const parts = sampleParts(splitChunks(all), AI_MAX_PARTS);
    if (parts.length === 1) {
      setSum({ status: 'working', text: '' });
      const r = await summarize(parts[0], { title, sentences: 5, onText: (s) => { if (alive.current) setSum({ status: 'working', text: s }); } });
      if (!alive.current) return;
      setSum(r.text ? { status: 'done', text: r.text, note: r.byModel ? undefined : 'Resumo por extracção.' } : { status: 'empty', text: '' });
      if (r.text) learnFrom(LEARN, 'estudado', `${title}. ${r.text}`).catch(() => {});
      return;
    }
    const partial: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (cancel.current || !alive.current) return;
      setSum({ status: 'working', text: '', note: `A ler a parte ${i + 1} de ${parts.length}.` });
      const r = await summarize(parts[i], { title, sentences: 3 });
      if (r.text) partial.push(r.text);
    }
    if (cancel.current || !alive.current) return;
    setSum({ status: 'working', text: '', note: 'A juntar as partes num só resumo.' });
    const final = await summarize(partial.join('\n\n'), { title, sentences: 6, onText: (s) => { if (alive.current) setSum({ status: 'working', text: s }); } });
    if (!alive.current) return;
    const out = final.text || partial.join(' ');
    setSum(out ? { status: 'done', text: out, note: d.truncated ? `Resumo das primeiras ${d.read} páginas.` : undefined } : { status: 'empty', text: '' });
    if (out) learnFrom(LEARN, 'estudado', `${title}. ${out}`).catch(() => {});
  });

  const runAsk = () => guard(async () => {
    const q = question.trim();
    if (!q) return;
    const d = await getText();
    if (!d) return;
    const all = documentText(d.pages);
    const found = relevantPassages(all, q);
    setPassages(found);
    learnFrom(LEARN, 'pesquisa', q).catch(() => {});
    if (!ai.ready) {
      setAnswer(found.length ? { status: 'done', text: '', note: 'Partes do documento que falam disto:' } : { status: 'empty', text: '', note: 'Não encontrei partes do documento com estas palavras. Experimente outras.' });
      return;
    }
    setAnswer({ status: 'working', text: '' });
    const out = await askAbout(found.length ? found.join('\n\n') : all, q, (s) => { if (alive.current) setAnswer({ status: 'working', text: s }); });
    if (!alive.current) return;
    setAnswer(out ? { status: 'done', text: out } : { status: 'empty', text: '' });
  });

  const loadOptions = useCallback(async (n: number) => {
    setOptions(null);
    setPicked(new Set());
    let s = '';
    try { s = doc?.pages[n - 1] ?? await loadPage(n); } catch { s = ''; }
    if (alive.current) setOptions({ page: n, list: passageOptions(s) });
  }, [doc, loadPage]);
  useEffect(() => { if (visible && tab === 'explicar' && options?.page !== page) loadOptions(page); }, [visible, tab, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const runExplain = () => guard(async () => {
    if (!options) return;
    const passage = picked.size ? joinPassage(options.list, picked) : options.list.join(' ');
    if (!passage.trim()) return;
    setExpl({ status: 'working', text: '' });
    const out = await explain(passage, level, (s) => { if (alive.current) setExpl({ status: 'working', text: s }); });
    if (!alive.current) return;
    setExpl(out ? { status: 'done', text: out } : { status: 'empty', text: '' });
  });

  const close = () => { if (busy) { cancel.current = true; stopGenerating(); } onClose(); };
  const extracting = extract.status === 'working';

  return (
    <Sheet visible={visible} onClose={close}>
      <Dot size={22}>FDAIE neste documento</Dot>
      <Chips>
        <Chip label="Resumir" active={tab === 'resumo'} onPress={() => setTab('resumo')} />
        <Chip label="Perguntar" active={tab === 'perguntar'} onPress={() => setTab('perguntar')} />
        <Chip label="Explicar" active={tab === 'explicar'} onPress={() => setTab('explicar')} />
      </Chips>
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
        {extracting && (
          <View style={{ gap: 8 }}>
            <T size={13} muted>{extract.total ? `A ler o texto: página ${extract.read} de ${extract.total}.` : 'A ler o texto do documento.'}</T>
            <Progress value={extract.total ? extract.read / extract.total : null} />
          </View>
        )}
        {extract.status === 'error' && <PdfError title="Sem texto" message="Não foi possível ler o texto do documento. Volte a abrir o documento e tente de novo." onRetry={() => { setExtract({ status: 'idle', read: 0, total: 0 }); getText(); }} />}
        {extract.status === 'done' && !hasText && (
          <PdfError title="Documento sem texto" message="Este PDF parece ser uma imagem digitalizada, sem texto que o modelo possa ler. Pode continuar a vê-lo normalmente." />
        )}

        {tab === 'resumo' && (extract.status !== 'done' || hasText) && (
          <>
            <T size={14} muted style={{ lineHeight: 21 }}>
              {ai.ready ? 'O FDAIE lê o documento por partes e junta tudo num resumo curto.' : 'Sem o modelo, o resumo mostra as frases mais importantes do documento.'}
            </T>
            <Button kind="accent" label={sum.status === 'done' ? 'Resumir de novo' : 'Resumir documento'} disabled={busy || extracting} onPress={runSummary} />
            {sum.status === 'working' && !sum.text && sum.note && <T size={13} muted>{sum.note}</T>}
            <Output task={sum.status === 'working' && !sum.text ? { ...sum, note: undefined } : sum} label={ai.ready ? 'Resumo' : 'Frases mais importantes'} />
            {sum.status === 'done' && !!sum.note && <T size={12} muted>{sum.note}</T>}
            {!ai.ready && <ModelHint what="Um resumo escrito por palavras próprias é feito" />}
          </>
        )}

        {tab === 'perguntar' && (extract.status !== 'done' || hasText) && (
          <>
            <Field value={question} onChangeText={setQuestion} placeholder="Por exemplo: qual é o prazo indicado?" returnKeyType="send" onSubmitEditing={runAsk} accessibilityLabel="Pergunta sobre o documento" maxLength={300} />
            <Button kind="accent" label="Perguntar ao documento" disabled={busy || extracting || !question.trim()} onPress={runAsk} />
            {ai.ready ? <Output task={answer} label="Resposta" /> : answer.status !== 'idle' && <T size={13} muted>{answer.note}</T>}
            {passages.length > 0 && (
              <View style={{ gap: 8 }}>
                {ai.ready && <T size={12} muted weight="600">Partes do documento usadas</T>}
                {passages.slice(0, ai.ready ? 2 : 4).map((p, i) => (
                  <View key={i} style={{ padding: 12, borderRadius: 14, borderWidth: 1, borderColor: theme.line }}>
                    <T size={13} selectable numberOfLines={ai.ready ? 4 : 10} style={{ lineHeight: 20 }}>{p}</T>
                  </View>
                ))}
              </View>
            )}
            {!ai.ready && <ModelHint what="Uma resposta escrita é dada" />}
          </>
        )}

        {tab === 'explicar' && (
          <>
            <T size={14} muted style={{ lineHeight: 21 }}>{`Escolha as frases da página ${page} que quer perceber melhor. Sem escolha, explica a página toda.`}</T>
            {!options ? <Loading label="A ler a página" /> : options.list.length === 0 ? (
              <T size={14} muted>Esta página não tem texto que se possa explicar. Vá para outra página e volte a abrir.</T>
            ) : (
              <View style={{ gap: 8 }}>
                {options.list.map((s, i) => {
                  const on = picked.has(i);
                  return (
                    <Pressable key={i} onPress={() => { tap('select'); setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; }); }}
                      accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                      style={{ padding: 12, borderRadius: 12, borderWidth: on ? 1.5 : 1, borderColor: on ? theme.accent : theme.line, backgroundColor: theme.card }}>
                      <T size={14} style={{ lineHeight: 20 }}>{s}</T>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {ai.ready ? (
              <>
                <Chips>{(Object.keys(LEVEL_LABEL) as Level[]).map((l) => <Chip key={l} label={LEVEL_LABEL[l]} active={level === l} onPress={() => setLevel(l)} />)}</Chips>
                <Button kind="accent" label={picked.size ? `Explicar a selecção (${picked.size})` : 'Explicar a página'} disabled={busy || !options?.list.length} onPress={runExplain} />
                <Output task={expl} label="Explicação" />
              </>
            ) : <ModelHint what="A explicação é escrita" />}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

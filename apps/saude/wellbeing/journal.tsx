import React, { useEffect, useMemo, useState } from 'react';
import { AppState, View } from 'react-native';
import { Ponto } from '@nothing/native';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, IconButton, Row, Screen, SearchField, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
import { Bars, LevelDots, LevelPicker } from './charts';
import { Plus } from './habits';
import { KEYS, MOODS, addDays, dayKey, fmtDay, pad2, todayKey, uid, useSettings, useStored, type Entry } from './store';

export function useJournal() {
  const [entries, setEntries, ready] = useStored<Entry[]>(KEYS.journal, []);
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && typeof e.id === 'string').sort((a, b) => b.at - a.at);
  return { entries: list, setEntries, ready };
}

/** O telefone tem bloqueio configurado e o módulo nativo sabe pedir a confirmação. */
export const canLock = () => { try { return !!Ponto?.deviceSecure?.() && typeof Ponto?.confirmDevice === 'function'; } catch { return false; } };

// O diário fica aberto até a app ir para segundo plano.
let unlocked = false;
AppState.addEventListener('change', (s) => { if (s === 'background') unlocked = false; });

function useLock() {
  const [settings] = useSettings();
  const locked = settings.journalLock && canLock();
  const [open, setOpen] = useState(!locked || unlocked);
  const [msg, setMsg] = useState<string | null>(null);
  const ask = async () => {
    if (!Ponto?.confirmDevice) { setOpen(true); return; }
    try {
      const r = await Ponto.confirmDevice('Diário', 'Confirme que é você para abrir o diário.');
      if (r === 'ok') { unlocked = true; setOpen(true); setMsg(null); }
      else if (r === 'unavailable') { setOpen(true); setMsg('O telefone deixou de ter bloqueio configurado, por isso o diário abriu sem confirmação.'); }
      else setMsg('Confirmação cancelada. Toque em Desbloquear para tentar de novo.');
    } catch {
      setMsg('Não foi possível pedir a confirmação. Tente de novo.');
    }
  };
  useEffect(() => { setOpen(!locked || unlocked); if (locked && !unlocked) ask(); }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ao sair da app com o diário aberto, volta a fechar.
  useEffect(() => {
    if (!locked) return;
    const sub = AppState.addEventListener('change', (s) => { if (s === 'background') setOpen(false); });
    return () => sub.remove();
  }, [locked]);
  return { open, ask, msg };
}

function Locked({ ask, msg }: { ask: () => void; msg: string | null }) {
  return (
    <Screen title="Diário">
      <Card style={{ paddingVertical: 28 }}>
        <Dot size={28}>Diário bloqueado</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>Use o bloqueio do telefone para abrir.</T>
        {!!msg && <T size={14} style={{ marginTop: 8 }}>{msg}</T>}
        <Button kind="accent" label="Desbloquear" onPress={ask} style={{ marginTop: 20 }} />
      </Card>
    </Screen>
  );
}

const titleOf = (e: Entry) => e.text.trim().split('\n')[0]?.slice(0, 80) || MOODS[e.mood - 1] || 'Entrada';
const timeOf = (e: Entry) => { const d = new Date(e.at); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

/** Diário: entradas com humor e etiquetas, pesquisa, humor das últimas duas semanas e bloqueio opcional. */
export function JournalScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const lock = useLock();
  const { entries, ready } = useJournal();
  const [query, setQuery] = useRouteState('q', '');
  const [tag, setTag] = useRouteState<string | null>('tag', null);
  const [typed, setTyped] = useState(query);

  const tags = useMemo(() => {
    const count = new Map<string, number>();
    entries.forEach((e) => e.tags.forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 20);
  }, [entries]);

  if (!lock.open) return <Locked ask={lock.ask} msg={lock.msg} />;

  const q = query.trim().toLowerCase();
  const shown = entries.filter((e) => (!tag || e.tags.includes(tag)) && (!q || e.text.toLowerCase().includes(q) || e.tags.some((t) => t.toLowerCase().includes(q))));
  const todays = entries.filter((e) => e.day === todayKey());
  const days = Array.from({ length: 14 }, (_, i) => addDays(new Date(), i - 13));
  const moodBars = days.map((d, i) => {
    const list = entries.filter((e) => e.day === dayKey(d));
    return { label: i % 2 === 1 ? String(d.getDate()) : '', value: list.length ? list.reduce((a, e) => a + e.mood, 0) / list.length : 0, highlight: i === 13 };
  });

  return (
    <Screen title="Diário" right={<IconButton label="Nova entrada" onPress={() => go('wellbeing', 'entrada')}><Plus /></IconButton>}>
      <Card style={{ paddingVertical: 24 }}>
        <T size={13} weight="600" style={{ color: theme.accent }}>{todays.length ? 'Hoje' : 'Como está hoje?'}</T>
        {todays.length ? (
          <>
            <Dot size={28} style={{ marginTop: 8 }}>{MOODS[todays[0].mood - 1]}</Dot>
            <T muted size={14} numberOfLines={2}>{titleOf(todays[0])}</T>
            <Button kind="ghost" label="Escrever outra entrada" onPress={() => go('wellbeing', 'entrada')} style={{ marginTop: 16 }} />
          </>
        ) : (
          <View style={{ marginTop: 12 }}>
            <LevelPicker value={0} onChange={(mood) => go('wellbeing', 'entrada', { mood })} names={MOODS} />
          </View>
        )}
      </Card>

      {entries.length > 0 && (
        <>
          <SectionTitle>Humor, últimas duas semanas</SectionTitle>
          <Bars data={moodBars} height={80} format={(v) => (v ? MOODS[Math.round(v) - 1] : 'sem registo')} />
        </>
      )}

      <SectionTitle>Entradas</SectionTitle>
      {entries.length > 0 && <SearchField value={typed} onChangeText={(v) => { setTyped(v); if (!v) setQuery(''); }} onSubmit={setQuery} placeholder="Pesquisar no diário" />}
      {tags.length > 0 && (
        <Chips>
          <Chip label="Todas" active={!tag} onPress={() => setTag(null)} />
          {tags.map((t) => <Chip key={t} label={t} active={tag === t} onPress={() => setTag(tag === t ? null : t)} />)}
        </Chips>
      )}
      {ready && entries.length === 0 ? (
        <EmptyState title="Ainda sem entradas" hint="Escolha como se sente para começar a primeira." action={{ label: 'Escrever', onPress: () => go('wellbeing', 'entrada') }} />
      ) : shown.length === 0 ? (
        <EmptyState title="Nada encontrado" hint="Experimente outra palavra ou outra etiqueta." />
      ) : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {shown.slice(0, 100).map((e) => (
            <Row key={e.id} title={titleOf(e)} subtitle={`${fmtDay(e.day)}, ${timeOf(e)}${e.tags.length ? `. ${e.tags.join(', ')}` : ''}`}
              left={<LevelDots level={e.mood} size={6} />} onPress={() => go('wellbeing', 'entrada', { id: e.id })} />
          ))}
        </Card>
      )}
      <T size={12} muted>{canLock() ? 'O diário fica só neste telefone. Pode pedir o bloqueio do telefone para o abrir nas definições da app.' : 'O diário fica só neste telefone e não sai dele.'}</T>
    </Screen>
  );
}

/** Escrever ou corrigir uma entrada. */
export function EntryScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const lock = useLock();
  const { entries, setEntries, ready } = useJournal();
  const editing = entries.find((e) => e.id === params.id) ?? null;
  const [mood, setMood] = useState<number>(editing?.mood ?? (typeof params.mood === 'number' ? params.mood : 3));
  const [text, setText] = useState(editing?.text ?? '');
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [newTag, setNewTag] = useState('');
  const [loaded, setLoaded] = useState(!params.id);

  // A entrada pode chegar depois do primeiro desenho (dados ainda a carregar).
  useEffect(() => {
    if (!loaded && editing) { setMood(editing.mood); setText(editing.text); setTags(editing.tags); setLoaded(true); }
  }, [editing, loaded]);

  const known = useMemo(() => [...new Set(entries.flatMap((e) => e.tags))].slice(0, 16), [entries]);
  if (!lock.open) return <Locked ask={lock.ask} msg={lock.msg} />;
  if (params.id && ready && !editing) {
    return <Screen title="Entrada"><EmptyState title="Entrada não encontrada" hint="Pode ter sido apagada." action={{ label: 'Voltar', onPress: back }} /></Screen>;
  }

  const addTag = () => {
    const t = newTag.trim().toLowerCase().replace(/[,;]+/g, ' ').slice(0, 24);
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setNewTag('');
  };
  const toggleTag = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);
  const saveEntry = () => {
    const pending = newTag.trim().toLowerCase();
    const allTags = pending && !tags.includes(pending) ? [...tags, pending] : tags;
    const e: Entry = editing
      ? { ...editing, mood, text: text.trim(), tags: allTags }
      : { id: uid(), day: todayKey(), at: Date.now(), mood, text: text.trim(), tags: allTags };
    setEntries(editing ? entries.map((x) => (x.id === e.id ? e : x)) : [e, ...entries]);
    tap('success');
    back();
  };
  const remove = () => editing && alerta('Apagar entrada', 'Apagar esta entrada do diário? Não é possível desfazer.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { setEntries(entries.filter((x) => x.id !== editing.id)); back(); } },
  ]);

  return (
    <Screen title={editing ? fmtDay(editing.day) : 'Nova entrada'}>
      <SectionTitle>Como se sente</SectionTitle>
      <LevelPicker value={mood} onChange={setMood} names={MOODS} />
      <Field value={text} onChangeText={setText} placeholder="O que aconteceu hoje, o que pensou, o que quer lembrar" multiline maxHeight={360} maxLength={4000} counter containerStyle={{ marginTop: 8 }} />
      <SectionTitle>Etiquetas</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Field value={newTag} onChangeText={setNewTag} placeholder="trabalho, família, treino" onSubmitEditing={addTag} returnKeyType="done" maxLength={24} style={{ flex: 1 }} autoCapitalize="none" />
        <Button kind="ghost" label="Juntar" onPress={addTag} disabled={!newTag.trim()} />
      </View>
      {(tags.length > 0 || known.length > 0) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[...new Set([...tags, ...known])].map((t) => <Chip key={t} label={t} active={tags.includes(t)} onPress={() => toggleTag(t)} />)}
        </View>
      )}
      <Button label="Guardar" onPress={saveEntry} style={{ marginTop: 12 }} />
      {editing && <Button kind="ghost" label="Apagar entrada" onPress={remove} />}
    </Screen>
  );
}

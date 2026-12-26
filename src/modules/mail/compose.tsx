import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { PontoMail, mailErrorMessage, type MailMessage } from '../../../modules/ponto/mail';
import { useNav } from '../../core/nav';
import { Button, Chip, Chips, EmptyState, Field, Screen, T, tap } from '../../ui/kit';
import { addressList, bodyText, deleteDraft, getDraft, longDate, newId, personFull, saveDraft, useAccounts, type Draft } from './store';

type Mode = 'new' | 'reply' | 'replyAll' | 'forward';

const prefix = (p: string, subject: string) => (new RegExp(`^${p}\\s*:`, 'i').test(subject.trim()) ? subject : `${p}: ${subject}`);

function quote(m: MailMessage) {
  const who = m.from ? personFull(m.from) : 'Remetente desconhecido';
  const lines = bodyText(m).split('\n').map((l) => `> ${l}`).join('\n');
  return `\n\nEm ${longDate(m.date)}, ${who} escreveu:\n${lines}`;
}

function forwardBlock(m: MailMessage) {
  return [
    '', '', '---------- Mensagem reencaminhada ----------',
    `De: ${m.from ? personFull(m.from) : ''}`,
    `Data: ${longDate(m.date)}`,
    `Assunto: ${m.subject}`,
    `Para: ${m.to.map(personFull).join(', ')}`,
    ...(m.cc.length ? [`Cc: ${m.cc.map(personFull).join(', ')}`] : []),
    '', bodyText(m),
  ].join('\n');
}

export function ComposeScreen({ params }: { params: Record<string, any> }) {
  const { back, go } = useNav();
  const accounts = useAccounts();
  const mode = (params.mode as Mode) ?? 'new';
  const source = params.source as MailMessage | undefined;
  const [accountId, setAccountId] = useState<string | null>((params.accountId as string) ?? null);
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [ready, setReady] = useState(false);
  const meta = useRef<{ id: string; inReplyTo?: string; references?: string }>({ id: (params.draftId as string) ?? newId() });
  const sent = useRef(false);

  // Conta por omissão: a pedida, a do rascunho ou a primeira.
  useEffect(() => {
    if (!accountId && accounts.length) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  // Preenche a partir de um rascunho, de uma resposta ou de uma ligação mailto.
  useEffect(() => {
    let live = true;
    (async () => {
      if (params.draftId) {
        const d = await getDraft(String(params.draftId));
        if (d && live) {
          if (d.accountId) setAccountId(d.accountId);
          setTo(d.to); setCc(d.cc); setBcc(d.bcc); setShowCc(!!(d.cc || d.bcc)); setSubject(d.subject); setBody(d.body);
          meta.current = { id: d.id, inReplyTo: d.inReplyTo, references: d.references };
        }
      } else if (source && mode !== 'new') {
        const own = accounts.find((a) => a.id === params.accountId)?.email ?? '';
        const replyTarget = source.replyTo.length ? source.replyTo : source.from ? [source.from] : [];
        if (mode === 'forward') {
          setSubject(prefix('Enc', source.subject));
          setBody(forwardBlock(source));
        } else {
          setTo(addressList(replyTarget, [own]));
          if (mode === 'replyAll') {
            const others = addressList([...source.to, ...source.cc], [own, ...replyTarget.map((p) => p.address)]);
            setCc(others);
            setShowCc(!!others);
          }
          setSubject(prefix('Re', source.subject));
          setBody(quote(source));
          meta.current.inReplyTo = source.messageId ?? undefined;
          meta.current.references = [source.references, source.messageId].filter(Boolean).join(' ') || undefined;
        }
      } else {
        if (params.to) setTo(String(params.to));
        if (params.subject) setSubject(String(params.subject));
      }
      if (live) setReady(true);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Guarda o rascunho enquanto escreve e ao sair, sem perguntar.
  const latest = useRef<Draft | null>(null);
  latest.current = { id: meta.current.id, accountId, to, cc, bcc, subject, body, inReplyTo: meta.current.inReplyTo, references: meta.current.references, updated: Date.now() };
  // Só guarda depois de a pessoa mudar alguma coisa (uma resposta aberta e fechada não cria rascunho).
  const initial = useRef<string | null>(null);
  const snap = (d: Draft | null) => (d ? [d.accountId, d.to, d.cc, d.bcc, d.subject, d.body].join('\u0000') : '');
  useEffect(() => { if (ready) initial.current = snap(latest.current); }, [ready]);
  const hasContent = (d: Draft | null) => !!d && initial.current !== null && snap(d) !== initial.current && !!(d.to.trim() || d.subject.trim() || d.body.replace(/\s/g, '').length > 0);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { if (!sent.current && hasContent(latest.current)) saveDraft(latest.current as Draft); }, 1500);
    return () => clearTimeout(t);
  }, [ready, to, cc, bcc, subject, body, accountId]);
  useEffect(() => () => { if (!sent.current && hasContent(latest.current)) saveDraft({ ...(latest.current as Draft), updated: Date.now() }); }, []);

  if (!PontoMail) return <Screen title="Escrever"><EmptyState title="Correio indisponível" hint="Actualize o NOTHING para enviar correio a partir daqui." /></Screen>;
  if (accounts.length === 0) {
    return <Screen title="Escrever"><EmptyState title="Sem contas ligadas" hint="Junte uma conta de correio para poder enviar." action={{ label: 'Juntar conta', onPress: () => go('mail', 'setup') }} /></Screen>;
  }

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const title = mode === 'reply' || mode === 'replyAll' ? 'Responder' : mode === 'forward' ? 'Reencaminhar' : 'Nova mensagem';

  const doSend = async () => {
    if (!PontoMail || sending) return;
    setSending(true);
    try {
      await PontoMail.send(account.id, { to, cc, bcc, subject, body, inReplyTo: meta.current.inReplyTo, references: meta.current.references });
      sent.current = true;
      await deleteDraft(meta.current.id);
      tap('success');
      back();
    } catch (e) {
      Alert.alert('A mensagem não foi enviada', `${mailErrorMessage(e)} O texto ficou guardado nos rascunhos.`);
      if (latest.current) saveDraft(latest.current);
    } finally {
      setSending(false);
    }
  };
  const send = () => {
    if (!(to.trim() || cc.trim() || bcc.trim())) { Alert.alert('Falta o destinatário', 'Escreva pelo menos um endereço em Para.'); return; }
    if (!subject.trim()) {
      Alert.alert('Enviar sem assunto?', 'A mensagem não tem assunto.', [
        { text: 'Escrever assunto', style: 'cancel' },
        { text: 'Enviar', onPress: doSend },
      ]);
      return;
    }
    doSend();
  };
  const discard = () => Alert.alert('Descartar mensagem', 'Apagar este texto e o rascunho guardado?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Descartar', style: 'destructive', onPress: () => { sent.current = true; deleteDraft(meta.current.id); back(); } },
  ]);

  return (
    <Screen title={title} right={
      <Pressable onPress={send} disabled={sending} accessibilityRole="button" accessibilityLabel="Enviar" hitSlop={10} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, opacity: sending ? 0.4 : 1 }}>
        <T size={15} weight="700">{sending ? 'A enviar' : 'Enviar'}</T>
      </Pressable>
    }>
      {accounts.length > 1 ? (
        <View style={{ gap: 6 }}>
          <T size={13} muted>De</T>
          <Chips>
            {accounts.map((a) => <Chip key={a.id} label={a.email} active={a.id === account.id} onPress={() => setAccountId(a.id)} />)}
          </Chips>
        </View>
      ) : <T size={13} muted>{`De: ${account.name ? `${account.name} <${account.email}>` : account.email}`}</T>}

      <Field value={to} onChangeText={setTo} placeholder="Para" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" accessibilityLabel="Para" />
      {showCc ? (
        <>
          <Field value={cc} onChangeText={setCc} placeholder="Cc, com cópia" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" accessibilityLabel="Com cópia" />
          <Field value={bcc} onChangeText={setBcc} placeholder="Bcc, com cópia oculta" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" accessibilityLabel="Com cópia oculta" />
        </>
      ) : (
        <Pressable onPress={() => { tap('select'); setShowCc(true); }} accessibilityRole="button" hitSlop={8} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <T size={14} weight="600">Juntar Cc e Bcc</T>
        </Pressable>
      )}
      <Field value={subject} onChangeText={setSubject} placeholder="Assunto" accessibilityLabel="Assunto" />
      <Field value={body} onChangeText={setBody} placeholder="Escreva a mensagem" multiline textAlignVertical="top" accessibilityLabel="Mensagem"
        style={{ minHeight: 260, paddingTop: 14, paddingBottom: 14, lineHeight: 24 }} />
      {mode === 'forward' && source && source.attachments.length > 0 && (
        <T size={12} muted>Os anexos da mensagem original não seguem no reencaminhamento.</T>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={sending ? 'A enviar' : 'Enviar'} onPress={send} disabled={sending} style={{ flex: 1 }} />
        <Button kind="ghost" label="Descartar" onPress={discard} />
      </View>
      <T size={12} muted>O texto fica guardado nos rascunhos deste telefone enquanto escreve.</T>
    </Screen>
  );
}

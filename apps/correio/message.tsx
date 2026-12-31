import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import { WebView as RNWebView } from 'react-native-webview';
import { PontoMail, mailErrorMessage, type MailAttachment, type MailMessage } from '@nothing/native/mail';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, EmptyState, ErrorState, Loading, Screen, T, tap, alerta, MEDIA } from '@nothing/ui/componentes';
import { runAction } from './actions';
import { accountById, isTrusted, longDate, patchItem, personFull, personName, sizeLabel, trust, type Item } from './store';
import { Avatar, confirmForever } from './ui';

// As definições de tipos da WebView ainda não acompanham o React 19; o componente funciona igual.
const WebView = RNWebView as unknown as React.ComponentType<any>;

/** Documento da mensagem, com uma política de segurança que bloqueia scripts e, até autorização, imagens remotas. */
function buildDoc(html: string, allowRemote: boolean, accent: string) {
  const remote = allowRemote ? ' https: http:' : '';
  const csp = `default-src 'none'; img-src data: cid:${remote}; style-src 'unsafe-inline'${remote}; font-src data:${remote}; media-src 'none'; script-src 'none'`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>html,body{margin:0;padding:0;background:#FFFFFF;color:#111111}body{padding:16px 20px 24px;font:16px/1.55 sans-serif;overflow-wrap:anywhere;word-wrap:break-word}
img{max-width:100%!important;height:auto!important}table{max-width:100%!important}a{color:${accent}}pre{white-space:pre-wrap}blockquote{margin:0 0 0 8px;padding-left:12px;border-left:2px solid #DDDDDD;color:#555555}</style>
</head><body>${html}</body></html>`;
}

/** Mede a altura do documento para a WebView ficar do tamanho da mensagem, dentro do deslocamento do ecrã. */
const MEASURE = `(function(){function s(){try{window.ReactNativeWebView.postMessage(String(Math.ceil(document.documentElement.scrollHeight||document.body.scrollHeight)))}catch(e){}}
s();window.addEventListener('load',s);setTimeout(s,300);setTimeout(s,1200);
Array.prototype.forEach.call(document.images,function(i){i.addEventListener('load',s);i.addEventListener('error',s)});
if(window.ResizeObserver){new ResizeObserver(s).observe(document.body)}})();true;`;

export function MessageScreen({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { go, back } = useNav();
  const id = String(params.accountId ?? '');
  const path = String(params.path ?? 'INBOX');
  const uid = Number(params.uid);
  const role = String(params.role ?? '');
  const item = params.item as Item | undefined;
  const account = accountById(id);
  const [msg, setMsg] = useState<MailMessage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allow, setAllow] = useState(false);
  const [height, setHeight] = useState(240);
  const [flagged, setFlagged] = useState(!!item?.flagged);
  const [saving, setSaving] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!PontoMail) return;
    setError(null);
    try {
      const m = await PontoMail.getMessage(id, path, uid);
      setMsg(m);
      setFlagged(m.flagged);
      if (item) patchItem(item.key, { seen: true });
      if (m.from?.address && (await isTrusted(m.from.address))) setAllow(true);
    } catch (e) {
      setError(mailErrorMessage(e));
    }
  }, [id, path, uid, item]);
  useEffect(() => { load(); }, [load]);

  const doc = useMemo(() => (msg?.html ? buildDoc(msg.html, allow, theme.accent) : null), [msg, allow, theme.accent]);

  if (!PontoMail || !account || !Number.isFinite(uid)) {
    return <Screen title="Mensagem"><EmptyState title="Mensagem indisponível" hint="A conta já não está ligada ou a mensagem não existe." action={{ label: 'Voltar ao correio', onPress: () => go('mail') }} /></Screen>;
  }

  const ref: Item = item ?? { uid, accountId: id, folder: path, key: `${id}:${path}:${uid}`, from: msg?.from ?? null, to: [], subject: msg?.subject ?? '', date: msg?.date ?? 0, seen: true, flagged, answered: false, hasAttachments: false };
  const inTrash = role === 'trash';
  const canArchive = !['archive', 'all', 'trash'].includes(role);

  const openLink = (url: string) => {
    if (/^mailto:/i.test(url)) {
      const [addr, query] = url.replace(/^mailto:/i, '').split('?');
      const subject = /(?:^|&)subject=([^&]*)/i.exec(query ?? '')?.[1];
      let to = addr;
      let subj = '';
      try { to = decodeURIComponent(addr); subj = subject ? decodeURIComponent(subject) : ''; } catch {}
      go('mail', 'compose', { accountId: id, to, subject: subj });
      return;
    }
    // Ligações do email abrem dentro do NOTHING; chamadas seguem para o telefone; outras apps só com escolha.
    if (!openInside(url)) alerta('Ligação não suportada', 'Esta ligação não abriu. Tente de novo.');
  };

  const archive = async () => { if (await runAction(ref, 'archive')) back(); };
  const remove = () => {
    const run = async () => { if (await runAction(ref, 'delete')) back(); };
    if (inTrash) confirmForever(run); else run();
  };
  const unread = async () => { if (await runAction(ref, 'unseen')) back(); };
  const toggleFlag = async () => {
    const next = !flagged;
    setFlagged(next);
    if (!(await runAction(ref, next ? 'flag' : 'unflag'))) setFlagged(!next);
  };
  const compose = (mode: 'reply' | 'replyAll' | 'forward') => {
    if (!msg) return;
    go('mail', 'compose', { accountId: id, mode, source: msg });
  };
  const saveAtt = async (a: MailAttachment) => {
    if (!PontoMail || saving !== null) return;
    setSaving(a.index);
    try {
      const r = await PontoMail.saveAttachment(id, path, uid, a.index);
      const opened = await PontoMail.openFile(r.uri, r.mime).catch(() => false);
      if (!opened) alerta('Anexo guardado', `${r.name} ficou em ${r.place}. Nenhuma app deste telefone abre este tipo de ficheiro; procure-o na app Ficheiros.`);
    } catch (e) {
      alerta('Não foi possível guardar o anexo', mailErrorMessage(e));
    } finally {
      setSaving(null);
    }
  };
  const trustSender = () => {
    if (msg?.from?.address) trust(msg.from.address);
    setAllow(true);
  };

  const recipients = msg ? [...msg.to, ...msg.cc] : [];

  return (
    <Screen title="" right={msg ? (
      <Pressable onPress={() => { tap('select'); toggleFlag(); }} accessibilityRole="button" accessibilityLabel={flagged ? 'Retirar sinal' : 'Sinalizar'} hitSlop={10}
        style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: flagged ? theme.accent : theme.muted, backgroundColor: flagged ? theme.accent : 'transparent' }} />
      </Pressable>
    ) : undefined}>
      {error ? <ErrorState message={error} onRetry={load} /> : !msg ? <Loading label="A abrir a mensagem" /> : (
        <>
          <Dot size={26} style={{ letterSpacing: 0 }} accessibilityRole="header" selectable>{msg.subject || 'Sem assunto'}</Dot>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Avatar person={msg.from} size={44} />
            <View style={{ flex: 1 }}>
              <T size={15} weight="700" numberOfLines={1}>{personName(msg.from)}</T>
              <T size={13} muted numberOfLines={1} selectable>{msg.from?.address ?? ''}</T>
            </View>
            <T size={12} muted>{longDate(msg.date)}</T>
          </View>
          {recipients.length > 0 && (
            <T size={13} muted numberOfLines={3} selectable>{`Para: ${msg.to.map(personFull).join(', ')}${msg.cc.length ? `\nCc: ${msg.cc.map(personFull).join(', ')}` : ''}`}</T>
          )}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label="Responder" onPress={() => compose('reply')} />
            {recipients.length > 1 && <Button kind="ghost" label="Responder a todos" onPress={() => compose('replyAll')} />}
            <Button kind="ghost" label="Reencaminhar" onPress={() => compose('forward')} />
          </View>

          {msg.hasRemote && !allow && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
              <T size={13} style={{ flex: 1 }}>As imagens remotas estão bloqueadas. Assim o remetente não sabe quando abriu a mensagem.</T>
              <View style={{ gap: 8 }}>
                <Pressable onPress={() => { tap(); setAllow(true); }} accessibilityRole="button" hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
                  <T size={13} weight="700">Mostrar imagens</T>
                </Pressable>
                {!!msg.from?.address && (
                  <Pressable onPress={() => { tap(); trustSender(); }} accessibilityRole="button" hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
                    <T size={13} weight="600" muted>Sempre deste remetente</T>
                  </Pressable>
                )}
              </View>
            </View>
          )}

          {doc ? (
            <View style={{ marginHorizontal: -20, height, backgroundColor: MEDIA.papel, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
              <WebView
                onRenderProcessGone={() => {}}
                originWhitelist={['*']}
                source={{ html: doc, baseUrl: 'about:blank' }}
                javaScriptEnabled
                injectedJavaScript={MEASURE}
                onMessage={(e: { nativeEvent: { data: string } }) => { const h = Number(e.nativeEvent.data); if (h > 0) setHeight(Math.min(Math.max(h, 120), 40000)); }}
                onShouldStartLoadWithRequest={(r: { url: string }) => {
                  if (r.url === 'about:blank' || r.url.startsWith('data:') || r.url.startsWith('about:')) return true;
                  openLink(r.url);
                  return false;
                }}
                setSupportMultipleWindows={false}
                scrollEnabled={false}
                nestedScrollEnabled={false}
                forceDarkOn={theme.mode === 'dark'}
                cacheEnabled={false}
                thirdPartyCookiesEnabled={false}
                domStorageEnabled={false}
                style={{ flex: 1, backgroundColor: MEDIA.papel }}
              />
            </View>
          ) : (
            <T size={16} style={{ lineHeight: 26 }} selectable>{msg.text?.trim() || 'Mensagem sem texto.'}</T>
          )}

          {msg.attachments.length > 0 && (
            <Card style={{ paddingVertical: 4 }}>
              {msg.attachments.map((a) => (
                <Pressable key={a.index} onPress={() => saveAtt(a)} accessibilityRole="button" accessibilityLabel={`Abrir anexo ${a.name}`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line, opacity: pressed ? 0.6 : 1 })}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
                    <T size={10} weight="700" muted>{(a.name.split('.').pop() || '').slice(0, 4).toUpperCase()}</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T size={15} weight="600" numberOfLines={1}>{a.name}</T>
                    <T size={12} muted>{saving === a.index ? 'A guardar' : `${sizeLabel(a.size)}${a.size >= 0 ? ', ' : ''}toque para guardar e abrir`}</T>
                  </View>
                </Pressable>
              ))}
            </Card>
          )}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {canArchive && <Button kind="ghost" label="Arquivar" onPress={archive} />}
            <Button kind="ghost" label={inTrash ? 'Apagar de vez' : 'Apagar'} onPress={remove} />
            <Button kind="ghost" label="Marcar como não lida" onPress={unread} />
          </View>
          <T size={12} muted>{`Conta: ${account.email}`}</T>
        </>
      )}
    </Screen>
  );
}


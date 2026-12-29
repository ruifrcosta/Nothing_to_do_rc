// Conversas: privacidade e segurança, número de segurança, telefone e denúncias.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { hasUnlockMethod, securityAvailable, securityInfo, setPolicy, usePolicy } from '@nothing/core/security';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, T } from '@nothing/ui/kit';
import { ChatError } from '@nothing/services/neon';
import {
  REPORT_REASONS, blockUser, clearPhone, hideConversation, isMissing, localPhone, myPhone, reportUser, serverCaps, setPhone,
  type Evidence, type PhoneState, type ReportReason,
} from './backend';
import { protocolStatus } from './sessoes';
import { acceptKey, checkKey, fingerprintDigits, formatSafetyNumber, safetyNumber, sameSafetyNumber, setVerified, type Pins } from './crypto';
import { prepareE2E, useE2E } from './e2e';
import { cachedKeys, fetchKeys, loadPins, savePins } from './keys';
import { formatPhone, normalisePhone, phoneHash } from './phone';
import { isOffline, msgOf, useSessionValue } from './ui';

function Digits({ lines }: { lines: string[] }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 6, alignItems: 'center', paddingVertical: 8 }} accessible accessibilityLabel={`Algarismos: ${lines.join(' ')}`}>
      {lines.map((l, i) => (
        <T key={i} size={20} weight="600" selectable style={{ letterSpacing: 2, color: theme.ink, fontVariant: ['tabular-nums'] }}>{l}</T>
      ))}
    </View>
  );
}

function Toggle({ title, subtitle, value, onChange, disabled }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <Row title={title} subtitle={subtitle} onPress={disabled ? undefined : () => onChange(!value)}
      right={<T size={14} weight="600" style={{ color: value ? theme.accent : theme.muted }}>{value ? 'Ligado' : 'Desligado'}</T>} />
  );
}

// ---------------------------------------------------------------------------
// Privacidade e segurança
// ---------------------------------------------------------------------------

const STATUS_TEXT = {
  unknown: 'A verificar.',
  ready: 'Activa. As mensagens novas só podem ser lidas pelas pessoas da conversa. O servidor guarda apenas texto cifrado.',
  'off-server': 'Ainda não está activa: o servidor das Conversas precisa de ser actualizado. Até lá, as mensagens seguem como antes, sem cifra ponta a ponta, e aparecem marcadas como não cifradas.',
  'no-random': 'Esta versão do NOTHING não tem gerador aleatório seguro, que é preciso para criar as chaves. Actualize a app para activar a cifra.',
  error: 'A chave foi criada neste telefone, mas não foi possível publicá-la. Verifique a internet e tente de novo.',
} as const;

export function SecurityScreen() {
  const { go } = useNav();
  const s = useSessionValue();
  const e2e = useE2E();
  const [policy, ready] = usePolicy();
  const [busy, setBusy] = useState(false);
  const myId = s?.user.id ?? '';
  const identity = e2e.identity;
  const mine = useMemo(() => (identity ? formatSafetyNumber(fingerprintDigits(identity.userId, identity.publicKey)) : []), [identity]);
  const lockAvailable = useMemo(() => securityAvailable(), []);
  const canUnlock = lockAvailable && hasUnlockMethod(securityInfo(), policy);
  const locked = policy.enabled && policy.apps.includes('chat');

  useEffect(() => { if (myId) prepareE2E(myId).catch(() => {}); }, [myId]);
  const [proto, setProto] = useState<{ prekeys: boolean; sessions: number; groups: number } | null>(null);
  useEffect(() => { if (myId && e2e.status === 'ready') protocolStatus(myId).then(setProto).catch(() => {}); }, [myId, e2e.status]);

  const retry = async () => {
    if (!myId) return;
    setBusy(true);
    try { await prepareE2E(myId, true); } finally { setBusy(false); }
  };
  const setLock = (on: boolean) => {
    if (on) setPolicy({ enabled: true, apps: policy.enabled ? [...new Set([...policy.apps, 'chat'])] : ['chat'], biometric: true });
    else setPolicy({ apps: policy.apps.filter((a) => a !== 'chat') });
  };

  if (!s) return <Screen title="Privacidade e segurança"><EmptyState title="Não entrou" hint="Entre nas Conversas primeiro." /></Screen>;
  return (
    <Screen title="Privacidade e segurança">
      <Card>
        <Dot size={24}>Cifra ponta a ponta</Dot>
        <T size={15} style={{ marginTop: 8, lineHeight: 22 }}>{STATUS_TEXT[e2e.status]}</T>
        {e2e.status === 'ready' && identity && (
          <T size={13} muted style={{ marginTop: 8 }}>
            {identity.protectedAtRest
              ? 'A sua chave privada está guardada no cofre do Android (Keystore) e nunca sai deste telefone.'
              : 'Este telefone não tem cofre do Android disponível: a chave privada fica no armazenamento da app, sem a protecção do Keystore. Actualize o NOTHING.'}
          </T>
        )}
        {e2e.status === 'ready' && proto && (
          <T size={13} muted style={{ marginTop: 8 }}>
            {proto.prekeys
              ? `Sigilo futuro activo: cada mensagem usa uma chave nova, apagada depois de usada (catraca dupla). ${proto.sessions} conversas a dois e ${proto.groups} grupos com chaves próprias.`
              : 'O sigilo futuro (uma chave nova por mensagem) liga-se quando o servidor for actualizado. Até lá, cada mensagem tem uma chave própria embrulhada para cada pessoa.'}
          </T>
        )}
        {(e2e.status === 'error' || e2e.status === 'off-server') && (
          <View style={{ marginTop: 10, flexDirection: 'row' }}><Button kind="ghost" label={busy ? 'A verificar' : 'Tentar de novo'} onPress={retry} disabled={busy} /></View>
        )}
      </Card>

      {identity && (
        <>
          <SectionTitle>A sua chave</SectionTitle>
          <Card>
            <T size={13} muted>Estes 30 algarismos resumem a chave pública deste telefone. Fazem parte do número de segurança que os seus contactos vêem.</T>
            <Digits lines={mine} />
          </Card>
        </>
      )}

      <SectionTitle>Bloqueio da app</SectionTitle>
      <Card>
        {!lockAvailable ? (
          <T size={14} muted>Esta versão do NOTHING não tem bloqueio por PIN ou impressão digital. Actualize a app.</T>
        ) : !ready ? <Loading /> : (
          <>
            <Toggle title="Pedir PIN ou impressão digital" subtitle="Ao abrir as Conversas e ao voltar a elas" value={locked} onChange={setLock} disabled={!canUnlock && !locked} />
            {!canUnlock && <T size={13} muted style={{ marginTop: 6 }}>Para ligar, defina primeiro um PIN nas definições do NOTHING, em Privacidade, ou um bloqueio de ecrã no Android.</T>}
            {locked && <T size={13} muted style={{ marginTop: 6 }}>Com o bloqueio ligado, as Conversas não aparecem nas apps recentes e não é possível fazer capturas de ecrã.</T>}
          </>
        )}
      </Card>

      <SectionTitle>Notificações</SectionTitle>
      <Card>
        <T size={14} style={{ lineHeight: 21 }}>As Conversas nunca põem o texto das mensagens nas notificações, nem com o telefone bloqueado. Como as mensagens são cifradas, o servidor não as consegue ler: um aviso só pode dizer que há mensagem nova.</T>
      </Card>

      <SectionTitle>Mais</SectionTitle>
      <Card>
        <Row title="Número de telefone" subtitle="Opcional e não verificado" onPress={() => go('chat', 'phone')} />
        <Row title="Perto de mim" subtitle="Sem internet, com telefones próximos" onPress={() => go('chat', 'nearby')} />
      </Card>

      <SectionTitle>O que o servidor vê</SectionTitle>
      <Card>
        <T size={14} style={{ lineHeight: 21 }}>Vê quem fala com quem e quando, o tamanho aproximado das mensagens, os nomes e os códigos dos perfis. Não vê o texto das mensagens cifradas nem as chaves privadas.</T>
        <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>Se mudar de telefone ou reinstalar a app, é criada uma chave nova: as mensagens cifradas antigas não podem ser lidas no telefone novo e os seus contactos vêem um aviso de chave nova. Uma conta usa a cifra num telefone de cada vez.</T>
      </Card>
      <Attribution>Cifra com TweetNaCl: X25519, XSalsa20 e Poly1305, chave nova em cada mensagem.</Attribution>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Número de segurança de um contacto
// ---------------------------------------------------------------------------

export function SafetyScreen({ params }: ScreenProps) {
  const { theme } = useTheme();
  const s = useSessionValue();
  const e2e = useE2E();
  const userId = typeof params.userId === 'string' ? params.userId : '';
  const name = typeof params.name === 'string' ? params.name : 'Contacto';
  const myId = s?.user.id ?? '';
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [pins, setPins] = useState<Pins>({});
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!userId || !myId) return;
    setError('');
    setPins(await loadPins(myId));
    try { setKey((await fetchKeys([userId]))[userId] ?? null); }
    catch (e) {
      if (isOffline(e)) setKey((await cachedKeys([userId]))[userId] ?? null);
      else { setError(msgOf(e, 'Não foi possível ler a chave desta pessoa.')); setKey(null); }
    }
  }, [userId, myId]);
  useEffect(() => { load(); if (myId) prepareE2E(myId).catch(() => {}); }, [load, myId]);

  const identity = e2e.identity;
  const number = useMemo(() => (identity && key ? safetyNumber({ userId: myId, publicKey: identity.publicKey }, { userId, publicKey: key }) : ''), [identity, key, myId, userId]);
  const pin = pins[userId];
  const status = key ? checkKey(pin, key) : null;

  const update = async (fn: (cur: Pins) => Pins) => {
    const next = fn(pins);
    setPins(next);
    await savePins(myId, next);
  };

  if (!userId) return <Screen title="Número de segurança"><EmptyState title="Contacto indisponível" /></Screen>;
  if (key === undefined) return <Screen title="Número de segurança"><Loading /></Screen>;
  if (!identity) return <Screen title="Número de segurança"><EmptyState title="A cifra não está activa" hint="Veja Privacidade e segurança na sua conta." /></Screen>;
  if (!key) return <Screen title="Número de segurança"><EmptyState title={`${name} ainda não tem chave`} hint={error || 'Esta pessoa ainda não usa a versão das Conversas com cifra ponta a ponta.'} /></Screen>;

  const statusText = status === 'verified' ? 'Verificada por si.' : status === 'same' ? 'Ainda não verificada.' : status === 'new' ? 'Chave vista pela primeira vez.' : 'A chave mudou desde a última vez.';
  const match = typed.replace(/\D/g, '').length === 60 ? sameSafetyNumber(typed, number) : null;
  return (
    <Screen title="Número de segurança">
      <Card>
        <Dot size={22}>{name}</Dot>
        <T size={14} style={{ marginTop: 4, color: status === 'changed' || status === 'old' ? theme.accent : theme.ink }}>{statusText}</T>
        <Digits lines={formatSafetyNumber(number)} />
        <T size={13} muted style={{ lineHeight: 20 }}>Encontrem-se pessoalmente ou falem por chamada. Cada um abre este ecrã no seu telefone e compara os 60 algarismos. Se forem iguais, ninguém está a interceptar as vossas mensagens.</T>
      </Card>
      <Field label="Comparar (opcional)" placeholder="Escreva os algarismos do outro telefone" value={typed} onChangeText={(v) => setTyped(v.replace(/[^\d\s]/g, ''))} keyboardType="number-pad" maxLength={80}
        error={match === false ? 'Os números não são iguais. Não marque como verificada.' : null}
        helper={match ? 'Os números são iguais.' : undefined} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(status === 'changed' || status === 'old' || status === 'new') && <Button kind="ghost" label="Aceitar esta chave" onPress={() => update((cur) => ({ ...cur, [userId]: acceptKey(cur[userId], key) }))} />}
        {status !== 'verified'
          ? <Button label="Marcar como verificada" disabled={match === false} onPress={() => update((cur) => ({ ...cur, [userId]: setVerified(cur[userId], key, true) }))} />
          : <Button kind="ghost" label="Retirar verificação" onPress={() => update((cur) => ({ ...cur, [userId]: setVerified(cur[userId], key, false) }))} />}
      </View>
      <Attribution>Se a chave desta pessoa mudar, as Conversas avisam antes de enviar e retiram a verificação.</Attribution>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Número de telefone
// ---------------------------------------------------------------------------

export function PhoneScreen() {
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const [available, setAvailable] = useState<boolean | null>(null);
  const [saved, setSaved] = useState('');
  const [state, setState] = useState<PhoneState | null>(null);
  const [input, setInput] = useState('');
  const [discoverable, setDiscoverable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const load = useCallback(async () => {
    if (!myId) return;
    setError('');
    const local = await localPhone(myId);
    setSaved(local);
    setInput(local ? formatPhone(local) : '');
    try {
      const caps = await serverCaps();
      setAvailable(caps.e2e);
      if (!caps.e2e) return;
      const st = await myPhone();
      setState(st);
      setDiscoverable(!!st?.discoverable);
    } catch (e) {
      if (isMissing(e)) setAvailable(false);
      else { setAvailable(true); setError(msgOf(e, 'Não foi possível ler o estado do número.')); }
    }
  }, [myId]);
  useEffect(() => { load(); }, [load]);

  const e164 = normalisePhone(input);
  const save = async (disc = discoverable) => {
    if (!e164) return setError('Esse número não parece válido. Escreva com o indicativo, por exemplo +244 923 000 000.');
    setBusy(true); setError(''); setInfo('');
    try {
      const st = await setPhone(myId, e164, phoneHash(e164), disc);
      setState(st);
      setSaved(e164);
      setDiscoverable(disc);
      setInfo(disc ? 'Guardado. Quem souber o seu número pode encontrá-lo.' : 'Guardado. Ninguém o encontra pelo número enquanto não o permitir.');
    } catch (e) { setError(msgOf(e, 'Não foi possível guardar o número. Tente de novo.')); }
    finally { setBusy(false); }
  };
  const remove = () => {
    Alert.alert('Apagar o número?', 'Deixa de o poderem encontrar pelo número. O número é apagado deste telefone e o resumo é apagado do servidor.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: async () => {
        setBusy(true); setError('');
        try { await clearPhone(myId); setSaved(''); setInput(''); setState(null); setDiscoverable(false); setInfo('Número apagado.'); }
        catch (e) { setError(msgOf(e, 'Não foi possível apagar. Tente de novo.')); }
        finally { setBusy(false); }
      } },
    ]);
  };

  if (!s) return <Screen title="Número de telefone"><EmptyState title="Não entrou" hint="Entre nas Conversas primeiro." /></Screen>;
  if (available === null) return <Screen title="Número de telefone"><Loading /></Screen>;
  if (!available) return <Screen title="Número de telefone"><EmptyState title="Ainda não disponível" hint="O número de telefone fica disponível quando o servidor das Conversas for actualizado." /></Screen>;
  return (
    <Screen title="Número de telefone">
      <Card>
        <T size={14} style={{ lineHeight: 21 }}>Opcional. Serve para que as pessoas que já têm o seu número o encontrem nas Conversas.</T>
        <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>O número fica escrito só neste telefone. Ao servidor vai apenas um resumo (SHA-256) que não mostra o número; o servidor junta-lhe um segredo próprio antes de o guardar e limita o número de procuras.</T>
      </Card>
      <Field label="O seu número" placeholder="923 000 000" value={input} onChangeText={(v) => { setInput(v); setInfo(''); }} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24}
        helper={e164 ? `Vai ser guardado como ${formatPhone(e164)}` : 'Sem indicativo, assume Angola (+244).'} error={input && !e164 ? 'Número incompleto ou inválido.' : null} />
      <Card>
        <Toggle title="Deixar que me encontrem pelo número" subtitle="Desligado por omissão" value={discoverable} onChange={(v) => (saved ? save(v) : setDiscoverable(v))} disabled={busy} />
        <Row title="Estado" subtitle={saved ? 'Não verificado' : 'Sem número'} />
      </Card>
      <T size={13} muted style={{ lineHeight: 20 }}>Não verificado quer dizer que as Conversas ainda não confirmaram que o número é seu. Essa confirmação precisa de um SMS com código, um serviço pago que ainda não está ligado. Quem o procurar vê este aviso e deve confirmar o nome e o código consigo.</T>
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      {!!info && <T size={14} muted accessibilityLiveRegion="polite">{info}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={busy ? 'A guardar' : 'Guardar'} onPress={() => save()} disabled={busy || !e164} />
        {(!!saved || !!state) && <Button kind="ghost" label="Apagar número" onPress={remove} disabled={busy} />}
      </View>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Denunciar
// ---------------------------------------------------------------------------

let pendingEvidence: Evidence[] = [];
/** As últimas mensagens decifradas da pessoa denunciada ficam só em memória até à denúncia. */
export function setReportEvidence(list: Evidence[]) { pendingEvidence = list.slice(-5); }

export function ReportScreen({ params }: ScreenProps) {
  const { back } = useNav();
  const userId = typeof params.userId === 'string' ? params.userId : '';
  const name = typeof params.name === 'string' ? params.name : 'esta pessoa';
  const conversationId = typeof params.conversationId === 'string' ? params.conversationId : null;
  const [evidence] = useState<Evidence[]>(() => pendingEvidence);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [attach, setAttach] = useState(false);
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { pendingEvidence = []; }, []);

  const submit = async () => {
    if (!reason) return setError('Escolha um motivo.');
    setBusy(true); setError('');
    try {
      await reportUser(userId, conversationId, reason, note, attach ? evidence : null);
      if (alsoBlock) {
        await blockUser(userId, name);
        if (conversationId) await hideConversation(conversationId);
      }
      Alert.alert('Denúncia enviada', alsoBlock ? `Obrigado. Bloqueámos esta pessoa e a conversa saiu da sua lista.` : 'Obrigado. Quem gere o serviço vai analisar.');
      back();
    } catch (e) {
      if (e instanceof ChatError && e.code === 'rate_limited') setError('Enviou muitas denúncias hoje. Tente amanhã.');
      else if (isMissing(e)) setError('As denúncias ainda não estão disponíveis no servidor. Pode bloquear a pessoa na conversa.');
      else setError(msgOf(e, 'Não foi possível enviar a denúncia. Tente de novo.'));
    } finally { setBusy(false); }
  };

  if (!userId) return <Screen title="Denunciar"><EmptyState title="Pessoa indisponível" /></Screen>;
  return (
    <Screen title={`Denunciar ${name}`}>
      <SectionTitle>Motivo</SectionTitle>
      <Chips>
        {REPORT_REASONS.map((r) => <Chip key={r.value} label={r.label} active={reason === r.value} onPress={() => setReason(r.value)} />)}
      </Chips>
      <Field label="Nota (opcional)" placeholder="O que aconteceu" value={note} onChangeText={setNote} multiline maxLength={500} counter />
      <Card>
        {evidence.length > 0 && (
          <Toggle title={`Juntar as últimas ${evidence.length} mensagens desta pessoa`} subtitle="Quem analisa a denúncia passa a poder ler estas mensagens. As outras continuam cifradas." value={attach} onChange={setAttach} />
        )}
        <Toggle title={`Bloquear ${name}`} subtitle="Deixa de receber mensagens desta pessoa" value={alsoBlock} onChange={setAlsoBlock} />
      </Card>
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? 'A enviar' : 'Enviar denúncia'} onPress={submit} disabled={busy} />
        <Button kind="ghost" label="Cancelar" onPress={back} />
      </View>
      <Attribution>A pessoa denunciada não é avisada. Com a cifra ponta a ponta, o servidor só fica com as mensagens que decidir juntar.</Attribution>
    </Screen>
  );
}

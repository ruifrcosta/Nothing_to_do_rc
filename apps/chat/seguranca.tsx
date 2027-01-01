// Conversas: privacidade e segurança, número de segurança, telefone e denúncias.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { hasUnlockMethod, securityAvailable, securityInfo, setPolicy, usePolicy } from '@nothing/core/security';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, T, alerta, SwitchRow } from '@nothing/ui/componentes';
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
import { tChat } from './i18n';

function Digits({ lines }: { lines: string[] }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 8, alignItems: 'center', paddingVertical: 8 }} accessible accessibilityLabel={tChat('seguranca.algarismos', { lines: lines.join(' ') })}>
      {lines.map((l, i) => (
        <T key={i} size={20} weight="600" selectable style={{ letterSpacing: 2, color: theme.ink, fontVariant: ['tabular-nums'] }}>{l}</T>
      ))}
    </View>
  );
}

function Toggle({ title, subtitle, value, onChange, disabled }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <SwitchRow title={title} subtitle={subtitle} value={value} onValueChange={onChange} disabled={disabled} />;
}

// ---------------------------------------------------------------------------
// Privacidade e segurança
// ---------------------------------------------------------------------------

const STATUS_TEXT = {
  unknown: 'A verificar.',
  ready: 'Activa. As mensagens novas só podem ser lidas pelas pessoas da conversa. O servidor guarda apenas texto cifrado.',
  'off-server': 'Ainda não está activa: o servidor das Conversas precisa de ser actualizado. Até lá, as mensagens seguem como antes, sem cifra ponta a ponta, e aparecem marcadas como não cifradas.',
  'no-random': 'Esta versão da app não tem gerador aleatório seguro, que é preciso para criar as chaves. Actualize a app para activar a cifra.',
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

  if (!s) return <Screen title={tChat('seguranca.privacidade_seguranca')}><EmptyState title={tChat('seguranca.nao_entrou')} hint={tChat('seguranca.entre_nas_conversas_primeiro')} /></Screen>;
  return (
    <Screen title={tChat('seguranca.privacidade_seguranca')}>
      <Card>
        <Dot size={24}>{tChat('seguranca.cifra_ponta_ponta')}</Dot>
        <T size={15} style={{ marginTop: 8, lineHeight: 22 }}>{STATUS_TEXT[e2e.status]}</T>
        {e2e.status === 'ready' && identity && (
          <T size={13} muted style={{ marginTop: 8 }}>
            {identity.protectedAtRest
              ? tChat('seguranca.sua_chave_privada_esta')
              : tChat('seguranca.este_telefone_nao_tem')}
          </T>
        )}
        {e2e.status === 'ready' && proto && (
          <T size={13} muted style={{ marginTop: 8 }}>
            {proto.prekeys
              ? tChat('seguranca.sigilo_futuro_activo_cada', { sessions: proto.sessions, groups: proto.groups })
              : tChat('seguranca.sigilo_futuro_chave_nova')}
          </T>
        )}
        {(e2e.status === 'error' || e2e.status === 'off-server') && (
          <View style={{ marginTop: 12, flexDirection: 'row' }}><Button kind="ghost" label={busy ? tChat('seguranca.verificar') : tChat('seguranca.tentar_novo')} onPress={retry} disabled={busy} /></View>
        )}
      </Card>

      {identity && (
        <>
          <SectionTitle>{tChat('seguranca.sua_chave')}</SectionTitle>
          <Card>
            <T size={13} muted>{tChat('seguranca.estes_30_algarismos_resumem')}</T>
            <Digits lines={mine} />
          </Card>
        </>
      )}

      <SectionTitle>{tChat('seguranca.bloqueio_app')}</SectionTitle>
      <Card>
        {!lockAvailable ? (
          <T size={14} muted>{tChat('seguranca.esta_versao_app_nao')}</T>
        ) : !ready ? <Loading /> : (
          <>
            <Toggle title={tChat('seguranca.pedir_pin_ou_impressao')} subtitle={tChat('seguranca.ao_abrir_conversas_ao')} value={locked} onChange={setLock} disabled={!canUnlock && !locked} />
            {!canUnlock && <T size={13} muted style={{ marginTop: 8 }}>{tChat('seguranca.ligar_defina_primeiro_pin')}</T>}
            {locked && <T size={13} muted style={{ marginTop: 8 }}>{tChat('seguranca.bloqueio_ligado_conversas_nao')}</T>}
          </>
        )}
      </Card>

      <SectionTitle>{tChat('seguranca.notificacoes')}</SectionTitle>
      <Card>
        <T size={14} style={{ lineHeight: 21 }}>{tChat('seguranca.conversas_nunca_poem_texto')}</T>
      </Card>

      <SectionTitle>{tChat('seguranca.mais')}</SectionTitle>
      <Card>
        <Row title={tChat('seguranca.numero_telefone')} subtitle={tChat('seguranca.opcional_nao_verificado')} onPress={() => go('chat', 'phone')} />
        <Row title={tChat('seguranca.perto_mim')} subtitle={tChat('seguranca.sem_internet_telefones_proximos')} onPress={() => go('chat', 'nearby')} />
      </Card>

      <SectionTitle>{tChat('seguranca.servidor_ve')}</SectionTitle>
      <Card>
        <T size={14} style={{ lineHeight: 21 }}>{tChat('seguranca.ve_quem_fala_quem')}</T>
        <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>{tChat('seguranca.mudar_telefone_ou_reinstalar')}</T>
      </Card>
      <Attribution>{tChat('seguranca.cifra_tweetnacl_x25519_xsalsa20')}</Attribution>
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

  if (!userId) return <Screen title={tChat('seguranca.numero_seguranca')}><EmptyState title={tChat('seguranca.contacto_indisponivel')} /></Screen>;
  if (key === undefined) return <Screen title={tChat('seguranca.numero_seguranca')}><Loading /></Screen>;
  if (!identity) return <Screen title={tChat('seguranca.numero_seguranca')}><EmptyState title={tChat('seguranca.cifra_nao_esta_activa')} hint={tChat('seguranca.veja_privacidade_seguranca_sua')} /></Screen>;
  if (!key) return <Screen title={tChat('seguranca.numero_seguranca')}><EmptyState title={tChat('seguranca.ainda_nao_tem_chave', { name })} hint={error || tChat('seguranca.esta_pessoa_ainda_nao')} /></Screen>;

  const statusText = status === 'verified' ? 'Verificada por si.' : status === 'same' ? 'Ainda não verificada.' : status === 'new' ? 'Chave vista pela primeira vez.' : 'A chave mudou desde a última vez.';
  const match = typed.replace(/\D/g, '').length === 60 ? sameSafetyNumber(typed, number) : null;
  return (
    <Screen title={tChat('seguranca.numero_seguranca')}>
      <Card>
        <Dot size={22}>{name}</Dot>
        <T size={14} style={{ marginTop: 4, color: status === 'changed' || status === 'old' ? theme.accent : theme.ink }}>{statusText}</T>
        <Digits lines={formatSafetyNumber(number)} />
        <T size={13} muted style={{ lineHeight: 20 }}>{tChat('seguranca.encontrem_pessoalmente_ou_falem')}</T>
      </Card>
      <Field label={tChat('seguranca.comparar_opcional')} placeholder={tChat('seguranca.escreva_algarismos_outro_telefone')} value={typed} onChangeText={(v) => setTyped(v.replace(/[^\d\s]/g, ''))} keyboardType="number-pad" maxLength={80}
        error={match === false ? 'Os números não são iguais. Não marque como verificada.' : null}
        helper={match ? tChat('seguranca.numeros_sao_iguais') : undefined} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(status === 'changed' || status === 'old' || status === 'new') && <Button kind="ghost" label={tChat('seguranca.aceitar_esta_chave')} onPress={() => update((cur) => ({ ...cur, [userId]: acceptKey(cur[userId], key) }))} />}
        {status !== 'verified'
          ? <Button label={tChat('seguranca.marcar_como_verificada')} disabled={match === false} onPress={() => update((cur) => ({ ...cur, [userId]: setVerified(cur[userId], key, true) }))} />
          : <Button kind="ghost" label={tChat('seguranca.retirar_verificacao')} onPress={() => update((cur) => ({ ...cur, [userId]: setVerified(cur[userId], key, false) }))} />}
      </View>
      <Attribution>{tChat('seguranca.chave_desta_pessoa_mudar')}</Attribution>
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
    if (!e164) return setError(tChat('seguranca.esse_numero_nao_parece'));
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
    alerta(tChat('seguranca.apagar_numero'), tChat('seguranca.deixa_poderem_encontrar_pelo'), [
      { text: tChat('seguranca.cancelar'), style: 'cancel' },
      { text: tChat('seguranca.apagar'), style: 'destructive', onPress: async () => {
        setBusy(true); setError('');
        try { await clearPhone(myId); setSaved(''); setInput(''); setState(null); setDiscoverable(false); setInfo('Número apagado.'); }
        catch (e) { setError(msgOf(e, 'Não foi possível apagar. Tente de novo.')); }
        finally { setBusy(false); }
      } },
    ]);
  };

  if (!s) return <Screen title={tChat('seguranca.numero_telefone')}><EmptyState title={tChat('seguranca.nao_entrou')} hint={tChat('seguranca.entre_nas_conversas_primeiro')} /></Screen>;
  if (available === null) return <Screen title={tChat('seguranca.numero_telefone')}><Loading /></Screen>;
  if (!available) return <Screen title={tChat('seguranca.numero_telefone')}><EmptyState title={tChat('seguranca.ainda_nao_disponivel')} hint={tChat('seguranca.numero_telefone_fica_disponivel')} /></Screen>;
  return (
    <Screen title={tChat('seguranca.numero_telefone')}>
      <Card>
        <T size={14} style={{ lineHeight: 21 }}>{tChat('seguranca.opcional_serve_pessoas_ja')}</T>
        <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>{tChat('seguranca.numero_fica_escrito_so')}</T>
      </Card>
      <Field label={tChat('seguranca.seu_numero')} placeholder="923 000 000" value={input} onChangeText={(v) => { setInput(v); setInfo(''); }} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24}
        helper={e164 ? tChat('seguranca.vai_ser_guardado_como', { v: formatPhone(e164) }) : tChat('seguranca.sem_indicativo_assume_angola')} error={input && !e164 ? 'Número incompleto ou inválido.' : null} />
      <Card>
        <Toggle title={tChat('seguranca.deixar_me_encontrem_pelo')} subtitle={tChat('seguranca.desligado_omissao')} value={discoverable} onChange={(v) => (saved ? save(v) : setDiscoverable(v))} disabled={busy} />
        <Row title={tChat('seguranca.estado')} subtitle={saved ? tChat('seguranca.nao_verificado') : tChat('seguranca.sem_numero')} />
      </Card>
      <T size={13} muted style={{ lineHeight: 20 }}>{tChat('seguranca.nao_verificado_quer_dizer')}</T>
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      {!!info && <T size={14} muted accessibilityLiveRegion="polite">{info}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={busy ? tChat('seguranca.guardar') : tChat('seguranca.guardar_2')} onPress={() => save()} disabled={busy || !e164} />
        {(!!saved || !!state) && <Button kind="ghost" label={tChat('seguranca.apagar_numero_2')} onPress={remove} disabled={busy} />}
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
    if (!reason) return setError(tChat('seguranca.escolha_motivo'));
    setBusy(true); setError('');
    try {
      await reportUser(userId, conversationId, reason, note, attach ? evidence : null);
      if (alsoBlock) {
        await blockUser(userId, name);
        if (conversationId) await hideConversation(conversationId);
      }
      alerta(tChat('seguranca.denuncia_enviada'), alsoBlock ? tChat('seguranca.obrigado_bloqueamos_esta_pessoa') : tChat('seguranca.obrigado_quem_gere_servico'));
      back();
    } catch (e) {
      if (e instanceof ChatError && e.code === 'rate_limited') setError(tChat('seguranca.enviou_muitas_denuncias_hoje'));
      else if (isMissing(e)) setError(tChat('seguranca.denuncias_ainda_nao_estao'));
      else setError(msgOf(e, 'Não foi possível enviar a denúncia. Tente de novo.'));
    } finally { setBusy(false); }
  };

  if (!userId) return <Screen title={tChat('seguranca.denunciar')}><EmptyState title={tChat('seguranca.pessoa_indisponivel')} /></Screen>;
  return (
    <Screen title={tChat('seguranca.denunciar_2', { name })}>
      <SectionTitle>{tChat('seguranca.motivo')}</SectionTitle>
      <Chips>
        {REPORT_REASONS.map((r) => <Chip key={r.value} label={r.label} active={reason === r.value} onPress={() => setReason(r.value)} />)}
      </Chips>
      <Field label={tChat('seguranca.nota_opcional')} placeholder={tChat('seguranca.aconteceu')} value={note} onChangeText={setNote} multiline maxLength={500} counter />
      <Card>
        {evidence.length > 0 && (
          <Toggle title={tChat('seguranca.juntar_ultimas_mensagens_desta', { evidenceLength: evidence.length })} subtitle={tChat('seguranca.quem_analisa_denuncia_passa')} value={attach} onChange={setAttach} />
        )}
        <Toggle title={tChat('seguranca.bloquear', { name })} subtitle={tChat('seguranca.deixa_receber_mensagens_desta')} value={alsoBlock} onChange={setAlsoBlock} />
      </Card>
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="accent" label={busy ? tChat('seguranca.enviar') : tChat('seguranca.enviar_denuncia')} onPress={submit} disabled={busy} />
        <Button kind="ghost" label={tChat('seguranca.cancelar')} onPress={back} />
      </View>
      <Attribution>{tChat('seguranca.pessoa_denunciada_nao_avisada')}</Attribution>
    </Screen>
  );
}

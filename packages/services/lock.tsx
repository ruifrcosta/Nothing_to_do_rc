import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SecurityInfo } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { getModule, getModules } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, Dot, Row, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { isReduced } from '@nothing/ui/motion';
import {
  PIN_MAX, PIN_MIN, SUGGESTED_APPS, TIMEOUTS, authenticate, hasUnlockMethod, lockNow, markUnlocked, onAppState, onLeaveProtected,
  pinCheck, pinRemove, pinSet, protectedScope, securityAvailable, securityInfo, setPolicy, setRecentsHidden, setSecure, usePolicy,
  takeManualLock, useSession, vaultAvailable, waitText,
} from '@nothing/core/security';

/** Estado nativo da segurança, relido quando o NOTHING volta a ficar activo (a pessoa pode ter mudado o bloqueio do Android). */
function useSecurityInfo(): [SecurityInfo | null, () => void] {
  const [info, setInfo] = useState<SecurityInfo | null>(() => securityInfo());
  const refresh = useCallback(() => setInfo(securityInfo()), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  return [info, refresh];
}

const scopeTitle = (scope: string) => (scope === 'settings' ? 'Definições' : getModule(scope)?.title ?? 'App');
/** "as Definições" ou "a app Carteira", para frases sem género gramatical errado. */
const scopePhrase = (scope: string) => (scope === 'settings' ? 'as Definições' : `a app ${getModule(scope)?.title ?? 'protegida'}`);

// ---------------------------------------------------------------- teclado de PIN

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'extra', '0', 'del'] as const;

function PinKey({ label, onPress, disabled, accessibilityLabel, children }: { label?: string; onPress?: () => void; disabled?: boolean; accessibilityLabel: string; children?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={disabled || !onPress ? undefined : () => { tap('light'); onPress(); }}
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({
        width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center',
        borderWidth: label ? StyleSheet.hairlineWidth : 0, borderColor: theme.line,
        backgroundColor: pressed && onPress ? theme.card : 'transparent',
        opacity: disabled ? 0.35 : 1,
        transform: [{ scale: pressed && onPress && !isReduced() ? 0.97 : 1 }],
      })}
    >
      {label ? <Dot size={28}>{label}</Dot> : children}
    </Pressable>
  );
}

/** Pontos do PIN: cheios para os algarismos escritos; a vermelho de destaque depois de um erro. */
function PinDots({ count, filled, error }: { count: number; filled: number; error: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center', minHeight: 16 }} accessibilityLabel={`${filled} de ${count} algarismos`}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: error ? theme.accent : i < filled ? theme.ink : theme.line, backgroundColor: i < filled ? (error ? theme.accent : theme.ink) : 'transparent' }} />
      ))}
    </View>
  );
}

/**
 * Teclado numérico desenhado no NOTHING. Com `length`, envia sozinho ao chegar a esse número de algarismos;
 * sem ele, mostra a tecla Confirmar a partir de 4 algarismos.
 */
export function PinPad({ length, onSubmit, disabled, error, extra, resetKey }: {
  length?: number; onSubmit: (pin: string) => void; disabled?: boolean; error?: boolean;
  extra?: { label: string; onPress: () => void; glyph: React.ReactNode }; resetKey?: unknown;
}) {
  const { theme } = useTheme();
  const [pin, setPin] = useState('');
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => { setPin(''); }, [resetKey]);
  useEffect(() => {
    if (!error || isReduced()) return;
    shake.setValue(0);
    Animated.sequence([10, -10, 6, -6, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 50, useNativeDriver: true }))).start();
  }, [error, resetKey, shake]);
  const max = length && length >= PIN_MIN ? length : PIN_MAX;
  const press = (d: string) => {
    if (disabled || pin.length >= max) return;
    const next = pin + d;
    setPin(next);
    if (length && next.length === length) onSubmit(next);
  };
  const okKey = !length && pin.length >= PIN_MIN;
  return (
    <View style={{ gap: 28, alignItems: 'center' }}>
      <Animated.View style={{ transform: [{ translateX: shake }] }}>
        <PinDots count={length && length >= PIN_MIN ? length : Math.max(PIN_MIN, pin.length)} filled={pin.length} error={!!error && pin.length === 0} />
      </Animated.View>
      <View style={{ width: 72 * 3 + 24 * 2, flexDirection: 'row', flexWrap: 'wrap', gap: 24, rowGap: 16 }}>
        {KEYS.map((k) => {
          if (k === 'del') {
            return (
              <PinKey key={k} accessibilityLabel="Apagar o último algarismo" disabled={disabled || !pin.length} onPress={() => setPin((p) => p.slice(0, -1))}>
                <T size={15} muted>Apagar</T>
              </PinKey>
            );
          }
          if (k === 'extra') {
            if (okKey) {
              return (
                <PinKey key={k} accessibilityLabel="Confirmar o PIN" disabled={disabled} onPress={() => { const p = pin; onSubmit(p); }}>
                  <T size={13} weight="700" style={{ color: theme.accent }}>Confirmar</T>
                </PinKey>
              );
            }
            return extra
              ? <PinKey key={k} accessibilityLabel={extra.label} onPress={extra.onPress}>{extra.glyph}</PinKey>
              : <View key={k} style={{ width: 72, height: 72 }} />;
          }
          return <PinKey key={k} label={k} accessibilityLabel={k} disabled={disabled} onPress={() => press(k)} />;
        })}
      </View>
    </View>
  );
}

/** Desenho da impressão digital em traço fino: três arcos concêntricos. */
function PrintGlyph() {
  const { theme } = useTheme();
  return (
    <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      {[30, 20, 10].map((s) => (
        <View key={s} style={{ position: 'absolute', width: s, height: s, borderRadius: s / 2, borderWidth: 1.5, borderColor: theme.ink, borderBottomColor: 'transparent' }} />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- ecrã de bloqueio

const bioLabel = (info: SecurityInfo | null) =>
  info && (info.biometric === 'available' || info.biometric === 'unknown') ? 'Usar impressão digital' : 'Usar o bloqueio do telefone';

export function LockScreen({ scope }: { scope: string }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { back, depth } = useNav();
  const [policy] = usePolicy();
  const [info, refresh] = useSecurityInfo();
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(info?.pinWaitMs ?? 0);
  const [attempt, setAttempt] = useState(0);
  const tried = useRef(false);

  const canBio = policy.biometric && !!info && (info.biometric === 'available' || info.biometric === 'unknown' || info.deviceSecure);
  const pinSetNow = !!info?.pinSet;

  // Contagem decrescente da pausa depois de muitos erros.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait((w) => Math.max(0, w - 1000)), 1000);
    return () => clearInterval(t);
  }, [wait > 0]);

  const bio = useCallback(async () => {
    setMsg(null);
    const r = await authenticate(`Desbloquear: ${scopeTitle(scope)}`, 'Confirme a sua identidade.');
    if (r.result === 'ok') { tap('success'); markUnlocked(); return; }
    if (r.result !== 'cancel') setMsg(r.message);
    refresh();
  }, [scope, refresh]);

  // Pede a impressão digital ao abrir, uma vez, quando existe; sem PIN da app é a única forma de entrar.
  useEffect(() => {
    if (tried.current || !info) return;
    tried.current = true;
    if (takeManualLock()) return;
    if (canBio && (info.biometric === 'available' || !pinSetNow) && AppState.currentState === 'active') bio();
  }, [info, canBio, pinSetNow, bio]);

  const submit = async (pin: string) => {
    setBusy(true);
    setError(false);
    const r = await pinCheck(pin);
    setBusy(false);
    setAttempt((a) => a + 1);
    if (r.ok) { tap('success'); markUnlocked(); return; }
    tap('warn');
    setError(true);
    setWait(r.waitMs);
    if (r.waitMs > 0) setMsg(`Demasiadas tentativas. Tente de novo dentro de ${waitText(r.waitMs)}.`);
    else setMsg(r.left <= 2 ? `PIN errado. ${r.left === 1 ? 'Resta 1 tentativa' : `Restam ${r.left} tentativas`} antes de uma pausa.` : 'PIN errado. Tente de novo.');
  };

  const waiting = wait > 0;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 1 ? theme.accent : theme.line }} />)}
        </View>
        <Dot size={36} accessibilityRole="header">Bloqueado</Dot>
        <T muted style={{ textAlign: 'center' }}>{`Para abrir ${scopePhrase(scope)}, ${pinSetNow ? 'escreva o PIN do NOTHING.' : 'confirme com o bloqueio do telefone.'}`}</T>
        <T size={14} style={{ color: error || waiting ? theme.accent : theme.muted, textAlign: 'center', minHeight: 20 }}>
          {waiting ? `Demasiadas tentativas. Tente de novo dentro de ${waitText(wait)}.` : busy ? 'A verificar' : msg ?? ''}
        </T>
      </View>
      {pinSetNow ? (
        <PinPad
          length={info?.pinLength || undefined}
          onSubmit={submit}
          disabled={busy || waiting}
          error={error}
          resetKey={attempt}
          extra={canBio ? { label: bioLabel(info), onPress: bio, glyph: <PrintGlyph /> } : undefined}
        />
      ) : <View />}
      <View style={{ alignSelf: 'stretch', gap: 10, maxWidth: 420, width: '100%' }}>
        {canBio && <Button kind={pinSetNow ? 'ghost' : 'accent'} label={bioLabel(info)} onPress={bio} />}
        {depth > 1 && <Button kind="ghost" label="Voltar" onPress={back} />}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- guarda das rotas e camada global

/**
 * Envolve o ecrã actual (App.tsx). Numa app protegida e com a sessão bloqueada, mostra o ecrã de bloqueio.
 * Enquanto a política carrega, numa rota que pode estar protegida, não mostra o conteúdo.
 */
export function LockGate({ children }: { children: React.ReactNode }) {
  const { route } = useNav();
  const { theme } = useTheme();
  const [policy, ready] = usePolicy();
  const session = useSession();
  const available = useMemo(() => securityAvailable(), []);
  if (!available) return <>{children}</>;
  const maybe = route.moduleId !== null || route.screen === 'settings';
  if (!ready) return maybe ? <View style={{ flex: 1, backgroundColor: theme.bg }} /> : <>{children}</>;
  const scope = protectedScope(route, policy);
  if (!scope || session.unlocked) return <>{children}</>;
  if (!hasUnlockMethod(securityInfo(), policy)) return <>{children}</>;
  return <LockScreen scope={scope} />;
}

/**
 * Camada global (App.tsx): segue o segundo plano para voltar a bloquear, liga a FLAG_SECURE nas apps
 * protegidas e tapa o ecrã quando o NOTHING sai da frente, se a opção estiver ligada.
 */
export function LockLayer() {
  const { route } = useNav();
  const { theme } = useTheme();
  const [policy, ready] = usePolicy();
  const session = useSession();
  const available = useMemo(() => securityAvailable(), []);
  const scope = available && ready ? protectedScope(route, policy) : null;
  const prevScope = useRef<string | null>(null);

  useEffect(() => {
    if (!available) return;
    const sub = AppState.addEventListener('change', (s) => onAppState(s));
    return () => sub.remove();
  }, [available]);

  useEffect(() => {
    if (prevScope.current && !scope) onLeaveProtected(policy);
    prevScope.current = scope;
  }, [scope, policy]);

  useEffect(() => {
    if (!available) return;
    setSecure(!!scope && policy.secure);
    setRecentsHidden(!!scope && policy.hidePreview);
  }, [available, scope, policy.secure, policy.hidePreview]);

  if (!scope || !policy.hidePreview || !session.background || session.authBusy) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 1 ? theme.accent : theme.line }} />)}
      </View>
      <Dot size={28}>NOTHING</Dot>
    </View>
  );
}

// ---------------------------------------------------------------- definições de segurança

type PinFlow = { mode: 'set' | 'change' | 'remove'; step: 'old' | 'new' | 'confirm'; old: string | null; first: string | null; forgot: boolean };

const bioText: Record<string, string> = {
  available: 'Registada e pronta a usar',
  'none-enrolled': 'Sem impressão digital registada no Android',
  'no-hardware': 'Este telefone não tem leitor',
  unavailable: 'Indisponível neste momento',
  unknown: 'Leitor presente; o Android confirma ao desbloquear',
};

/** Secção de segurança das Definições de Privacidade. */
export function SecuritySettings() {
  const { theme } = useTheme();
  const [policy] = usePolicy();
  const [info, refresh] = useSecurityInfo();
  const [msg, setMsg] = useState<string | null>(null);
  const [flow, setFlow] = useState<PinFlow | null>(null);
  const [flowMsg, setFlowMsg] = useState<string | null>(null);
  const [flowErr, setFlowErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  if (!securityAvailable() || !info) {
    return (
      <>
        <SectionTitle>Bloqueio das apps</SectionTitle>
        <T size={14} muted>O bloqueio com PIN e impressão digital funciona na app instalada no Android, a partir desta versão. Actualize o NOTHING para o usar.</T>
      </>
    );
  }

  const method = (p = policy, i: SecurityInfo | null = info) => hasUnlockMethod(i, p);

  const toggleEnabled = (on: boolean) => {
    if (on && !method({ ...policy, enabled: true })) { setMsg('Defina primeiro um PIN do NOTHING ou configure o bloqueio do telefone nas definições do Android.'); return; }
    setPolicy({ enabled: on });
    if (on) markUnlocked();
    setMsg(on ? 'Bloqueio ligado. As apps escolhidas pedem o PIN ou a impressão digital.' : 'Bloqueio desligado.');
  };

  const toggleApp = (id: string) => {
    const apps = policy.apps.includes(id) ? policy.apps.filter((x) => x !== id) : [...policy.apps, id];
    setPolicy({ apps });
  };

  const startFlow = (mode: PinFlow['mode']) => {
    setFlowMsg(null); setFlowErr(false); setRound((r) => r + 1);
    setFlow({ mode, step: info.pinSet ? 'old' : 'new', old: null, first: null, forgot: false });
  };

  const closeFlow = () => { setFlow(null); setBusy(false); refresh(); };

  const forgot = async () => {
    const r = await authenticate('Redefinir o PIN do NOTHING', 'Confirme com o bloqueio do telefone.');
    if (r.result !== 'ok') { setFlowErr(r.result !== 'cancel'); setFlowMsg(r.result === 'cancel' ? null : r.message); return; }
    if (!flow) return;
    if (flow.mode === 'remove') {
      setBusy(true);
      const res = await pinRemove(null);
      setBusy(false);
      afterRemove(res);
      return;
    }
    setFlowMsg('Confirmado. Escreva o PIN novo.'); setFlowErr(false); setRound((x) => x + 1);
    setFlow({ ...flow, step: 'new', old: null, forgot: true });
  };

  const afterRemove = (res: string) => {
    if (res !== 'ok') { setFlowErr(true); setFlowMsg(res === 'wait' ? 'Demasiadas tentativas. Espere e tente de novo.' : 'PIN errado. Tente de novo.'); setRound((x) => x + 1); return; }
    const next = securityInfo();
    if (policy.enabled && !method(policy, next)) { setPolicy({ enabled: false }); setMsg('PIN apagado. Sem outra forma de desbloquear, o bloqueio ficou desligado.'); }
    else setMsg('PIN apagado.');
    closeFlow();
  };

  const onPin = async (pin: string) => {
    if (!flow) return;
    setFlowErr(false);
    if (flow.step === 'old') {
      if (flow.mode === 'remove') { setBusy(true); const res = await pinRemove(pin); setBusy(false); afterRemove(res); return; }
      setBusy(true);
      const r = await pinCheck(pin);
      setBusy(false);
      if (!r.ok) {
        setFlowErr(true); setRound((x) => x + 1);
        setFlowMsg(r.waitMs > 0 ? `Demasiadas tentativas. Tente de novo dentro de ${waitText(r.waitMs)}.` : 'PIN errado. Tente de novo.');
        return;
      }
      setFlowMsg(null); setRound((x) => x + 1);
      setFlow({ ...flow, step: 'new', old: pin });
      return;
    }
    if (flow.step === 'new') {
      setFlowMsg(null); setRound((x) => x + 1);
      setFlow({ ...flow, step: 'confirm', first: pin });
      return;
    }
    if (pin !== flow.first) {
      setFlowErr(true); setFlowMsg('Os dois PIN não coincidem. Escreva o PIN novo outra vez.'); setRound((x) => x + 1);
      setFlow({ ...flow, step: 'new', first: null });
      return;
    }
    setBusy(true);
    const res = await pinSet(pin, flow.old);
    setBusy(false);
    if (res === 'ok') { tap('success'); setMsg(flow.mode === 'set' ? 'PIN definido.' : 'PIN mudado.'); closeFlow(); return; }
    setFlowErr(true); setRound((x) => x + 1);
    setFlowMsg(res === 'wait' ? 'Demasiadas tentativas. Espere e tente de novo.' : res === 'wrong' ? 'A confirmação expirou. Comece de novo.' : 'O PIN tem de ter entre 4 e 8 algarismos.');
    setFlow({ ...flow, step: info.pinSet && !flow.forgot ? 'old' : 'new', first: null, old: null });
  };

  const flowTitle = !flow ? '' : flow.step === 'old' ? 'PIN actual' : flow.step === 'new' ? 'PIN novo' : 'Confirmar o PIN';
  const flowHint = !flow ? '' : flow.step === 'old' ? 'Escreva o PIN que usa hoje.' : flow.step === 'new' ? 'Escolha 4 a 8 algarismos e toque em Confirmar.' : 'Escreva o mesmo PIN outra vez.';

  const apps = getModules().filter((m) => m.id !== 'catalog');
  const ordered = [...apps.filter((m) => SUGGESTED_APPS.includes(m.id)), ...apps.filter((m) => !SUGGESTED_APPS.includes(m.id))];
  const mark = (on: boolean) => (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: on ? theme.accent : theme.line, alignItems: 'center', justifyContent: 'center' }}>
      {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />}
    </View>
  );
  const active = policy.enabled && method();

  return (
    <>
      <SectionTitle>Bloqueio das apps</SectionTitle>
      <T size={14} muted>Pede o PIN do NOTHING ou a impressão digital ao abrir as apps escolhidas e as Definições. O ecrã de bloqueio do Android continua a ser o do telefone.</T>
      <Chips>
        <Chip label="Ligado" active={policy.enabled} onPress={() => toggleEnabled(true)} />
        <Chip label="Desligado" active={!policy.enabled} onPress={() => toggleEnabled(false)} />
      </Chips>
      {policy.enabled && !method() && <T size={13} style={{ color: theme.accent }}>Sem PIN nem bloqueio do telefone, as apps não ficam bloqueadas. Defina um PIN abaixo.</T>}

      <Card>
        <Row title="Impressão digital" subtitle={bioText[info.biometric] ?? 'Indisponível'} />
        <Row title="Bloqueio do telefone" subtitle={info.deviceSecure ? 'Configurado no Android' : 'Sem PIN, padrão nem palavra-passe no Android'} />
        <Row title="PIN do NOTHING" subtitle={info.pinSet ? `Definido, ${info.pinLength} algarismos` : 'Sem PIN'} />
      </Card>

      <SectionTitle>PIN do NOTHING</SectionTitle>
      <T size={14} muted>O PIN fica guardado só como um resumo cifrado (PBKDF2 com sal aleatório) no armazenamento privado da app. Depois de 5 erros seguidos, o NOTHING espera 30 segundos, e a espera dobra a cada erro seguinte.</T>
      {info.pinSet ? (
        <Card>
          <Row title="Mudar o PIN" onPress={() => startFlow('change')} />
          <Row title="Apagar o PIN" onPress={() => startFlow('remove')} />
        </Card>
      ) : <Button kind="accent" label="Definir PIN" onPress={() => startFlow('set')} />}

      <SectionTitle>Impressão digital</SectionTitle>
      <Chips>
        <Chip label="PIN ou impressão digital" active={policy.biometric} onPress={() => setPolicy({ biometric: true })} />
        <Chip label="Só PIN" active={!policy.biometric} onPress={() => {
          if (!info.pinSet) { setMsg('Defina primeiro um PIN para usar só o PIN.'); return; }
          setPolicy({ biometric: false });
        }} />
      </Chips>
      <T size={13} muted>Com impressão digital, o Android aceita também o PIN, padrão ou palavra-passe do telefone.</T>

      <SectionTitle>Apps bloqueadas</SectionTitle>
      <Card>
        <Row title="Definições do NOTHING" subtitle="Ecrã inicial, temas e segurança" right={mark(policy.settings)} onPress={() => setPolicy({ settings: !policy.settings })} />
        {ordered.map((m) => (
          <Row key={m.id} title={m.id === 'wellbeing' ? `${m.title} (diário)` : m.title} subtitle={SUGGESTED_APPS.includes(m.id) ? 'Sugerida' : undefined} right={mark(policy.apps.includes(m.id))} onPress={() => toggleApp(m.id)} />
        ))}
      </Card>
      <T size={13} muted>A secção Privacidade fica sempre protegida com o bloqueio ligado.</T>

      <SectionTitle>Pedir de novo</SectionTitle>
      <T size={14} muted>Tempo fora do NOTHING até voltar a pedir. Com Imediatamente, pede também sempre que sai de uma app bloqueada.</T>
      <Chips>
        {TIMEOUTS.map((t) => <Chip key={t.value} label={t.label} active={policy.timeout === t.value} onPress={() => setPolicy({ timeout: t.value })} />)}
      </Chips>

      <SectionTitle>Ecrã das apps bloqueadas</SectionTitle>
      <Chips>
        <Chip label="Sem capturas de ecrã" active={policy.secure} onPress={() => setPolicy({ secure: !policy.secure })} />
        <Chip label="Esconder ao sair" active={policy.hidePreview} onPress={() => setPolicy({ hidePreview: !policy.hidePreview })} />
      </Chips>
      <T size={13} muted>Sem capturas de ecrã: o Android não deixa fotografar nem gravar o ecrã, e as apps recentes mostram um cartão vazio. Esconder ao sair: o NOTHING tapa o conteúdo quando vai para segundo plano{info.recentsHide ? ' e retira a imagem das apps recentes' : ''}.</T>

      <Button kind="ghost" label="Bloquear agora" disabled={!active} onPress={() => { lockNow(); setMsg('Bloqueado.'); }} />
      {msg && <T size={13} muted>{msg}</T>}

      <SectionTitle>O que fica protegido</SectionTitle>
      <T size={14} muted>{[
        'O bloqueio impede que outra pessoa com o telefone desbloqueado abra as apps escolhidas dentro do NOTHING.',
        vaultAvailable()
          ? 'As chaves de API que escreve (filmes, música, livros) ficam no cofre do Android: cifradas com AES-256, com a chave guardada no Keystore do telefone.'
          : 'As chaves de API que escreve ficam no armazenamento da app, sem cifra, porque este telefone não tem cofre do Android.',
        'As notas, a carteira, o diário e o resto dos dados ficam no ficheiro da app no telefone. O Android isola esse ficheiro das outras apps, mas ele não está cifrado pelo NOTHING: quem tiver acesso total ao telefone (por exemplo, com root) consegue lê-lo.',
        'O bloqueio não protege as notificações nem os widgets do ecrã inicial.',
      ].join(' ')}</T>

      <Sheet visible={!!flow} onClose={closeFlow}>
        <View style={{ gap: 16, alignItems: 'center', paddingVertical: 8 }}>
          <Dot size={28}>{flowTitle}</Dot>
          <T size={14} muted style={{ textAlign: 'center' }}>{flowHint}</T>
          <T size={14} style={{ color: flowErr ? theme.accent : theme.muted, minHeight: 20, textAlign: 'center' }}>{busy ? 'A guardar' : flowMsg ?? ''}</T>
          <PinPad onSubmit={onPin} disabled={busy} error={flowErr} resetKey={round} />
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            {flow?.step === 'old' && (info.deviceSecure || info.biometric === 'available') && <Button kind="ghost" label="Esqueci o PIN" onPress={forgot} />}
            <Button kind="ghost" label="Cancelar" onPress={closeFlow} />
          </View>
        </View>
      </Sheet>
    </>
  );
}

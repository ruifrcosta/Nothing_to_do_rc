import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SecurityInfo } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { getModule, getModules } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, Dot, Row, SectionTitle, Sheet, T, tap, SwitchRow } from '@nothing/ui/componentes';
import { isReduced } from '@nothing/ui/motion';
import {
  PIN_MAX, PIN_MIN, SUGGESTED_APPS, TIMEOUTS, authenticate, hasUnlockMethod, lockNow, markUnlocked, onAppState, onLeaveProtected,
  pinCheck, pinRemove, pinSet, protectedScope, securityAvailable, securityInfo, setPolicy, setRecentsHidden, setSecure, usePolicy,
  takeManualLock, useSession, vaultAvailable, waitText,
} from '@nothing/core/security';
import { tServicos } from './i18n';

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

const scopeTitle = (scope: string) => (scope === 'settings' ? tServicos('bloqueio.definicoes') : getModule(scope)?.title ?? tServicos('bloqueio.app'));
/** "as Definições" ou "a app Carteira", para frases sem género gramatical errado. */
const scopePhrase = (scope: string) => (scope === 'settings' ? tServicos('bloqueio.definicoes_2') : tServicos('bloqueio.app_2', { v: getModule(scope)?.title ?? 'protegida' }));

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
    <View style={{ flexDirection: 'row', gap: 16, justifyContent: 'center', minHeight: 16 }} accessibilityLabel={tServicos('bloqueio.algarismos', { filled, count })}>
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
              <PinKey key={k} accessibilityLabel={tServicos('bloqueio.apagar_ultimo_algarismo')} disabled={disabled || !pin.length} onPress={() => setPin((p) => p.slice(0, -1))}>
                <T size={15} muted>{tServicos('bloqueio.apagar')}</T>
              </PinKey>
            );
          }
          if (k === 'extra') {
            if (okKey) {
              return (
                <PinKey key={k} accessibilityLabel={tServicos('bloqueio.confirmar_pin')} disabled={disabled} onPress={() => { const p = pin; onSubmit(p); }}>
                  <T size={13} weight="700" style={{ color: theme.accent }}>{tServicos('bloqueio.confirmar')}</T>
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
  info && (info.biometric === 'available' || info.biometric === 'unknown') ? tServicos('bloqueio.usar_impressao_digital') : tServicos('bloqueio.usar_bloqueio_telefone');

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
    const r = await authenticate(tServicos('bloqueio.desbloquear', { v: scopeTitle(scope) }), tServicos('bloqueio.confirme_sua_identidade'));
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
    if (r.waitMs > 0) setMsg(tServicos('bloqueio.demasiadas_tentativas_tente_novo', { v: waitText(r.waitMs) }));
    else setMsg(r.left <= 2 ? tServicos('bloqueio.pin_errado_antes_pausa', { v: r.left === 1 ? tServicos('bloqueio.resta_1_tentativa') : tServicos('bloqueio.restam_tentativas', { left: r.left }) }) : tServicos('bloqueio.pin_errado_tente_novo'));
  };

  const waiting = wait > 0;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i === 1 ? theme.accent : theme.line }} />)}
        </View>
        <Dot size={36} accessibilityRole="header">{tServicos('bloqueio.bloqueado')}</Dot>
        <T muted style={{ textAlign: 'center' }}>{tServicos('bloqueio.abrir', { v: scopePhrase(scope), v2: pinSetNow ? tServicos('bloqueio.escreva_pin_nothing') : tServicos('bloqueio.confirme_bloqueio_telefone') })}</T>
        <T size={14} style={{ color: error || waiting ? theme.accent : theme.muted, textAlign: 'center', minHeight: 20 }}>
          {waiting ? tServicos('bloqueio.demasiadas_tentativas_tente_novo', { v: waitText(wait) }) : busy ? tServicos('bloqueio.verificar') : msg ?? ''}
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
      <View style={{ alignSelf: 'stretch', gap: 12, maxWidth: 420, width: '100%' }}>
        {canBio && <Button kind={pinSetNow ? 'ghost' : 'accent'} label={bioLabel(info)} onPress={bio} />}
        {depth > 1 && <Button kind="ghost" label={tServicos('bloqueio.voltar')} onPress={back} />}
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
      <View style={{ flexDirection: 'row', gap: 8 }}>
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
        <SectionTitle>{tServicos('bloqueio.bloqueio_apps')}</SectionTitle>
        <T size={14} muted>{tServicos('bloqueio.bloqueio_pin_impressao_digital')}</T>
      </>
    );
  }

  const method = (p = policy, i: SecurityInfo | null = info) => hasUnlockMethod(i, p);

  const toggleEnabled = (on: boolean) => {
    if (on && !method({ ...policy, enabled: true })) { setMsg(tServicos('bloqueio.defina_primeiro_pin_nothing')); return; }
    setPolicy({ enabled: on });
    if (on) markUnlocked();
    setMsg(on ? tServicos('bloqueio.bloqueio_ligado_apps_escolhidas') : tServicos('bloqueio.bloqueio_desligado'));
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
    const r = await authenticate(tServicos('bloqueio.redefinir_pin_nothing'), tServicos('bloqueio.confirme_bloqueio_telefone_2'));
    if (r.result !== 'ok') { setFlowErr(r.result !== 'cancel'); setFlowMsg(r.result === 'cancel' ? null : r.message); return; }
    if (!flow) return;
    if (flow.mode === 'remove') {
      setBusy(true);
      const res = await pinRemove(null);
      setBusy(false);
      afterRemove(res);
      return;
    }
    setFlowMsg(tServicos('bloqueio.confirmado_escreva_pin_novo')); setFlowErr(false); setRound((x) => x + 1);
    setFlow({ ...flow, step: 'new', old: null, forgot: true });
  };

  const afterRemove = (res: string) => {
    if (res !== 'ok') { setFlowErr(true); setFlowMsg(res === 'wait' ? tServicos('bloqueio.demasiadas_tentativas_espere_tente') : tServicos('bloqueio.pin_errado_tente_novo')); setRound((x) => x + 1); return; }
    const next = securityInfo();
    if (policy.enabled && !method(policy, next)) { setPolicy({ enabled: false }); setMsg(tServicos('bloqueio.pin_apagado_sem_outra')); }
    else setMsg(tServicos('bloqueio.pin_apagado'));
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
        setFlowMsg(r.waitMs > 0 ? tServicos('bloqueio.demasiadas_tentativas_tente_novo', { v: waitText(r.waitMs) }) : tServicos('bloqueio.pin_errado_tente_novo'));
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
      setFlowErr(true); setFlowMsg(tServicos('bloqueio.dois_pin_nao_coincidem')); setRound((x) => x + 1);
      setFlow({ ...flow, step: 'new', first: null });
      return;
    }
    setBusy(true);
    const res = await pinSet(pin, flow.old);
    setBusy(false);
    if (res === 'ok') { tap('success'); setMsg(flow.mode === 'set' ? tServicos('bloqueio.pin_definido') : tServicos('bloqueio.pin_mudado')); closeFlow(); return; }
    setFlowErr(true); setRound((x) => x + 1);
    setFlowMsg(res === 'wait' ? tServicos('bloqueio.demasiadas_tentativas_espere_tente') : res === 'wrong' ? tServicos('bloqueio.confirmacao_expirou_comece_novo') : tServicos('bloqueio.pin_tem_ter_entre'));
    setFlow({ ...flow, step: info.pinSet && !flow.forgot ? 'old' : 'new', first: null, old: null });
  };

  const flowTitle = !flow ? '' : flow.step === 'old' ? tServicos('bloqueio.pin_actual') : flow.step === 'new' ? tServicos('bloqueio.pin_novo') : tServicos('bloqueio.confirmar_pin');
  const flowHint = !flow ? '' : flow.step === 'old' ? tServicos('bloqueio.escreva_pin_usa_hoje') : flow.step === 'new' ? tServicos('bloqueio.escolha_4_8_algarismos') : tServicos('bloqueio.escreva_mesmo_pin_outra');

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
      <SectionTitle>{tServicos('bloqueio.bloqueio_apps')}</SectionTitle>
      <T size={14} muted>{tServicos('bloqueio.pede_pin_fdaie_ou')}</T>
      <SwitchRow title={tServicos('bloqueio.bloquear_apps_escolhidas')} value={policy.enabled} onValueChange={toggleEnabled} />
      {policy.enabled && !method() && <T size={13} style={{ color: theme.accent }}>{tServicos('bloqueio.sem_pin_nem_bloqueio')}</T>}

      <Card>
        <Row title={tServicos('bloqueio.impressao_digital')} subtitle={bioText[info.biometric] ?? tServicos('bloqueio.indisponivel')} />
        <Row title={tServicos('bloqueio.bloqueio_telefone')} subtitle={info.deviceSecure ? tServicos('bloqueio.configurado_android') : tServicos('bloqueio.sem_pin_padrao_nem')} />
        <Row title={tServicos('bloqueio.pin_nothing')} subtitle={info.pinSet ? tServicos('bloqueio.definido_algarismos', { pinLength: info.pinLength }) : tServicos('bloqueio.sem_pin')} />
      </Card>

      <SectionTitle>{tServicos('bloqueio.pin_nothing')}</SectionTitle>
      <T size={14} muted>{tServicos('bloqueio.pin_fica_guardado_so')}</T>
      {info.pinSet ? (
        <Card>
          <Row title={tServicos('bloqueio.mudar_pin')} onPress={() => startFlow('change')} />
          <Row title={tServicos('bloqueio.apagar_pin')} destructive onPress={() => startFlow('remove')} />
        </Card>
      ) : <Button kind="accent" label={tServicos('bloqueio.definir_pin')} onPress={() => startFlow('set')} />}

      <SectionTitle>{tServicos('bloqueio.impressao_digital')}</SectionTitle>
      <Chips>
        <Chip label={tServicos('bloqueio.pin_ou_impressao_digital')} active={policy.biometric} onPress={() => setPolicy({ biometric: true })} />
        <Chip label={tServicos('bloqueio.so_pin')} active={!policy.biometric} onPress={() => {
          if (!info.pinSet) { setMsg(tServicos('bloqueio.defina_primeiro_pin_usar')); return; }
          setPolicy({ biometric: false });
        }} />
      </Chips>
      <T size={13} muted>{tServicos('bloqueio.impressao_digital_android_aceita')}</T>

      <SectionTitle>{tServicos('bloqueio.apps_bloqueadas')}</SectionTitle>
      <Card>
        <Row title={tServicos('bloqueio.definicoes_nothing')} subtitle={tServicos('bloqueio.ecra_inicial_temas_seguranca')} right={mark(policy.settings)} onPress={() => setPolicy({ settings: !policy.settings })} />
        {ordered.map((m) => (
          <Row key={m.id} title={m.id === 'wellbeing' ? tServicos('bloqueio.diario', { mTitle: m.title }) : m.title} subtitle={SUGGESTED_APPS.includes(m.id) ? tServicos('bloqueio.sugerida') : undefined} right={mark(policy.apps.includes(m.id))} onPress={() => toggleApp(m.id)} />
        ))}
      </Card>
      <T size={13} muted>{tServicos('bloqueio.seccao_privacidade_fica_sempre')}</T>

      <SectionTitle>{tServicos('bloqueio.pedir_novo')}</SectionTitle>
      <T size={14} muted>{tServicos('bloqueio.tempo_fora_nothing_ate')}</T>
      <Chips>
        {TIMEOUTS.map((t) => <Chip key={t.value} label={t.label} active={policy.timeout === t.value} onPress={() => setPolicy({ timeout: t.value })} />)}
      </Chips>

      <SectionTitle>{tServicos('bloqueio.ecra_apps_bloqueadas')}</SectionTitle>
      <Chips>
        <Chip label={tServicos('bloqueio.sem_capturas_ecra')} active={policy.secure} onPress={() => setPolicy({ secure: !policy.secure })} />
        <Chip label={tServicos('bloqueio.esconder_ao_sair')} active={policy.hidePreview} onPress={() => setPolicy({ hidePreview: !policy.hidePreview })} />
      </Chips>
      <T size={13} muted>{tServicos('bloqueio.sem_capturas_ecra_android', { v: info.recentsHide ? tServicos('bloqueio.retira_imagem_apps_recentes') : '' })}</T>

      <Button kind="ghost" label={tServicos('bloqueio.bloquear_agora')} disabled={!active} onPress={() => { lockNow(); setMsg(tServicos('bloqueio.bloqueado_2')); }} />
      {msg && <T size={13} muted>{msg}</T>}

      <SectionTitle>{tServicos('bloqueio.fica_protegido')}</SectionTitle>
      <T size={14} muted>{[
        tServicos('bloqueio.bloqueio_impede_outra_pessoa'),
        vaultAvailable()
          ? tServicos('bloqueio.chaves_api_escreve_filmes')
          : tServicos('bloqueio.chaves_api_escreve_ficam'),
        tServicos('bloqueio.notas_carteira_diario_resto'),
        tServicos('bloqueio.bloqueio_nao_protege_notificacoes'),
      ].join(' ')}</T>

      <Sheet visible={!!flow} onClose={closeFlow}>
        <View style={{ gap: 16, alignItems: 'center', paddingVertical: 8 }}>
          <Dot size={28}>{flowTitle}</Dot>
          <T size={14} muted style={{ textAlign: 'center' }}>{flowHint}</T>
          <T size={14} style={{ color: flowErr ? theme.accent : theme.muted, minHeight: 20, textAlign: 'center' }}>{busy ? tServicos('bloqueio.guardar') : flowMsg ?? ''}</T>
          <PinPad onSubmit={onPin} disabled={busy} error={flowErr} resetKey={round} />
          <View style={{ alignSelf: 'stretch', gap: 12 }}>
            {flow?.step === 'old' && (info.deviceSecure || info.biometric === 'available') && <Button kind="ghost" label={tServicos('bloqueio.esqueci_pin')} onPress={forgot} />}
            <Button kind="ghost" label={tServicos('bloqueio.cancelar')} onPress={closeFlow} />
          </View>
        </View>
      </Sheet>
    </>
  );
}

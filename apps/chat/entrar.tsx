// Conversas: entrar, criar conta, código por email e perfil.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Attribution, Button, Card, Chip, Chips, Dot, Field, T } from '@nothing/ui/componentes';
import { sendEmailCode, signIn, signInWithCode, signUp } from '@nothing/services/neon';
import { saveProfile, type Profile } from './backend';
import { Avatar, ColourPicker, msgOf, validEmail } from './ui';
import { tChat } from './i18n';
// ---------------------------------------------------------------------------
// Entrar, criar conta, código por email
// ---------------------------------------------------------------------------

type Mode = 'entrar' | 'criar' | 'codigo';

export function AuthForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const switchMode = (m: Mode) => { setMode(m); setError(''); setInfo(''); setCodeSent(false); setCode(''); };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(''); setInfo('');
    try { await fn(); } catch (e) { setError(msgOf(e, 'Não foi possível concluir. Tente de novo.')); } finally { setBusy(false); }
  };

  const emailErr = email && !validEmail(email) ? 'Escreva um email completo, por exemplo nome@exemplo.com.' : null;
  const submit = () => {
    if (!validEmail(email)) return setError(tChat('entrar.escreva_email_valido'));
    if (mode === 'entrar') {
      if (!password) return setError(tChat('entrar.escreva_palavra_passe'));
      return run(async () => { await signIn(email, password); onDone(); });
    }
    if (mode === 'criar') {
      if (!name.trim()) return setError(tChat('entrar.escreva_nome_quer_mostrar'));
      if (password.length < 8) return setError(tChat('entrar.palavra_passe_precisa_pelo'));
      return run(async () => { await signUp(name.trim(), email, password); onDone(); });
    }
    if (!codeSent) return run(async () => { await sendEmailCode(email); setCodeSent(true); setInfo(`Enviámos um código para ${email.trim().toLowerCase()}. Pode demorar um minuto. Veja também a pasta de spam.`); });
    if (code.trim().length < 4) return setError(tChat('entrar.escreva_codigo_recebeu_email'));
    return run(async () => { await signInWithCode(email, code); onDone(); });
  };

  const label = mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : codeSent ? 'Entrar com o código' : 'Enviar código';
  return (
    <>
      <Card>
        <Dot size={28}>{tChat('entrar.conversas')}</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>{tChat('entrar.mensagens_entre_pessoas_usam')}</T>
      </Card>
      <Chips>
        <Chip label={tChat('entrar.entrar')} active={mode === 'entrar'} onPress={() => switchMode('entrar')} />
        <Chip label={tChat('entrar.criar_conta')} active={mode === 'criar'} onPress={() => switchMode('criar')} />
        <Chip label={tChat('entrar.codigo_email')} active={mode === 'codigo'} onPress={() => switchMode('codigo')} />
      </Chips>
      <View style={{ gap: 12 }}>
        {mode === 'criar' && <Field label={tChat('entrar.nome')} placeholder={tChat('entrar.como_quer_aparecer')} value={name} onChangeText={setName} maxLength={40} autoComplete="name" textContentType="name" returnKeyType="next" />}
        <Field label={tChat('entrar.correio_electronico')} placeholder="nome@exemplo.com" value={email} onChangeText={(v) => { setEmail(v); setCodeSent(false); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" error={emailErr} returnKeyType={mode === 'codigo' ? 'send' : 'next'} onSubmitEditing={mode === 'codigo' ? submit : undefined} />
        {mode !== 'codigo' && (
          <Field label={tChat('entrar.palavra_passe')} placeholder={mode === 'criar' ? tChat('entrar.pelo_menos_8_caracteres') : tChat('entrar.sua_palavra_passe')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false}
            autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} textContentType={mode === 'criar' ? 'newPassword' : 'password'} returnKeyType="go" onSubmitEditing={submit} maxLength={128} />
        )}
        {mode === 'codigo' && codeSent && (
          <Field label={tChat('entrar.codigo')} placeholder={tChat('entrar.codigo_6_algarismos')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={submit} />
        )}
        {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
        {!!info && <T size={14} muted accessibilityLiveRegion="polite">{info}</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={busy ? tChat('entrar.aguarde') : label} onPress={submit} disabled={busy} />
          {mode === 'codigo' && codeSent && <Button kind="ghost" label={tChat('entrar.enviar_outro_codigo')} disabled={busy} onPress={() => { setCode(''); run(async () => { await sendEmailCode(email); setCodeSent(true); setInfo('Enviámos um código novo.'); }); }} />}
        </View>
      </View>
      <Attribution>{tChat('entrar.seu_email_nao_aparece')}</Attribution>
    </>
  );
}

export function ProfileForm({ initialName, initialColour, onSaved, onCancel }: { initialName: string; initialColour: number; onSaved: (p: Profile) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initialName);
  const [colour, setColour] = useState(initialColour);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!name.trim()) return setError(tChat('entrar.escreva_nome'));
    setBusy(true); setError('');
    try { onSaved(await saveProfile(name, colour)); } catch (e) { setError(msgOf(e, 'Não foi possível guardar o perfil. Tente de novo.')); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar name={name} colour={colour} size={64} />
        <View style={{ flex: 1 }}>
          <T weight="700" numberOfLines={1}>{name.trim() || tChat('entrar.seu_nome')}</T>
          <T size={13} muted>{tChat('entrar.assim_aparece_nas_conversas')}</T>
        </View>
      </View>
      <Field label={tChat('entrar.nome')} value={name} onChangeText={setName} maxLength={40} placeholder={tChat('entrar.como_quer_aparecer')} returnKeyType="done" onSubmitEditing={submit} counter />
      <T size={13} weight="600" muted>{tChat('entrar.cor_iniciais')}</T>
      <ColourPicker value={colour} onChange={setColour} />
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={busy ? tChat('entrar.guardar') : tChat('entrar.guardar_2')} onPress={submit} disabled={busy} />
        {onCancel && <Button kind="ghost" label={tChat('entrar.cancelar')} onPress={onCancel} />}
      </View>
    </View>
  );
}


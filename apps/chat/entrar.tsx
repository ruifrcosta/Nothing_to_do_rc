// Conversas: entrar, criar conta, código por email e perfil.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Attribution, Button, Card, Chip, Chips, Dot, Field, T } from '@nothing/ui/componentes';
import { sendEmailCode, signIn, signInWithCode, signUp } from '@nothing/services/neon';
import { saveProfile, type Profile } from './backend';
import { Avatar, ColourPicker, msgOf, validEmail } from './ui';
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
    if (!validEmail(email)) return setError('Escreva um email válido.');
    if (mode === 'entrar') {
      if (!password) return setError('Escreva a palavra-passe.');
      return run(async () => { await signIn(email, password); onDone(); });
    }
    if (mode === 'criar') {
      if (!name.trim()) return setError('Escreva o nome que quer mostrar.');
      if (password.length < 8) return setError('A palavra-passe precisa de pelo menos 8 caracteres.');
      return run(async () => { await signUp(name.trim(), email, password); onDone(); });
    }
    if (!codeSent) return run(async () => { await sendEmailCode(email); setCodeSent(true); setInfo(`Enviámos um código para ${email.trim().toLowerCase()}. Pode demorar um minuto. Veja também a pasta de spam.`); });
    if (code.trim().length < 4) return setError('Escreva o código que recebeu por email.');
    return run(async () => { await signInWithCode(email, code); onDone(); });
  };

  const label = mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : codeSent ? 'Entrar com o código' : 'Enviar código';
  return (
    <>
      <Card>
        <Dot size={28}>Conversas</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>Mensagens entre pessoas que usam o NOTHING. Precisa de uma conta só para isto.</T>
      </Card>
      <Chips>
        <Chip label="Entrar" active={mode === 'entrar'} onPress={() => switchMode('entrar')} />
        <Chip label="Criar conta" active={mode === 'criar'} onPress={() => switchMode('criar')} />
        <Chip label="Código por email" active={mode === 'codigo'} onPress={() => switchMode('codigo')} />
      </Chips>
      <View style={{ gap: 12 }}>
        {mode === 'criar' && <Field label="Nome" placeholder="Como quer aparecer" value={name} onChangeText={setName} maxLength={40} autoComplete="name" textContentType="name" returnKeyType="next" />}
        <Field label="Correio electrónico" placeholder="nome@exemplo.com" value={email} onChangeText={(v) => { setEmail(v); setCodeSent(false); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" error={emailErr} returnKeyType={mode === 'codigo' ? 'send' : 'next'} onSubmitEditing={mode === 'codigo' ? submit : undefined} />
        {mode !== 'codigo' && (
          <Field label="Palavra-passe" placeholder={mode === 'criar' ? 'Pelo menos 8 caracteres' : 'A sua palavra-passe'} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false}
            autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} textContentType={mode === 'criar' ? 'newPassword' : 'password'} returnKeyType="go" onSubmitEditing={submit} maxLength={128} />
        )}
        {mode === 'codigo' && codeSent && (
          <Field label="Código" placeholder="Código de 6 algarismos" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={submit} />
        )}
        {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
        {!!info && <T size={14} muted accessibilityLiveRegion="polite">{info}</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={busy ? 'Aguarde' : label} onPress={submit} disabled={busy} />
          {mode === 'codigo' && codeSent && <Button kind="ghost" label="Enviar outro código" disabled={busy} onPress={() => { setCode(''); run(async () => { await sendEmailCode(email); setCodeSent(true); setInfo('Enviámos um código novo.'); }); }} />}
        </View>
      </View>
      <Attribution>O seu email não aparece a outras pessoas. Só o encontra quem o escrever por inteiro ou souber o seu código curto.</Attribution>
    </>
  );
}

export function ProfileForm({ initialName, initialColour, onSaved, onCancel }: { initialName: string; initialColour: number; onSaved: (p: Profile) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initialName);
  const [colour, setColour] = useState(initialColour);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!name.trim()) return setError('Escreva um nome.');
    setBusy(true); setError('');
    try { onSaved(await saveProfile(name, colour)); } catch (e) { setError(msgOf(e, 'Não foi possível guardar o perfil. Tente de novo.')); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar name={name} colour={colour} size={64} />
        <View style={{ flex: 1 }}>
          <T weight="700" numberOfLines={1}>{name.trim() || 'O seu nome'}</T>
          <T size={13} muted>É assim que aparece nas conversas.</T>
        </View>
      </View>
      <Field label="Nome" value={name} onChangeText={setName} maxLength={40} placeholder="Como quer aparecer" returnKeyType="done" onSubmitEditing={submit} counter />
      <T size={13} weight="600" muted>Cor das iniciais</T>
      <ColourPicker value={colour} onChange={setColour} />
      {!!error && <T size={14} accessibilityLiveRegion="polite">{error}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button label={busy ? 'A guardar' : 'Guardar'} onPress={submit} disabled={busy} />
        {onCancel && <Button kind="ghost" label="Cancelar" onPress={onCancel} />}
      </View>
    </View>
  );
}


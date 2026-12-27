import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { openInside } from '@nothing/core/openInside';
import { PontoMail, mailErrorMessage, type MailConfig, type MailSecurity } from '@nothing/native/mail';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { PROVIDERS, guessProvider, guessServers, providerById, type ProviderId } from './providers';
import { refreshInboxes, removeAccountLocal, setAccountLocal } from './store';

const SECURITY: { id: MailSecurity; label: string }[] = [{ id: 'ssl', label: 'SSL' }, { id: 'starttls', label: 'STARTTLS' }];

function Label({ children }: { children: string }) {
  return <T size={13} muted style={{ marginBottom: -6 }}>{children}</T>;
}

export function SetupScreen({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { back } = useNav();
  const editId = params.id ? String(params.id) : null;
  const [provider, setProvider] = useState<ProviderId | null>(editId ? null : (params.provider as ProviderId) ?? null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [username, setUsername] = useState('');
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState('993');
  const [imapSec, setImapSec] = useState<MailSecurity>('ssl');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpSec, setSmtpSec] = useState<MailSecurity>('ssl');
  const [busy, setBusy] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!editId);

  const applyProvider = (id: ProviderId) => {
    const p = providerById(id);
    setProvider(id);
    if (id !== 'outro') {
      setImapHost(p.imapHost); setImapPort(String(p.imapPort)); setImapSec(p.imapSecurity);
      setSmtpHost(p.smtpHost); setSmtpPort(String(p.smtpPort)); setSmtpSec(p.smtpSecurity);
    } else {
      setAdvanced(true);
    }
  };

  // Edição: lê a configuração guardada no módulo (sem a palavra-passe).
  useEffect(() => {
    if (!editId || !PontoMail) return;
    PontoMail.listAccounts().then((list) => {
      const a = list.find((x) => x.id === editId);
      if (!a) { setLoaded(true); return; }
      setProvider((a.provider as ProviderId) || 'outro');
      setEmail(a.email); setName(a.name); setUsername(a.username && a.username !== a.email ? a.username : '');
      setImapHost(a.imapHost); setImapPort(String(a.imapPort ?? 993)); setImapSec(a.imapSecurity ?? 'ssl');
      setSmtpHost(a.smtpHost); setSmtpPort(String(a.smtpPort ?? 465)); setSmtpSec(a.smtpSecurity ?? 'ssl');
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, [editId]);

  if (!PontoMail) {
    return <Screen title="Juntar conta"><EmptyState title="Actualize o NOTHING" hint="Esta instalação ainda não tem o motor de correio. Instale a versão mais recente para ligar as suas contas." /></Screen>;
  }
  if (!loaded) return <Screen title="Conta"><Loading /></Screen>;

  // Passo 1: escolher o fornecedor.
  if (!provider) {
    return (
      <Screen title="Juntar conta">
        <Dot size={28}>Qual é o seu correio?</Dot>
        <T size={14} muted>Escolha o fornecedor. Os servidores ficam preenchidos e mostramos como obter a palavra-passe certa.</T>
        <Card style={{ paddingVertical: 4 }}>
          {PROVIDERS.map((p) => <Row key={p.id} title={p.label} subtitle={p.hint} onPress={() => applyProvider(p.id)} />)}
        </Card>
      </Screen>
    );
  }

  const p = providerById(provider);
  const config = (): MailConfig => ({
    id: editId ?? undefined,
    email: email.trim(),
    name: name.trim(),
    username: username.trim() || email.trim(),
    provider,
    imapHost: imapHost.trim(), imapPort: Number(imapPort) || 993, imapSecurity: imapSec,
    smtpHost: smtpHost.trim(), smtpPort: Number(smtpPort) || 465, smtpSecurity: smtpSec,
  });

  const onEmail = (v: string) => {
    setEmail(v);
    // Endereço de outro fornecedor conhecido: muda sozinho para os servidores certos.
    const g = guessProvider(v);
    if (!editId && g && g !== provider && provider !== 'outro') applyProvider(g);
    if (provider === 'outro' && !editId && v.includes('@')) {
      const s = guessServers(v);
      if (!imapHost || imapHost.startsWith('imap.')) setImapHost(s.imapHost);
      if (!smtpHost || smtpHost.startsWith('smtp.')) setSmtpHost(s.smtpHost);
    }
  };

  const save = async () => {
    if (!PontoMail || busy) return;
    const c = config();
    if (!c.email.includes('@')) { Alert.alert('Endereço em falta', 'Escreva o seu endereço de correio completo.'); return; }
    if (!editId && !password) { Alert.alert('Palavra-passe em falta', `Escreva a ${p.passwordLabel.toLowerCase()}.`); return; }
    if (!c.imapHost || !c.smtpHost) { Alert.alert('Servidores em falta', 'Preencha o servidor de entrada (IMAP) e o de saída (SMTP).'); setAdvanced(true); return; }
    try {
      if (password) {
        setBusy('A testar a ligação');
        await PontoMail.testAccount(c, password);
      }
      setBusy('A guardar');
      const saved = await PontoMail.saveAccount(c, password);
      setAccountLocal(saved);
      tap('success');
      refreshInboxes({ only: saved.id });
      back();
    } catch (e) {
      Alert.alert('Não foi possível ligar a conta', mailErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = () => {
    if (!editId) return;
    Alert.alert('Retirar conta', `Retirar ${email} do NOTHING? As mensagens continuam no servidor; só a ligação e a palavra-passe são apagadas deste telefone.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Retirar', style: 'destructive', onPress: async () => {
          try {
            await PontoMail?.removeAccount(editId);
            removeAccountLocal(editId);
            back();
          } catch (e) {
            Alert.alert('Não foi possível retirar', mailErrorMessage(e));
          }
        },
      },
    ]);
  };

  const openHelp = () => {
    if (!p.helpUrl) return;
    if (!openInside(p.helpUrl, { title: 'Ajuda do fornecedor' })) Alert.alert('Não foi possível abrir', `Abra ${p.helpUrl} no Navegador do NOTHING.`);
  };

  return (
    <Screen title={editId ? 'Conta' : p.label}>
      {!editId && (
        <Pressable onPress={() => { tap('select'); setProvider(null); }} accessibilityRole="button" hitSlop={8} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <T size={14} weight="600">Escolher outro fornecedor</T>
        </Pressable>
      )}

      <Label>Endereço de correio</Label>
      <Field value={email} onChangeText={onEmail} placeholder="nome@exemplo.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" editable={!editId} accessibilityLabel="Endereço de correio" />
      <Label>Nome que aparece a quem recebe</Label>
      <Field value={name} onChangeText={setName} placeholder="O seu nome" autoComplete="name" accessibilityLabel="Nome" />
      <Label>{p.passwordLabel}</Label>
      <View style={{ justifyContent: 'center' }}>
        <Field value={password} onChangeText={setPassword} placeholder={editId ? 'Deixe vazio para manter a actual' : 'Cole aqui'} secureTextEntry={!showPw}
          autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no" style={{ paddingRight: 84 }} accessibilityLabel={p.passwordLabel} />
        <Pressable onPress={() => setShowPw((v) => !v)} accessibilityRole="button" accessibilityLabel={showPw ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'} hitSlop={8}
          style={{ position: 'absolute', right: 14, minHeight: 36, justifyContent: 'center' }}>
          <T size={13} weight="600">{showPw ? 'Esconder' : 'Mostrar'}</T>
        </Pressable>
      </View>

      {p.steps.length > 0 && (
        <Card>
          <SectionTitle>{provider === 'outro' ? 'Dados do servidor' : 'Como obter a palavra-passe'}</SectionTitle>
          <View style={{ gap: 10, marginTop: 10 }}>
            {p.steps.map((s, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                  <T size={11} weight="700">{String(i + 1)}</T>
                </View>
                <T size={14} style={{ flex: 1 }}>{s}</T>
              </View>
            ))}
          </View>
          {!!p.note && <T size={13} muted style={{ marginTop: 12 }}>{p.note}</T>}
          {!!p.helpUrl && <Button kind="ghost" label={p.helpLabel ?? 'Abrir a página da conta'} onPress={openHelp} style={{ marginTop: 14 }} />}
        </Card>
      )}

      {provider !== 'outro' && (
        <Pressable onPress={() => { tap('select'); setAdvanced((v) => !v); }} accessibilityRole="button" hitSlop={8} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <T size={14} weight="600">{advanced ? 'Esconder servidores' : 'Ver servidores e nome de utilizador'}</T>
        </Pressable>
      )}
      {advanced && (
        <>
          <Label>Nome de utilizador (se for diferente do endereço)</Label>
          <Field value={username} onChangeText={setUsername} placeholder={email || 'O endereço'} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Nome de utilizador" />
          <SectionTitle>Entrada, IMAP</SectionTitle>
          <Field value={imapHost} onChangeText={setImapHost} placeholder="imap.exemplo.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="Servidor IMAP" />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Field value={imapPort} onChangeText={(v) => setImapPort(v.replace(/\D/g, ''))} placeholder="993" keyboardType="number-pad" style={{ width: 96 }} accessibilityLabel="Porta IMAP" />
            {SECURITY.map((s) => <Chip key={s.id} label={s.label} active={imapSec === s.id} onPress={() => { setImapSec(s.id); setImapPort(s.id === 'ssl' ? '993' : '143'); }} />)}
          </View>
          <SectionTitle>Saída, SMTP</SectionTitle>
          <Field value={smtpHost} onChangeText={setSmtpHost} placeholder="smtp.exemplo.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="Servidor SMTP" />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Field value={smtpPort} onChangeText={(v) => setSmtpPort(v.replace(/\D/g, ''))} placeholder="465" keyboardType="number-pad" style={{ width: 96 }} accessibilityLabel="Porta SMTP" />
            {SECURITY.map((s) => <Chip key={s.id} label={s.label} active={smtpSec === s.id} onPress={() => { setSmtpSec(s.id); setSmtpPort(s.id === 'ssl' ? '465' : '587'); }} />)}
          </View>
        </>
      )}

      <Button label={busy ?? (editId ? 'Guardar alterações' : 'Testar e guardar')} onPress={save} disabled={!!busy} style={{ marginTop: 8 }} />
      {!!editId && <Button kind="ghost" label="Retirar esta conta" onPress={remove} />}
      <T size={12} muted>O NOTHING testa a entrada e a saída antes de guardar. A palavra-passe fica cifrada com uma chave do Android Keystore, só neste telefone, e não aparece em nenhum registo.</T>
    </Screen>
  );
}

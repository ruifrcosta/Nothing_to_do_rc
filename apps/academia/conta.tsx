// Conta da Academia: a mesma conta do NOTHING no Neon Auth (Conversas, Família), uma alcunha para os rankings,
// o código de amigo e a privacidade. Sem conta, a Academia funciona toda no telefone.
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ESPACO, Field, Loading, Row, Screen, SectionTitle, Segmented, SwitchRow, T, alerta, aviso } from '@nothing/ui/componentes';
import { sendEmailCode, signIn, signInWithCode, signOut, signUp, type AuthUser } from '@nothing/services/neon';
import { apagarPerfil, conta, guardarPerfil, juntarAmigo, lerPerfil, temRankings, type Perfil } from './servidor';
import { definirPerfilCache } from './partida';

type Modo = 'codigo' | 'entrar' | 'criar';
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
const mensagem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Algo correu mal. Tente de novo.');

function Entrar({ onEntrou }: { onEntrou: () => void }) {
  const [modo, setModo] = useState<Modo>('codigo');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  const [info, setInfo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const correr = async (f: () => Promise<string | void>) => {
    setErro(''); setInfo(''); setOcupado(true);
    try { const r = await f(); if (r) setInfo(r); } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  };
  const submeter = () => {
    if (!emailValido(email)) return setErro('Escreva o endereço completo, por exemplo nome@exemplo.com.');
    if (modo === 'entrar') return correr(async () => { if (!senha) throw new Error('Escreva a palavra-passe.'); await signIn(email, senha); onEntrou(); });
    if (modo === 'criar') return correr(async () => {
      if (senha.length < 8) throw new Error('A palavra-passe precisa de pelo menos 8 caracteres.');
      await signUp(nome.trim() || email.split('@')[0], email, senha); onEntrou();
    });
    if (!enviado) return correr(async () => { await sendEmailCode(email); setEnviado(true); return `Enviámos um código para ${email.trim().toLowerCase()}. Veja também a pasta de spam.`; });
    return correr(async () => { if (codigo.trim().length < 4) throw new Error('Escreva o código que recebeu.'); await signInWithCode(email, codigo); onEntrou(); });
  };
  return (
    <View style={{ gap: ESPACO.l }}>
      <T size="corpo" style={{ lineHeight: 24 }}>Entre para as rondas contarem nos rankings e para jogar com amigos. É a mesma conta do NOTHING; os outros só vêem a alcunha que escolher.</T>
      <Segmented label="Forma de entrar" options={[['codigo', 'Código'], ['entrar', 'Palavra-passe'], ['criar', 'Conta nova']]} value={modo} onChange={(m) => { setModo(m); setEnviado(false); setErro(''); setInfo(''); }} />
      {modo === 'criar' && <Field label="Nome da conta" placeholder="Não aparece nos rankings" value={nome} onChangeText={setNome} maxLength={40} autoComplete="name" />}
      <Field label="Correio electrónico" placeholder="nome@exemplo.com" value={email} onChangeText={(v) => { setEmail(v); setEnviado(false); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
      {modo !== 'codigo' && <Field label="Palavra-passe" value={senha} onChangeText={setSenha} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={128} onSubmitEditing={submeter} />}
      {modo === 'codigo' && enviado && <Field label="Código" placeholder="Código de 6 algarismos" value={codigo} onChangeText={(v) => setCodigo(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" onSubmitEditing={submeter} />}
      {!!erro && <T size="apoio" tone="danger" accessibilityLiveRegion="polite">{erro}</T>}
      {!!info && <T size="apoio" muted accessibilityLiveRegion="polite">{info}</T>}
      <Button label={modo === 'entrar' ? 'Entrar' : modo === 'criar' ? 'Criar conta' : enviado ? 'Entrar com o código' : 'Enviar código'} loading={ocupado} onPress={submeter} />
    </View>
  );
}

function Alcunha({ inicial, onGuardado }: { inicial?: Perfil | null; onGuardado: (p: Perfil) => void }) {
  const [alcunha, setAlcunha] = useState(inicial?.alcunha ?? '');
  const [publico, setPublico] = useState(inicial?.publico ?? true);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return (
    <View style={{ gap: ESPACO.l }}>
      <Field label="Alcunha" placeholder="Como aparece nos rankings" helper="3 a 20 letras ou algarismos. Não use o seu nome completo." value={alcunha} onChangeText={setAlcunha} maxLength={20} autoCorrect={false} error={erro || undefined} />
      <Card><SwitchRow title="Aparecer nos rankings públicos" subtitle="Desligado, só os amigos o vêem." value={publico} onValueChange={setPublico} /></Card>
      <Button label={inicial ? 'Guardar' : 'Escolher esta alcunha'} loading={ocupado} onPress={async () => {
        setErro(''); setOcupado(true);
        try { const p = await guardarPerfil(alcunha, publico); aviso('Alcunha guardada'); onGuardado(p); } catch (e) { setErro(mensagem(e)); }
        setOcupado(false);
      }} />
    </View>
  );
}

export function ContaScreen() {
  const [u, setU] = useState<AuthUser | null | undefined>(undefined);
  const [p, setP] = useState<Perfil | null | undefined>(undefined);
  const [erro, setErro] = useState('');
  const [editar, setEditar] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    setErro('');
    const x = await conta();
    setU(x);
    if (!x) { setP(null); return; }
    try { const pr = await lerPerfil(); setP(pr); definirPerfilCache(x.id, pr); } catch (e) { setErro(mensagem(e)); setP(null); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  if (u === undefined) return <Screen title="Conta"><Loading label="A ver a sessão" /></Screen>;
  if (!u) return <Screen title="Conta"><Entrar onEntrou={carregar} /></Screen>;

  return (
    <Screen title="Conta" onRefresh={carregar}>
      {!temRankings() && <T size="nota" muted>Esta versão ainda não tem o servidor dos rankings. Pode escolher a alcunha; as rondas contam quando o servidor estiver ligado.</T>}
      {!!erro && <Card style={{ gap: ESPACO.s }}><T size="apoio" tone={erro.includes('migração') ? undefined : 'danger'}>{erro}</T><Button kind="ghost" size="s" label="Tentar de novo" onPress={carregar} style={{ alignSelf: 'flex-start' }} /></Card>}
      {p === undefined ? <Loading label="A carregar o perfil" />
        : !p || editar ? <Alcunha inicial={p} onGuardado={(np) => { setP(np); setEditar(false); definirPerfilCache(u.id, np); }} />
        : (
          <>
            <Card>
              <Row title={p.alcunha} subtitle={p.publico ? 'Aparece nos rankings públicos' : 'Só os amigos o vêem'} value="Mudar" onPress={() => setEditar(true)} />
              <Row title="Código de amigo" subtitle="Dê-o a quem quer ter no ranking de amigos." value={p.codigo} />
            </Card>
            <SectionTitle>Juntar um amigo</SectionTitle>
            <Field label="Código do amigo" placeholder="8 caracteres" value={codigo} onChangeText={(v) => setCodigo(v.toUpperCase().replace(/[^0-9A-F]/g, ''))} maxLength={8} autoCapitalize="characters" autoCorrect={false} />
            <Button kind="ghost" label="Juntar" loading={ocupado} disabled={codigo.length !== 8} onPress={async () => {
              setOcupado(true);
              try { const a = await juntarAmigo(codigo); aviso(`${a} está nos seus amigos`); setCodigo(''); } catch (e) { aviso(mensagem(e)); }
              setOcupado(false);
            }} />
          </>
        )}
      <SectionTitle>Privacidade</SectionTitle>
      <T size="nota" muted>{'O servidor guarda a alcunha, os amigos e, por ronda oficial, o jogo, o nível, a semente, os pontos e a nota. Não guarda as respostas, as explicações do Explica como FDAIE nem o que escreve. O progresso e a revisão ficam no telefone.'}</T>
      <Card>
        {p && <Row title="Apagar o perfil da Academia" destructive onPress={() => alerta('Apagar o perfil?', 'Apaga a alcunha, os amigos, as rondas e as classificações no servidor. O progresso neste telefone fica.', [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Apagar', style: 'destructive', onPress: async () => { try { await apagarPerfil(); definirPerfilCache(u.id, null); setP(null); aviso('Perfil apagado'); } catch (e) { aviso(mensagem(e)); } } },
        ])} />}
        <Row title="Sair da conta" destructive onPress={() => alerta('Sair da conta?', 'No ecrã inicial NOTHING, sai também das Conversas e da Família, que usam a mesma conta.', [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Sair', style: 'destructive', onPress: async () => { await signOut(); setU(null); setP(null); } },
        ])} />
      </Card>
    </Screen>
  );
}


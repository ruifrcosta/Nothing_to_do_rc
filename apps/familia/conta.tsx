// Família: entrar com a conta (a mesma das Conversas, no Neon Auth) e escolher o nome que a família vê.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Attribution, Button, Card, ESPACO, Field, Segmented, T } from '@nothing/ui/componentes';
import { sendEmailCode, signIn, signInWithCode, signUp } from '@nothing/services/neon';
import { aposEntrar, definirNome } from '@nothing/services/familia/familia';
import { Mensagens, useAccao } from './comum';

type Modo = 'codigo' | 'entrar' | 'criar';
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

export function Entrar() {
  const [modo, setModo] = useState<Modo>('codigo');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviado, setEnviado] = useState(false);
  const a = useAccao();

  const mudar = (m: Modo) => { setModo(m); setEnviado(false); setCodigo(''); a.setErro(''); a.setInfo(''); };
  const submeter = () => {
    if (!emailValido(email)) return a.setErro('Escreva o endereço completo, por exemplo nome@exemplo.com.');
    if (modo === 'entrar') return a.correr(async () => { if (!senha) throw new Error('Escreva a palavra-passe.'); await signIn(email, senha); await aposEntrar(); });
    if (modo === 'criar') return a.correr(async () => {
      if (!nome.trim()) throw new Error('Escreva o nome que a família vai ver.');
      if (senha.length < 8) throw new Error('A palavra-passe precisa de pelo menos 8 caracteres.');
      await signUp(nome.trim(), email, senha);
      await definirNome(nome.trim());
      await aposEntrar();
    });
    if (!enviado) return a.correr(async () => { await sendEmailCode(email); setEnviado(true); return `Enviámos um código para ${email.trim().toLowerCase()}. Veja também a pasta de spam.`; });
    return a.correr(async () => { if (codigo.trim().length < 4) throw new Error('Escreva o código que recebeu.'); await signInWithCode(email, codigo); await aposEntrar(); });
  };
  const rotulo = modo === 'entrar' ? 'Entrar' : modo === 'criar' ? 'Criar conta' : enviado ? 'Entrar com o código' : 'Enviar código';

  return (
    <View style={{ gap: 16 }}>
      <Card style={{ gap: ESPACO.m }}>
        <T weight="700">Como funciona</T>
        {[
          ['Cada pessoa decide', 'Nada é partilhado sem a pessoa aceitar no próprio telefone, função a função.'],
          ['Sempre à vista', 'Quem partilha vê o que partilha e pode pausar, parar ou sair quando quiser.'],
          ['Cifrado', 'Localização e avisos viajam cifrados; o servidor não os consegue ler.'],
        ].map(([t, d]) => (
          <View key={t} style={{ gap: ESPACO.xxs }}>
            <T size="apoio" weight="600">{t}</T>
            <T size="nota" muted style={{ lineHeight: 19 }}>{d}</T>
          </View>
        ))}
      </Card>
      <T size="nota" muted>Entre com a mesma conta das Conversas. O seu endereço de correio nunca aparece aos outros membros.</T>
      <Segmented label="Forma de entrar" options={[['codigo', 'Código'], ['entrar', 'Palavra-passe'], ['criar', 'Conta nova']]} value={modo} onChange={(m) => mudar(m as Modo)} />
      {modo === 'criar' && <Field label="Nome" placeholder="Como a família o vê" value={nome} onChangeText={setNome} maxLength={40} autoComplete="name" />}
      <Field label="Correio electrónico" placeholder="nome@exemplo.com" value={email} onChangeText={(v) => { setEmail(v); setEnviado(false); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
      {modo !== 'codigo' && <Field label="Palavra-passe" value={senha} onChangeText={setSenha} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={128} onSubmitEditing={submeter} />}
      {modo === 'codigo' && enviado && <Field label="Código" placeholder="Código de 6 algarismos" value={codigo} onChangeText={(v) => setCodigo(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" onSubmitEditing={submeter} />}
      <Mensagens erro={a.erro} info={a.info} />
      <Button label={a.ocupado ? 'Aguarde' : rotulo} onPress={submeter} disabled={a.ocupado} />
      <Attribution>{modo === 'codigo' ? 'Recebe um código de 6 algarismos no correio electrónico. Não precisa de palavra-passe.' : 'A ligação ao servidor de contas é cifrada.'}</Attribution>
    </View>
  );
}

export function EscolherNome({ inicial }: { inicial?: string }) {
  const [nome, setNome] = useState(inicial ?? '');
  const a = useAccao();
  return (
    <View style={{ gap: 16 }}>
      <Card>
        <T weight="700">Como a família o vê</T>
        <T size={14} muted style={{ marginTop: 8 }}>Um nome curto, por exemplo Pai, Mãe ou o seu primeiro nome.</T>
      </Card>
      <Field label="Nome" value={nome} onChangeText={setNome} maxLength={40} counter onSubmitEditing={() => a.correr(async () => { await definirNome(nome); })} />
      <Mensagens erro={a.erro} />
      <Button label={a.ocupado ? 'A guardar' : 'Continuar'} disabled={a.ocupado || !nome.trim()} onPress={() => a.correr(async () => { await definirNome(nome); })} />
    </View>
  );
}

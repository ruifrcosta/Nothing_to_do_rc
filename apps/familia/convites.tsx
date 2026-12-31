// Família: convidar por código QR ou ligação, e entrar com um convite recebido.
import React, { useEffect, useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import type { ScreenProps } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Field, Screen, SectionTitle, T, MEDIA } from '@nothing/ui/componentes';
import { lerConvite, resumoConvite, type Convite } from '@nothing/services/familia/convite';
import { aceitarConvite, codigoCom, convidar, familiaActual, useFamilia } from '@nothing/services/familia/familia';
import { qrMatriz } from '@nothing/services/familia/qr';
import { Mensagens, Principios, hora, useAccao } from './comum';

/** Código QR desenhado com vistas: cada linha junta os módulos escuros seguidos num só bloco. */
export function CodigoQR({ texto, lado = 260 }: { texto: string; lado?: number }) {
  const { theme } = useTheme();
  const m = useMemo(() => { try { return qrMatriz(texto); } catch { return null; } }, [texto]);
  if (!m) return <T muted>Não foi possível desenhar o código. Use a ligação.</T>;
  const n = m.length + 8; // margem de 4 módulos
  const px = lado / n;
  return (
    <View accessible accessibilityLabel="Código QR do convite" style={{ width: lado, height: lado, backgroundColor: MEDIA.papel, borderRadius: 12, alignSelf: 'center' }}>
      {m.map((linha, y) => {
        const blocos: { x: number; w: number }[] = [];
        for (let x = 0; x < linha.length; x++) {
          if (!linha[x]) continue;
          let w = 1;
          while (x + w < linha.length && linha[x + w]) w++;
          blocos.push({ x, w });
          x += w - 1;
        }
        return blocos.map((b) => (
          <View key={`${y}-${b.x}`} style={{ position: 'absolute', left: (b.x + 4) * px, top: (y + 4) * px, width: b.w * px + 0.5, height: px + 0.5, backgroundColor: MEDIA.tinta }} />
        ));
      })}
      <View style={{ position: 'absolute', inset: 0, borderRadius: 12, borderWidth: 1, borderColor: theme.line }} pointerEvents="none" />
    </View>
  );
}

export function ConvidarScreen() {
  const f = familiaActual();
  const [papel, setPapel] = useState<'crianca' | 'adulto'>('crianca');
  const [conv, setConv] = useState<{ convite: Convite; ligacao: string } | null>(null);
  const a = useAccao();
  if (!f) return <Screen title="Convidar"><T muted>Crie primeiro uma família.</T></Screen>;
  if (f.papel !== 'organizador') return <Screen title="Convidar"><T muted>Só o organizador da família pode convidar.</T></Screen>;
  return (
    <Screen title="Convidar">
      {!conv ? (
        <>
          <Card>
            <T weight="700">Quem vai entrar?</T>
            <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>A pessoa lê o código com a câmara do telefone dela, ou abre a ligação. Ao entrar não partilha nada: escolhe depois, função a função.</T>
          </Card>
          <Chips>
            <Chip label="Criança" active={papel === 'crianca'} onPress={() => setPapel('crianca')} />
            <Chip label="Adulto" active={papel === 'adulto'} onPress={() => setPapel('adulto')} />
          </Chips>
          <T size={14} muted>{papel === 'crianca'
            ? 'A uma criança pode pedir localização, tempo de ecrã, limites, hora de deitar e filtro. Ela aceita cada um no telefone dela e vê sempre o que está activo.'
            : 'Um adulto só partilha o que quiser: localização, bateria, avisos de lugares e "cheguei bem". Não há limites nem tempo de ecrã para adultos.'}</T>
          <Mensagens erro={a.erro} />
          <Button label={a.ocupado ? 'A criar' : 'Criar convite'} disabled={a.ocupado} onPress={() => a.correr(async () => { setConv(await convidar(f.id, papel)); })} />
        </>
      ) : (
        <>
          <CodigoQR texto={conv.ligacao} />
          <T size={14} muted style={{ textAlign: 'center' }}>{`Válido até ${new Date(conv.convite.e).toLocaleDateString('pt-PT')} às ${hora(conv.convite.e)}. Serve uma só vez.`}</T>
          <Button label="Enviar a ligação" onPress={() => { Share.share({ message: `Convite para a família no NOTHING: ${conv.ligacao}` }).catch(() => {}); }} />
          <Button kind="ghost" label="Criar outro convite" onPress={() => setConv(null)} />
          <Card>
            <T weight="700">Depois de a pessoa entrar</T>
            <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>Abra o perfil dela e comparem o código de verificação de 6 algarismos. Se for igual nos dois telefones, as chaves de cifra são as certas.</T>
          </Card>
        </>
      )}
    </Screen>
  );
}

export function EntrarScreen({ params }: ScreenProps) {
  const est = useFamilia();
  const { replace } = useNav();
  const [texto, setTexto] = useState(typeof params?.c === 'string' ? params.c : '');
  const [lido, setLido] = useState<Convite | null>(null);
  const [erroLeitura, setErroLeitura] = useState('');
  const [feito, setFeito] = useState<Convite | null>(null);
  const a = useAccao();

  useEffect(() => {
    if (!texto.trim()) { setLido(null); setErroLeitura(''); return; }
    const r = lerConvite(texto);
    if (r.ok) { setLido(r.convite); setErroLeitura(''); } else { setLido(null); setErroLeitura(r.erro); }
  }, [texto]);

  if (!est.conta) return <Screen title="Entrar numa família"><T muted>Entre primeiro na sua conta, no ecrã principal da Família. O convite fica à espera.</T></Screen>;
  if (feito) {
    const codigo = codigoCom(feito.u);
    return (
      <Screen title="Bem-vindo">
        <Card>
          <T weight="700">{`Entrou na família "${feito.n}".`}</T>
          <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>Ainda não está a partilhar nada. A seguir escolhe o que aceita partilhar.</T>
        </Card>
        {codigo && (
          <Card>
            <SectionTitle>Código de verificação</SectionTitle>
            <T size={32} weight="700" style={{ letterSpacing: 6, textAlign: 'center', marginTop: 8 }}>{`${codigo.slice(0, 3)} ${codigo.slice(3)}`}</T>
            <T size={14} muted style={{ marginTop: 8 }}>{`Compare com o que ${feito.o} vê no seu perfil. Se for igual, ninguém trocou as chaves pelo caminho.`}</T>
          </Card>
        )}
        <Button label="Escolher o que partilho" onPress={() => replace('family', 'partilha')} />
      </Screen>
    );
  }
  return (
    <Screen title="Entrar numa família">
      {!lido && <Field label="Convite" placeholder="Cole aqui a ligação que recebeu" value={texto} onChangeText={setTexto} autoCapitalize="none" autoCorrect={false} multiline error={erroLeitura || undefined} />}
      {!lido && <T size={14} muted>Também pode ler o código QR com a câmara do telefone: a ligação abre aqui.</T>}
      {lido && (
        <>
          <Card>
            <T weight="700">{lido.n}</T>
            <T size={14} style={{ marginTop: 8, lineHeight: 20 }}>{resumoConvite(lido)}</T>
            {lido.r === 'crianca' && <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>Como criança, a família pode pedir-lhe limites de tempo e outras regras. Vê sempre o que está activo, pode pausar ou sair, e a família é avisada quando o faz.</T>}
          </Card>
          <Principios compacto />
          <Mensagens erro={a.erro} />
          <Button label={a.ocupado ? 'A entrar' : 'Entrar na família'} disabled={a.ocupado} onPress={() => a.correr(async () => { await aceitarConvite(lido); setFeito(lido); })} />
          <Button kind="ghost" label="Não, obrigado" onPress={() => { setTexto(''); setLido(null); }} />
        </>
      )}
    </Screen>
  );
}

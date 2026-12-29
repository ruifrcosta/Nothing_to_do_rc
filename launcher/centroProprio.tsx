import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Text, View } from 'react-native';
import { shade, type CentroEstadoNative, type CentroOpcoes, type CentroTemaPayload, type CentroZona } from '@nothing/native/centro';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { FONTE_PONTOS } from '@nothing/core/temas/tokens';
import { registerSetupProvider } from '@nothing/services/setup';
import {
  MODO_TEXTO, centroPronto, definirPaletaSegueTema, iniciarTemaDoCentro, paletaSegueTema, reenviarTemaDoCentro, resumoCentro, temaParaCentro,
} from '@nothing/services/centro';
import { Button, Card, Chip, Chips, Row, Screen, SectionTitle, T } from '@nothing/ui/kit';

/*
 * Centro do NOTHING nas Definições (Notificações e atalhos) e em nothingapp://m/ponto/centro (botão das
 * definições dentro do próprio centro). Explica porque o painel do telefone não muda de cor, liga o centro
 * próprio, mostra uma pré-visualização com o tema activo e o que cada controlo consegue fazer neste telefone.
 * Ao ser importado, começa a enviar o tema ao centro nativo e regista o passo opcional da configuração inicial.
 */

iniciarTemaDoCentro();
if (shade.available()) {
  registerSetupProvider('centro_proprio', {
    read: () => centroPronto(shade.status()),
    open: () => {
      shade.enable();
      reenviarTemaDoCentro();
      if (!shade.status()?.servico) shade.openSetup();
    },
  });
}

function useEstado(): [CentroEstadoNative | null, () => void] {
  const [e, setE] = useState<CentroEstadoNative | null>(() => shade.status());
  const ler = useCallback(() => setE(shade.status()), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') ler(); });
    return () => sub.remove();
  }, [ler]);
  return [e, ler];
}

const ZONAS: [CentroZona, string][] = [['toda', 'Toda a largura'], ['esquerda', 'Metade esquerda'], ['direita', 'Metade direita']];

/** Linha com um interruptor em forma de etiqueta. */
function Interruptor({ title, subtitle, value, onChange }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <Row title={title} subtitle={subtitle} right={<Chip label={value ? 'Ligado' : 'Desligado'} active={value} onPress={() => onChange(!value)} />} onPress={() => onChange(!value)} />;
}

/**
 * Pré-visualização do centro com o tema activo: as mesmas cores, cantos e letras que o centro nativo recebe
 * (temaParaCentro), em pequeno.
 */
export function CentroPreview({ p }: { p: CentroTemaPayload }) {
  const { theme } = useTheme();
  const k = p.densidade;
  const raio = (r: number) => r * 0.8;
  const cartao = p.superficie === 'contorno' || p.superficie === 'plano'
    ? { borderWidth: Math.max(1, p.traco), borderColor: p.linha }
    : { backgroundColor: p.cartao };
  const titulo = p.titulosPontos ? FONTE_PONTOS : theme.fontBold;
  const mosaico = (nome: string, aceso: boolean, painel: boolean) => (
    <View key={nome} style={[{ flex: 1, minHeight: 58 * k, padding: 8 * k, borderRadius: raio(p.raioL * 0.75), justifyContent: 'flex-end' }, aceso ? { backgroundColor: p.destaque } : cartao]}>
      <View style={{ flexDirection: 'row', gap: 2, position: 'absolute', top: 8 * k, left: 8 * k }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 3, height: 3, borderRadius: p.pontos || p.raioS > 4 ? 2 : 0, backgroundColor: aceso ? p.sobreDestaque : p.tinta }} />)}
      </View>
      {painel && <View style={{ position: 'absolute', top: 7, right: 7, width: 6, height: 6, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: aceso ? p.sobreDestaque : p.apagado }} />}
      <Text numberOfLines={1} style={{ color: aceso ? p.sobreDestaque : p.tinta, fontSize: 10, fontWeight: '700' }}>{nome}</Text>
    </View>
  );
  return (
    <View accessibilityLabel={`Pré-visualização do centro com o tema ${p.nome}`} style={{ backgroundColor: p.fundo, borderRadius: raio(p.raioL), padding: 12 * k, gap: 8 * k, borderWidth: 1, borderColor: p.linha }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ color: p.tinta, fontSize: 30, fontFamily: titulo, fontWeight: titulo ? undefined : '700' }}>09:41</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ color: p.apagado, fontSize: 11 }}>segunda-feira</Text>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: p.destaque }} />
            <Text style={{ color: p.apagado, fontSize: 11 }}>87 %</Text>
          </View>
        </View>
        <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: p.pilula ? 999 : p.raioS, borderWidth: 1, borderColor: p.linha }}>
          <Text style={{ color: p.tinta, fontSize: 10, fontWeight: '700' }}>Android</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>{mosaico('Wi-Fi', true, true)}{mosaico('Dados', false, true)}{mosaico('Lanterna', false, false)}</View>
      <View style={{ height: 22 * k, borderRadius: p.pilula ? 999 : p.raioS, backgroundColor: p.superficie === 'cartao' || p.superficie === 'vidro' ? p.cartao : p.linha, overflow: 'hidden' }}>
        <View style={{ width: '62%', height: '100%', backgroundColor: p.destaque, borderRadius: p.pilula ? 999 : p.raioS }} />
      </View>
      <View style={[{ borderRadius: raio(p.raioL), padding: 10 * k, gap: 3 }, cartao]}>
        <Text style={{ color: p.suave, fontSize: 10, fontWeight: '700' }}>Conversas, Ana</Text>
        <Text style={{ color: p.tinta, fontSize: 12, fontWeight: '700' }}>Ana</Text>
        <Text style={{ color: p.suave, fontSize: 11 }}>Chego às oito.</Text>
      </View>
    </View>
  );
}

/** Definições do centro próprio. */
export function CentroProprioSettings() {
  const { tema, theme } = useTheme();
  const { go } = useNav();
  const [e, ler] = useEstado();
  const [paleta, setPaleta] = useState(false);
  const payload = useMemo(() => temaParaCentro(tema, theme.mode), [tema, theme.mode]);
  useEffect(() => { paletaSegueTema().then(setPaleta).catch(() => {}); }, []);

  if (!e || !e.disponivel) {
    return (
      <>
        <SectionTitle>Centro do NOTHING</SectionTitle>
        <T size={14} muted>
          {e === null
            ? 'Disponível na app instalada no Android.'
            : 'Esta versão do NOTHING não traz o centro próprio. A Play Store não aceita o serviço de acessibilidade que ele usa; o centro está na versão do GitHub e das lojas alternativas.'}
        </T>
      </>
    );
  }

  const ligar = (on: boolean) => {
    if (!on) { shade.disable(); ler(); return; }
    shade.enable();
    reenviarTemaDoCentro();
    ler();
    if (!shade.status()?.servico) {
      Alert.alert(
        'Ligar o centro do NOTHING',
        'O Android só deixa uma app desenhar por cima das outras com um serviço de acessibilidade. O serviço do centro não lê o ecrã nem toca em nada. Na lista, escolha NOTHING, centro de notificações e controlo, e ligue o interruptor.',
        [{ text: 'Agora não', style: 'cancel' }, { text: 'Abrir a acessibilidade', onPress: () => shade.openSetup() }],
      );
    }
  };
  const opcao = (o: Partial<CentroOpcoes>) => { shade.setOptions(o); ler(); };
  const op = e.opcoes;
  const caps = e.capacidades.filter((c) => c.modo !== 'indisponivel');

  return (
    <>
      <SectionTitle>Centro do NOTHING</SectionTitle>
      <T size={14} muted>
        O painel de notificações e as definições rápidas do telefone são desenhados pelo próprio sistema (One UI, EMUI). Uma app normal não os pode pintar sem root. O centro do NOTHING substitui-os no dia a dia: puxe do topo do ecrã, em qualquer app, e abre-se com as cores, as letras e os cantos do seu tema.
      </T>
      <CentroPreview p={payload} />
      <T size={13} muted>{resumoCentro(e)}</T>
      <Card style={{ gap: 0 }}>
        <Interruptor title="Centro do NOTHING" subtitle="Puxar do topo abre o centro do NOTHING em vez do painel do telefone" value={e.ligado} onChange={ligar} />
        <Row title={e.servico ? 'Serviço na acessibilidade: ligado' : 'Serviço na acessibilidade: desligado'} subtitle="NOTHING, centro de notificações e controlo. Não lê o ecrã." onPress={() => shade.openSetup()} />
        <Row title={e.acessoNotificacoes ? 'Acesso às notificações: ligado' : 'Acesso às notificações: desligado'} subtitle="Sem ele, o centro mostra só os controlos e a música" onPress={() => shade.openNotificationAccess()} />
        <Row title={e.escreverDefinicoes ? 'Brilho e rotação: autorizados' : 'Brilho e rotação: por autorizar'} subtitle="Modificar definições do sistema" onPress={() => shade.openWriteSettings()} />
        <Row title={e.dndAutorizado ? 'Não incomodar: autorizado' : 'Não incomodar: por autorizar'} subtitle="Para ligar o Não incomodar no centro" onPress={() => shade.openDndAccess()} />
      </Card>
      {e.ligado && e.servico && <Button label="Abrir o centro agora" kind="ghost" onPress={() => shade.open()} />}

      <SectionTitle>Margem do topo</SectionTitle>
      <T size={13} muted>Com metade da largura, a outra metade continua a abrir o painel do telefone.</T>
      <Chips>{ZONAS.map(([z, nome]) => <Chip key={z} label={nome} active={op.zona === z} onPress={() => opcao({ zona: z })} />)}</Chips>
      <Card style={{ gap: 0 }}>
        <Interruptor title="No ecrã de bloqueio" subtitle="Com o telefone bloqueado, abre os controlos e a música; o conteúdo das notificações fica escondido" value={op.noBloqueio} onChange={(v) => opcao({ noBloqueio: v })} />
        <Interruptor title="Conteúdo das notificações no bloqueio" subtitle="Mostra o texto das notificações privadas antes de desbloquear. As secretas nunca aparecem." value={op.conteudoNoBloqueio} onChange={(v) => opcao({ conteudoNoBloqueio: v })} />
        <Interruptor title="Livre em ecrã completo" subtitle="Em vídeos e jogos, o toque no topo volta a ser do Android" value={op.livreEmEcraCompleto} onChange={(v) => opcao({ livreEmEcraCompleto: v })} />
      </Card>

      <SectionTitle>O que cada controlo faz neste telefone</SectionTitle>
      <T size={13} muted>O Android reserva alguns controlos ao sistema. Esses abrem o painel ou as definições do Android, e o mosaico mostra um canto marcado. Toque longo num mosaico abre as definições dele.</T>
      <Card style={{ gap: 0 }}>
        {caps.map((c) => <Row key={c.id} title={c.nome} subtitle={[MODO_TEXTO[c.modo] ?? c.texto, c.nota].filter(Boolean).join('. ')} />)}
      </Card>

      <SectionTitle>Painel do telefone</SectionTitle>
      <T size={13} muted>
        Quando abre o painel do próprio telefone (botão Android no centro, ou a outra metade da margem), ele segue só a paleta de cores do sistema, tirada do fundo. Na Samsung, confirme em Definições, Fundo e estilo, Paleta de cores. Na Huawei com EMUI 10, o painel não muda de cor.
      </T>
      <Card style={{ gap: 0 }}>
        <Interruptor
          title="A paleta do telefone acompanha o tema"
          subtitle="Com o fundo animado do NOTHING, o Android muda de cor sem trocar de fundo"
          value={paleta}
          onChange={(v) => { setPaleta(v); definirPaletaSegueTema(v).catch(() => {}); }}
        />
        <Row title="Aplicar o tema ao fundo do telefone" subtitle="Aparência, Aplicar ao telefone" onPress={() => go(null, 'settings', { section: 'aparencia' })} />
      </Card>
    </>
  );
}

/** Ecrã próprio (nothingapp://m/ponto/centro), aberto pelo botão das definições dentro do centro. */
export function CentroScreen() {
  return <Screen title="Centro do NOTHING"><CentroProprioSettings /></Screen>;
}

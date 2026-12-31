import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { Ponto } from '@nothing/native';
import { isDefaultLauncher, setMono, openHomeSettings } from '@nothing/core/launcher';
import { Button, Card, Chip, Chips, Dot, EmptyState, Row, Screen, SectionTitle, Sheet, T } from '@nothing/ui/kit';
import { KeyboardScreen } from './keyboardSettings';
import { CentroScreen } from '../../centroProprio';
import { PersonalizarScreen } from '../../personalizar';

const WIDGETS = [
  { id: 'clock', name: 'relógio' },
  { id: 'player', name: 'leitor' },
  { id: 'week', name: 'semana' },
  { id: 'battery', name: 'bateria' },
  { id: 'search', name: 'pesquisa' },
] as const;

const PREVIEW = {
  grelha: {
    escuro: [require('../../../assets/ponto/ponto-grelha-bloqueio-escuro.png'), require('../../../assets/ponto/ponto-grelha-inicio-escuro.png')],
    claro: [require('../../../assets/ponto/ponto-grelha-bloqueio-claro.png'), require('../../../assets/ponto/ponto-grelha-inicio-claro.png')],
  },
  horizonte: {
    escuro: [require('../../../assets/ponto/ponto-horizonte-escuro.png'), require('../../../assets/ponto/ponto-horizonte-escuro.png')],
    claro: [require('../../../assets/ponto/ponto-horizonte-claro.png'), require('../../../assets/ponto/ponto-horizonte-claro.png')],
  },
};

type Choice = { label: string; value: string; kind?: 'solid' | 'ghost' | 'accent' };
type Ask = { title: string; body: string; choices: Choice[] };

/**
 * Tema Ponto: fundos em pontos, ícones e widgets nativos do Android para quem usa outro ecrã inicial. O aspecto do
 * próprio FDAIE muda-se no Personalizar; este ecrã só trata do que o Android pede para confirmar.
 */
function PontoClassico() {
  const { theme } = useTheme();
  const [dark, setDark] = useState(true);
  const [style, setStyle] = useState<'grelha' | 'horizonte'>('grelha');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const answer = useRef<(v: string) => void>(() => {});
  const resume = useRef<() => void>(() => {});

  const flash = (m: string) => { setStatus(m); setTimeout(() => setStatus(''), 5000); };
  useEffect(() => {
    load('ponto:dark', true).then(setDark);
    load<'grelha' | 'horizonte'>('ponto:style', 'grelha').then(setStyle);
  }, []);

  const choose = (d: boolean) => { setDark(d); save('ponto:dark', d); Ponto?.setWidgetTheme(d); };
  const pick = (s: 'grelha' | 'horizonte') => { setStyle(s); save('ponto:style', s); };

  /** Mostra uma pergunta e espera pela escolha. */
  const askUser = (a: Ask) => new Promise<string>((resolve) => {
    answer.current = (v) => { setAsk(null); resolve(v); };
    setAsk(a);
  });

  /** Espera que voltes de um ecrã do sistema (ou que toques em Continuar). */
  const waitReturn = () => new Promise<void>((resolve) => {
    let left = false;
    setWaiting(true);
    const done = () => { sub.remove(); setWaiting(false); resolve(); };
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') left = true;
      else if (left) done();
    });
    resume.current = done;
  });

  const runAll = async () => {
    if (!Ponto || busy) return;
    setBusy(true);
    const done: string[] = [];
    try {
      setStatus('A aplicar os fundos');
      if (await Ponto.applyWallpapers(dark, style)) done.push('Fundos de bloqueio e início');
      Ponto.setWidgetTheme(dark);

      if (!isDefaultLauncher()) {
        const v = await askUser({ title: 'Escolha o NOTHING', body: 'O Android não deixa nenhuma app mudar o ecrã inicial sozinha. Vou abrir a definição: escolha NOTHING e volte aqui. O botão de início passa a abrir o NOTHING, com as suas apps e as do NOTHING.', choices: [{ label: 'Abrir', value: 'go' }, { label: 'Saltar', value: 'skip', kind: 'ghost' }] });
        if (v === 'go' && openHomeSettings() !== 'none') { await waitReturn(); if (isDefaultLauncher()) done.push('Ecrã inicial: NOTHING'); }
      } else {
        done.push('Ecrã inicial: NOTHING');
      }
      await setMono(true);
      done.push('Ícones das apps em monocromático');

      if (!isDefaultLauncher() && Ponto.canPinWidgets()) {
        const v = await askUser({ title: 'Adicionar 5 widgets', body: 'Relógio, leitor, semana, bateria e pesquisa. O ecrã inicial mostra uma janela para cada um: toque em Adicionar.', choices: [{ label: 'Começar', value: 'go' }, { label: 'Saltar', value: 'skip', kind: 'ghost' }] });
        if (v === 'go') {
          for (const w of WIDGETS) {
            setStatus(`Widget: ${w.name}`);
            if (Ponto.pinWidget(w.id)) { await waitReturn(); done.push(`Widget ${w.name}`); }
          }
        }
      } else if (!isDefaultLauncher()) {
        done.push('Widgets: toque sem largar no ecrã inicial, Widgets, NOTHING');
      }

      if (!Ponto.hasMediaAccess()) {
        const v = await askUser({ title: 'Ligar o leitor de música', body: 'Para o widget mostrar título, artista e capa, o Android pede que dês acesso às notificações. Só é lida a música que está a tocar. Sem acesso, os botões funcionam na mesma.', choices: [{ label: 'Abrir definição', value: 'go' }, { label: 'Saltar', value: 'skip', kind: 'ghost' }] });
        if (v === 'go' && Ponto.openMediaAccess()) { await waitReturn(); done.push('Acesso do leitor de música'); }
      }

      setStatus('Tema aplicado.');
      await askUser({ title: 'Tema Ponto aplicado', body: done.map((d) => `- ${d}`).join('\n') || 'Nada foi alterado.', choices: [{ label: 'Fechar', value: 'ok' }] });
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  };


  const t = dark ? 'escuro' : 'claro';
  const [lockImg, homeImg] = PREVIEW[style][t];

  return (
    <Screen title="Tema Ponto" subtitle="Fundos em pontos, ícones e widgets do Android, para quem usa outro ecrã inicial">
      {!Ponto ? <EmptyState title="Só no Android" hint="Os fundos e os widgets do Android são aplicados pela app instalada no telefone." /> : <>
      <SectionTitle>Tema Ponto clássico</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {[lockImg, homeImg].map((src, i) => (
          <Image key={i} source={src} accessibilityLabel={i ? 'Fundo do ecrã inicial' : 'Fundo do ecrã de bloqueio'} style={{ flex: 1, aspectRatio: 1080 / 2340, borderRadius: 22, borderWidth: 1, borderColor: theme.line }} />
        ))}
      </View>
      <Chips>
        <Chip label="Escuro" active={dark} onPress={() => choose(true)} />
        <Chip label="Claro" active={!dark} onPress={() => choose(false)} />
      </Chips>
      <Chips>
        <Chip label="Grelha" active={style === 'grelha'} onPress={() => pick('grelha')} />
        <Chip label="Horizonte" active={style === 'horizonte'} onPress={() => pick('horizonte')} />
      </Chips>
      <Button kind="accent" label={busy ? 'A aplicar' : 'Aplicar tudo'} onPress={runAll} disabled={busy} />
      {waiting && <Button kind="ghost" label="Continuar" onPress={() => resume.current()} />}

      <SectionTitle>Um passo de cada vez</SectionTitle>
      <Row title="Aplicar fundos de ecrã" subtitle="bloqueio e início, sem confirmação" onPress={async () => flash((await Ponto!.applyWallpapers(dark, style)) ? 'Fundos aplicados.' : 'Não consegui aplicar os fundos.')} />
      <Row title="Escolher o ecrã inicial" subtitle="o Android pede que escolha o NOTHING" onPress={() => openHomeSettings()} />
      <Row title="Ícones em monocromático" subtitle="aplica-se às apps do ecrã inicial NOTHING" onPress={async () => { await setMono(true); flash('Ícones em monocromático.'); }} />
      {WIDGETS.map((w) => <Row key={w.id} title={`Adicionar widget: ${w.name}`} subtitle="o ecrã inicial pede para confirmar" onPress={() => Ponto!.pinWidget(w.id)} />)}
      <Row title="Ligar o leitor de música" subtitle="acesso às notificações para título e capa" onPress={() => Ponto!.openMediaAccess()} />
      <Row title="Fundo do WhatsApp" subtitle="guarda em Imagens, Ponto" onPress={() => flash(Ponto!.saveWhatsappWallpaper(dark) ? 'Guardado em Imagens, Ponto. No WhatsApp: Definições, Conversas, Fundo da conversa, As minhas fotos.' : 'Não consegui guardar o fundo.')} />
      <Row title="Animações mais rápidas" subtitle="opções de programador, escalas em 0,5x" onPress={() => Ponto!.openDevOptions()} />

      <SectionTitle>O que o Android pede para confirmar</SectionTitle>
      <Card>
        <T size={14} muted>{`1. Escolher o NOTHING como ecrã inicial.\n2. Dar acesso às notificações, para o leitor mostrar título e capa.\n3. Com outro ecrã inicial: adicionar cada widget, na janela que esse ecrã mostra.\nOs temas, os fundos e os ícones aplicam-se sem confirmação e sem outras apps.`}</T>
      </Card>
      </>}

      <Sheet visible={!!ask} onClose={() => answer.current('cancel')} style={{ paddingHorizontal: 24, gap: 12 }}>
        {ask && (<>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
              <Dot size={22}>{ask.title}</Dot>
            </View>
            <T>{ask.body}</T>
            <View style={{ gap: 8, marginTop: 6 }}>
              {ask.choices.map((c) => <Button key={c.value} kind={c.kind ?? 'solid'} label={c.label} onPress={() => answer.current(c.value)} />)}
            </View>
        </>)}
    </Sheet>
    </Screen>
  );
}

function PontoCard() {
  const { go } = useNav();
  return (
    <Card onPress={() => go('ponto')} accessibilityLabel="Abrir o Personalizar">
      <Dot size={22}>Personalizar</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>Estilo, cores, letra, fundo, ícones, widgets e disposição, com pré-visualização.</T>
    </Card>
  );
}

registerModule({
  id: 'ponto',
  // O id continua 'ponto' para as ligações antigas (go('ponto'), atalhos, agente) chegarem ao Personalizar.
  title: 'Personalizar',
  glyph: 'P',
  tagline: 'Estilo, cores, letra, fundo, ícones, widgets, disposição, teclado e centro num só sítio',
  order: 11,
  screens: { index: PersonalizarScreen, classico: PontoClassico, teclado: KeyboardScreen, centro: CentroScreen },
  HomeCard: PontoCard,
  sources: [
    { name: 'Doto', url: 'https://fonts.google.com/specimen/Doto', licence: 'SIL Open Font License 1.1' },
    { name: 'Space Grotesk (Florian Karsten)', url: 'https://github.com/floriankarsten/space-grotesk', licence: 'SIL Open Font License 1.1' },
    { name: 'Outfit', url: 'https://github.com/Outfitio/Outfit-Fonts', licence: 'SIL Open Font License 1.1' },
    { name: 'IBM Plex Sans', url: 'https://github.com/IBM/plex', licence: 'SIL Open Font License 1.1' },
    { name: 'JetBrains Mono', url: 'https://github.com/JetBrains/JetBrainsMono', licence: 'SIL Open Font License 1.1' },
    { name: 'Lista de palavras do teclado (FrequencyWords, Hermit Dave)', url: 'https://github.com/hermitdave/FrequencyWords', licence: 'CC BY-SA 4.0' },
    { name: 'Fundos dos temas', url: 'https://github.com/ruifrcosta/Nothing_to_do_rc/blob/main/scripts/temas-fundos.py', licence: 'Originais do NOTHING, gerados por código' },
  ],
});

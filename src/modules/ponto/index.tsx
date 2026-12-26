import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, Pressable, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { useNav } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { load, save } from '../../core/storage';
import { Ponto } from '../../../modules/ponto';
import { Button, Card, Chip, Chips, Dot, Row, Screen, SectionTitle, T } from '../../ui/kit';

type Need = { id: string; name: string; role: string; pkgs: string[]; store: string; site: string; required: boolean };

// Apps de que o tema depende. Os pacotes estão declarados no manifesto do módulo nativo.
const NEEDS: Need[] = [
  { id: 'lawnchair', name: 'Lawnchair', role: 'ecrã inicial, ícones e fundo vivo', pkgs: ['app.lawnchair.play', 'app.lawnchair'], store: 'app.lawnchair.play', site: 'https://lawnchair.app', required: true },
  { id: 'arcticons', name: 'Arcticons', role: 'ícones lineares para as tuas apps', pkgs: ['com.donnnno.arcticons', 'com.donnnno.arcticons.light', 'com.donnnno.arcticons.daynight'], store: 'com.donnnno.arcticons', site: 'https://f-droid.org/packages/com.donnnno.arcticons/', required: true },
  { id: 'klwp', name: 'KLWP', role: 'fundo vivo com animações (opcional)', pkgs: ['org.kustom.wallpaper'], store: 'org.kustom.wallpaper', site: 'https://kustom.rocks', required: false },
];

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

function PontoHome() {
  const { theme } = useTheme();
  const [dark, setDark] = useState(true);
  const [style, setStyle] = useState<'grelha' | 'horizonte'>('grelha');
  const [installed, setInstalled] = useState<Record<string, string | null>>({});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const answer = useRef<(v: string) => void>(() => {});
  const resume = useRef<() => void>(() => {});

  const refresh = useCallback(() => {
    if (!Ponto) return;
    const next: Record<string, string | null> = {};
    for (const n of NEEDS) next[n.id] = Ponto.firstInstalled(n.pkgs);
    setInstalled(next);
  }, []);

  useEffect(() => {
    load('ponto:dark', true).then(setDark);
    load<'grelha' | 'horizonte'>('ponto:style', 'grelha').then(setStyle);
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);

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

  const missingAlert = async (n: Need, canSkip: boolean) => {
    const v = await askUser({
      title: `${n.name} não está instalado`,
      body: `O tema usa o ${n.name} para ${n.role}. Instala-o e volta aqui. O NOTHING não instala nada sozinho.`,
      choices: [
        { label: 'Instalar na Play Store', value: 'store' },
        { label: 'Página oficial', value: 'site', kind: 'ghost' },
        ...(canSkip ? [{ label: 'Continuar sem ele', value: 'skip', kind: 'ghost' as const }] : []),
        { label: 'Cancelar', value: 'cancel', kind: 'ghost' },
      ],
    });
    if (v === 'store') Ponto?.openStore(n.store);
    if (v === 'site') Linking.openURL(n.site).catch(() => {});
    return v === 'skip';
  };

  const runAll = async () => {
    if (!Ponto || busy) return;
    setBusy(true);
    const done: string[] = [];
    try {
      for (const n of NEEDS.filter((x) => x.required && !installed[x.id])) {
        if (!(await missingAlert(n, true))) return;
      }
      setStatus('A aplicar os fundos');
      if (await Ponto.applyWallpapers(dark, style)) done.push('Fundos de bloqueio e início');
      Ponto.setWidgetTheme(dark);

      const lc = installed.lawnchair;
      if (lc && Ponto.defaultHome() !== lc) {
        const v = await askUser({ title: 'Escolhe o Lawnchair', body: 'O Android não deixa nenhuma app mudar o ecrã inicial por ti. Vou abrir a definição: escolhe Lawnchair e volta aqui.', choices: [{ label: 'Abrir', value: 'go' }, { label: 'Saltar', value: 'skip', kind: 'ghost' }] });
        if (v === 'go' && Ponto.openHomeSettings()) { await waitReturn(); done.push('Ecrã inicial: Lawnchair'); }
      }

      const ic = installed.arcticons;
      if (ic) {
        const v = await askUser({ title: 'Aplica os ícones', body: `Vou abrir o ${dark ? 'Arcticons' : 'Arcticons Black, se o tiveres'}. Toca em Aplicar e escolhe o Lawnchair. Se não vires esse botão, nas definições do Lawnchair escolhe o pacote de ícones Arcticons e desliga as etiquetas das apps.`, choices: [{ label: 'Abrir', value: 'go' }, { label: 'Saltar', value: 'skip', kind: 'ghost' }] });
        if (v === 'go' && Ponto.openApp(ic)) { await waitReturn(); done.push('Ícones Arcticons'); }
      }

      if (Ponto.canPinWidgets()) {
        const v = await askUser({ title: 'Adicionar 5 widgets', body: 'Relógio, leitor, semana, bateria e pesquisa. O ecrã inicial mostra uma janela para cada um: toca em Adicionar.', choices: [{ label: 'Começar', value: 'go' }, { label: 'Saltar', value: 'skip', kind: 'ghost' }] });
        if (v === 'go') {
          for (const w of WIDGETS) {
            setStatus(`Widget: ${w.name}`);
            if (Ponto.pinWidget(w.id)) { await waitReturn(); done.push(`Widget ${w.name}`); }
          }
        }
      } else {
        done.push('Widgets: toca sem largar no ecrã inicial, Widgets, NOTHING');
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
      refresh();
    }
  };

  if (!Ponto) {
    return (
      <Screen title="Tema Ponto">
        <Card><T>O tema Ponto aplica fundos, ícones e widgets num telefone Android. Abre o NOTHING instalado no teu Samsung para o usar.</T></Card>
      </Screen>
    );
  }

  const t = dark ? 'escuro' : 'claro';
  const [lockImg, homeImg] = PREVIEW[style][t];

  return (
    <Screen title="Tema Ponto">
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {[lockImg, homeImg].map((src, i) => (
          <Image key={i} source={src} accessibilityLabel={i ? 'Fundo do ecrã inicial' : 'Fundo do ecrã de bloqueio'} style={{ flex: 1, aspectRatio: 1080 / 2340, borderRadius: 22, borderWidth: 1, borderColor: theme.line }} />
        ))}
      </View>
      <Chips>
        <Chip label="Escuro" active={dark} onPress={() => choose(true)} />
        <Chip label="Claro" active={!dark} onPress={() => choose(false)} />
        <Chip label="Grelha" active={style === 'grelha'} onPress={() => pick('grelha')} />
        <Chip label="Horizonte" active={style === 'horizonte'} onPress={() => pick('horizonte')} />
      </Chips>
      <Button kind="accent" label={busy ? 'A aplicar' : 'Aplicar tudo'} onPress={runAll} disabled={busy} />
      {!!status && <T size={14} muted>{status}</T>}
      {waiting && <Button kind="ghost" label="Continuar" onPress={() => resume.current()} />}

      <SectionTitle>Apps necessárias</SectionTitle>
      {NEEDS.map((n) => (
        <Row key={n.id} title={n.name} subtitle={n.role}
          right={installed[n.id] ? <T size={13}>instalada</T> : <Button kind="ghost" label={n.required ? 'Instalar' : 'Opcional'} onPress={() => missingAlert(n, false)} />} />
      ))}

      <SectionTitle>Um passo de cada vez</SectionTitle>
      <Row title="Aplicar fundos de ecrã" subtitle="bloqueio e início, sem confirmação" onPress={async () => setStatus((await Ponto!.applyWallpapers(dark, style)) ? 'Fundos aplicados.' : 'Não consegui aplicar os fundos.')} />
      <Row title="Escolher o ecrã inicial" subtitle="o Android pede que escolhas o Lawnchair" onPress={() => Ponto!.openHomeSettings()} />
      <Row title="Aplicar os ícones" subtitle="abre o Arcticons" onPress={() => { const p = installed.arcticons; if (p) Ponto!.openApp(p); else missingAlert(NEEDS[1], false); }} />
      {WIDGETS.map((w) => <Row key={w.id} title={`Adicionar widget: ${w.name}`} subtitle="o ecrã inicial pede para confirmar" onPress={() => Ponto!.pinWidget(w.id)} />)}
      <Row title="Ligar o leitor de música" subtitle="acesso às notificações para título e capa" onPress={() => Ponto!.openMediaAccess()} />
      <Row title="Fundo do WhatsApp" subtitle="guarda em Imagens, Ponto" onPress={() => setStatus(Ponto!.saveWhatsappWallpaper(dark) ? 'Guardado em Imagens, Ponto. No WhatsApp: Definições, Conversas, Fundo da conversa, As minhas fotos.' : 'Não consegui guardar o fundo.')} />
      <Row title="Animações mais rápidas" subtitle="opções de programador, escalas em 0,5x" onPress={() => Ponto!.openDevOptions()} />

      <SectionTitle>O que o Android pede para confirmares</SectionTitle>
      <Card>
        <T size={14} muted>{'1. Escolher o Lawnchair como ecrã inicial.\n2. Aplicar os ícones no Arcticons ou no Lawnchair.\n3. Adicionar cada widget, na janela do ecrã inicial.\n4. Dar acesso às notificações, para o leitor mostrar título e capa.\n5. Instalar apps: a Play Store abre e tocas em Instalar.\nOs fundos aplicam-se sem confirmação.'}</T>
      </Card>

      <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => answer.current('cancel')}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={() => answer.current('cancel')} accessibilityLabel="Fechar" />
        {ask && (
          <View accessibilityViewIsModal style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
              <Dot size={22}>{ask.title}</Dot>
            </View>
            <T>{ask.body}</T>
            <View style={{ gap: 8, marginTop: 6 }}>
              {ask.choices.map((c) => <Button key={c.value} kind={c.kind ?? 'solid'} label={c.label} onPress={() => answer.current(c.value)} />)}
            </View>
          </View>
        )}
      </Modal>
    </Screen>
  );
}

function PontoCard() {
  const { go } = useNav();
  return (
    <Card onPress={() => go('ponto')} accessibilityLabel="Abrir o tema Ponto">
      <Dot size={22}>Tema Ponto</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>Fundos, ícones e widgets em pontos para o teu Samsung, com um toque.</T>
    </Card>
  );
}

registerModule({
  id: 'ponto',
  title: 'Tema Ponto',
  glyph: 'P',
  tagline: 'Fundos, ícones e widgets para o Samsung',
  order: 11,
  screens: { index: PontoHome },
  HomeCard: PontoCard,
  sources: [
    { name: 'Doto', url: 'https://fonts.google.com/specimen/Doto', licence: 'SIL Open Font License 1.1' },
    { name: 'Arcticons', url: 'https://github.com/donnnno/arcticons', licence: 'GPL-3.0, app externa' },
  ],
});

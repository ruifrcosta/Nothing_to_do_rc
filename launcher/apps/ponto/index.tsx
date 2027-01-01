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
import { tLauncher } from '../../i18n';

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
      setStatus(tLauncher('ponto.aplicar_fundos'));
      if (await Ponto.applyWallpapers(dark, style)) done.push(tLauncher('ponto.fundos_bloqueio_inicio'));
      Ponto.setWidgetTheme(dark);

      if (!isDefaultLauncher()) {
        const v = await askUser({ get title() { return tLauncher('ponto.escolha_nothing'); }, body: tLauncher('ponto.android_nao_deixa_nenhuma'), choices: [{ get label() { return tLauncher('ponto.abrir'); }, value: 'go' }, { get label() { return tLauncher('ponto.saltar'); }, value: 'skip', kind: 'ghost' }] });
        if (v === 'go' && openHomeSettings() !== 'none') { await waitReturn(); if (isDefaultLauncher()) done.push(tLauncher('ponto.ecra_inicial_nothing')); }
      } else {
        done.push(tLauncher('ponto.ecra_inicial_nothing'));
      }
      await setMono(true);
      done.push(tLauncher('ponto.icones_apps_monocromatico'));

      if (!isDefaultLauncher() && Ponto.canPinWidgets()) {
        const v = await askUser({ get title() { return tLauncher('ponto.adicionar_5_widgets'); }, body: tLauncher('ponto.relogio_leitor_semana_bateria'), choices: [{ get label() { return tLauncher('ponto.comecar'); }, value: 'go' }, { get label() { return tLauncher('ponto.saltar'); }, value: 'skip', kind: 'ghost' }] });
        if (v === 'go') {
          for (const w of WIDGETS) {
            setStatus(tLauncher('ponto.widget', { wName: w.name }));
            if (Ponto.pinWidget(w.id)) { await waitReturn(); done.push(tLauncher('ponto.widget_2', { wName: w.name })); }
          }
        }
      } else if (!isDefaultLauncher()) {
        done.push(tLauncher('ponto.widgets_toque_sem_largar'));
      }

      if (!Ponto.hasMediaAccess()) {
        const v = await askUser({ get title() { return tLauncher('ponto.ligar_leitor_musica'); }, body: tLauncher('ponto.widget_mostrar_titulo_artista'), choices: [{ get label() { return tLauncher('ponto.abrir_definicao'); }, value: 'go' }, { get label() { return tLauncher('ponto.saltar'); }, value: 'skip', kind: 'ghost' }] });
        if (v === 'go' && Ponto.openMediaAccess()) { await waitReturn(); done.push(tLauncher('ponto.acesso_leitor_musica')); }
      }

      setStatus(tLauncher('ponto.tema_aplicado'));
      await askUser({ get title() { return tLauncher('ponto.tema_ponto_aplicado'); }, body: done.map((d) => `- ${d}`).join('\n') || tLauncher('ponto.nada_foi_alterado'), choices: [{ get label() { return tLauncher('ponto.fechar'); }, value: 'ok' }] });
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  };


  const t = dark ? 'escuro' : 'claro';
  const [lockImg, homeImg] = PREVIEW[style][t];

  return (
    <Screen title={tLauncher('ponto.tema_ponto')} subtitle={tLauncher('ponto.fundos_pontos_icones_widgets')}>
      {!Ponto ? <EmptyState title={tLauncher('ponto.so_android')} hint={tLauncher('ponto.fundos_widgets_android_sao')} /> : <>
      <SectionTitle>{tLauncher('ponto.tema_ponto_classico')}</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {[lockImg, homeImg].map((src, i) => (
          <Image key={i} source={src} accessibilityLabel={i ? tLauncher('ponto.fundo_ecra_inicial') : tLauncher('ponto.fundo_ecra_bloqueio')} style={{ flex: 1, aspectRatio: 1080 / 2340, borderRadius: 22, borderWidth: 1, borderColor: theme.line }} />
        ))}
      </View>
      <Chips>
        <Chip label={tLauncher('ponto.escuro')} active={dark} onPress={() => choose(true)} />
        <Chip label={tLauncher('ponto.claro')} active={!dark} onPress={() => choose(false)} />
      </Chips>
      <Chips>
        <Chip label={tLauncher('ponto.grelha')} active={style === 'grelha'} onPress={() => pick('grelha')} />
        <Chip label={tLauncher('ponto.horizonte')} active={style === 'horizonte'} onPress={() => pick('horizonte')} />
      </Chips>
      <Button kind="accent" label={busy ? tLauncher('ponto.aplicar') : tLauncher('ponto.aplicar_tudo')} onPress={runAll} disabled={busy} />
      {waiting && <Button kind="ghost" label={tLauncher('ponto.continuar')} onPress={() => resume.current()} />}

      <SectionTitle>{tLauncher('ponto.passo_cada_vez')}</SectionTitle>
      <Row title={tLauncher('ponto.aplicar_fundos_ecra')} subtitle={tLauncher('ponto.bloqueio_inicio_sem_confirmacao')} onPress={async () => flash((await Ponto!.applyWallpapers(dark, style)) ? tLauncher('ponto.fundos_aplicados') : tLauncher('ponto.nao_consegui_aplicar_fundos'))} />
      <Row title={tLauncher('ponto.escolher_ecra_inicial')} subtitle={tLauncher('ponto.android_pede_escolha_nothing')} onPress={() => openHomeSettings()} />
      <Row title={tLauncher('ponto.icones_monocromatico')} subtitle={tLauncher('ponto.aplica_apps_ecra_inicial')} onPress={async () => { await setMono(true); flash(tLauncher('ponto.icones_monocromatico_2')); }} />
      {WIDGETS.map((w) => <Row key={w.id} title={tLauncher('ponto.adicionar_widget', { wName: w.name })} subtitle={tLauncher('ponto.ecra_inicial_pede_confirmar')} onPress={() => Ponto!.pinWidget(w.id)} />)}
      <Row title={tLauncher('ponto.ligar_leitor_musica')} subtitle={tLauncher('ponto.acesso_notificacoes_titulo_capa')} onPress={() => Ponto!.openMediaAccess()} />
      <Row title={tLauncher('ponto.fundo_whatsapp')} subtitle={tLauncher('ponto.guarda_imagens_ponto')} onPress={() => flash(Ponto!.saveWhatsappWallpaper(dark) ? tLauncher('ponto.guardado_imagens_ponto_whatsapp') : tLauncher('ponto.nao_consegui_guardar_fundo'))} />
      <Row title={tLauncher('ponto.animacoes_mais_rapidas')} subtitle={tLauncher('ponto.opcoes_programador_escalas_0')} onPress={() => Ponto!.openDevOptions()} />

      <SectionTitle>{tLauncher('ponto.android_pede_confirmar')}</SectionTitle>
      <Card>
        <T size={14} muted>{tLauncher('ponto.1_escolher_nothing_como')}</T>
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
    <Card onPress={() => go('ponto')} accessibilityLabel={tLauncher('ponto.abrir_personalizar')}>
      <Dot size={22}>{tLauncher('ponto.personalizar')}</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>{tLauncher('ponto.estilo_cores_letra_fundo')}</T>
    </Card>
  );
}

registerModule({
  id: 'ponto',
  en: { title: "Personalise", tagline: "Style, colours, font, wallpaper, icons, widgets, layout, keyboard and centre in one place" },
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

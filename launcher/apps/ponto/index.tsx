import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LOCK_STYLES, getLockLook, lockPreview, setLockLook, type LockLook, type LockStyle } from '../../system';
import { registerModule } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { ACCENTS, useTheme } from '@nothing/core/theme';
import { READY_THEMES, applyReadyTheme, applyStyleFull, currentReadyTheme, filterThemes, undoReadyTheme, type ReadyTheme, type ThemeFilter } from '../../themes';
import { TEMAS } from '@nothing/core/temas/catalogo';
import { TemaGaleria } from '@nothing/services/temas/ui';
import { load, save } from '@nothing/core/storage';
import { Ponto } from '@nothing/native';
import { isDefaultLauncher, setMono, openHomeSettings } from '@nothing/core/launcher';
import { Button, Card, Chip, Chips, Dot, EmptyState, Loading, Row, Screen, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { KeyboardScreen, KeyboardSettings } from './keyboardSettings';
import { CentroScreen } from '../../centroProprio';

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
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const answer = useRef<(v: string) => void>(() => {});
  const resume = useRef<() => void>(() => {});

  const [active, setActive] = useState<string | null>(null);
  const [tab, setTab] = useRouteState<'estilos' | 'inicio' | 'bloqueio' | 'teclado' | 'classico'>('tab', 'estilos');
  const [filter, setFilter] = useRouteState<ThemeFilter>('filtro', 'todos');
  const [preview, setPreview] = useState<ReadyTheme | null>(null);
  const [applying, setApplying] = useState(false);
  const refresh = useCallback(() => { currentReadyTheme().then(setActive); }, []);
  const flash = (m: string) => { setStatus(m); setTimeout(() => setStatus(''), 5000); };
  const applyTheme = async (t: ReadyTheme, lock: boolean) => {
    setApplying(true);
    try {
      const r = await applyReadyTheme(t, { lock });
      setActive(t.id); setPreview(null);
      flash(r.ok ? `Tema ${t.name} aplicado.` : `Tema ${t.name} aplicado, sem o fundo do Android neste aparelho.`);
    } catch { flash('Não consegui aplicar o tema. Tente de novo.'); }
    finally { setApplying(false); }
  };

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
      refresh();
    }
  };


  const t = dark ? 'escuro' : 'claro';
  const [lockImg, homeImg] = PREVIEW[style][t];

  return (
    <Screen title="Temas" subtitle={`${TEMAS.length} estilos completos e ${READY_THEMES.length} fundos, sem outras apps`}>
      <Segmented value={tab} onChange={setTab} options={[['estilos', 'Estilos'], ['inicio', 'Fundos'], ['bloqueio', 'Bloqueio'], ['teclado', 'Teclado'], ['classico', 'Ponto']]} />
      {tab === 'estilos' && (
        <>
          <TemaGaleria onApplyFull={applyStyleFull} onMsg={flash} />
          {!!status && <T size={14} muted>{status}</T>}
        </>
      )}
      {tab === 'inicio' && (
        <>
          <Chips>
            {([['todos', 'Todos'], ['escuros', 'Escuros'], ['claros', 'Claros'], ['coloridos', 'Coloridos']] as [ThemeFilter, string][]).map(([k, label]) => (
              <Chip key={k} label={`${label} ${filterThemes(k).length}`} active={filter === k} onPress={() => setFilter(k)} />
            ))}
          </Chips>
          <ThemePager key={filter} themes={filterThemes(filter)} active={active} onPick={setPreview} />
          {!!status && <T size={14} muted>{status}</T>}
          <Row title="Desfazer o último tema" subtitle="Volta às cores, ao ecrã inicial e aos widgets de antes" onPress={async () => flash((await undoReadyTheme()) ? 'Voltei ao que tinha antes.' : 'Não há tema para desfazer.')} />
        </>
      )}
      {tab === 'teclado' && <KeyboardSettings />}
      {tab === 'bloqueio' && (Ponto ? <><LockThemes onDone={flash} />{!!status && <T size={14} muted>{status}</T>}</> : <EmptyState title="Só no Android" hint="Os temas do bloqueio são desenhados pela app instalada no telefone." />)}

      {tab !== 'classico' || !Ponto ? null : <>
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

      <Sheet visible={!!preview} onClose={() => setPreview(null)} style={{ paddingHorizontal: 24, gap: 12 }}>
        {preview && (<>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Image source={preview.wallpaper} style={{ width: 96, aspectRatio: 1080 / 2340, borderRadius: 16, borderWidth: 1, borderColor: theme.line }} />
              <View style={{ flex: 1, gap: 6 }}>
                <Dot size={24}>{preview.name}</Dot>
                <T size={14} muted>{preview.note}</T>
                <T size={13}>{`${preview.mode === 'dark' ? 'Escuro' : 'Claro'}, ecrã ${preview.style}, ${preview.pages.reduce((n, p) => n + p.length, 0)} widgets em ${preview.pages.length} ${preview.pages.length > 1 ? 'páginas' : 'página'}.`}</T>
                <T size={13} muted>{`Bloqueio: ${LOCK_STYLES.find((x) => x.id === preview.lock)?.name ?? preview.lock}.`}</T>
              </View>
            </View>
            <T size={13} muted>Os seus widgets e o estilo do ecrã inicial são substituídos pelos do tema. Pode desfazer a seguir.</T>
            <Button kind="accent" label={applying ? 'A aplicar' : 'Aplicar ao início e ao bloqueio'} disabled={applying} onPress={() => applyTheme(preview, true)} />
            <Button label="Só ao ecrã inicial" disabled={applying} onPress={() => applyTheme(preview, false)} />
            <Button kind="ghost" label="Cancelar" onPress={() => setPreview(null)} />
        </>)}
    </Sheet>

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

/** Selector de separadores com linha fina e o activo em destaque. */
function Segmented<K extends string>({ value, onChange, options }: { value: K; onChange: (k: K) => void; options: [K, string][] }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', padding: 4, borderRadius: 999, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} accessibilityRole="tablist">
      {options.map(([k, label]) => (
        <Pressable key={k} onPress={() => { tap('select'); onChange(k); }} accessibilityRole="tab" accessibilityState={{ selected: value === k }}
          style={{ flex: 1, minHeight: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: value === k ? theme.invert : 'transparent' }}>
          <T size={14} weight="600" style={{ color: value === k ? theme.onInvert : theme.ink }}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Galeria dos temas prontos: um telefone grande por tema, deslizando na horizontal, com o fundo,
 * o desenho dos widgets da primeira página e a cor de destaque. Toque abre a confirmação.
 */
function ThemePager({ themes, active, onPick }: { themes: ReadyTheme[]; active: string | null; onPick: (t: ReadyTheme) => void }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const cardW = Math.min(260, width * 0.62);
  const [index, setIndex] = useState(0);
  const cur = themes[Math.min(index, themes.length - 1)];
  if (!cur) return <EmptyState title="Sem temas neste filtro" hint="Escolha outro filtro." />;
  return (
    <>
      <ScrollView horizontal snapToInterval={cardW + 16} decelerationRate="fast" showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 16, paddingHorizontal: (width - 40 - cardW) / 2 }}
        onMomentumScrollEnd={(e) => setIndex(Math.max(0, Math.min(themes.length - 1, Math.round(e.nativeEvent.contentOffset.x / (cardW + 16)))))}>
        {themes.map((t, i) => (
          <Pressable key={t.id} onPress={() => onPick(t)} accessibilityRole="button" accessibilityLabel={`Tema ${t.name}${active === t.id ? ', activo' : ''}`}
            style={({ pressed }) => ({ width: cardW, transform: [{ scale: pressed ? 0.97 : i === index ? 1 : 0.94 }], opacity: i === index ? 1 : 0.6 })}>
            <View style={{ width: cardW, aspectRatio: 9 / 19.5, borderRadius: 32, overflow: 'hidden', borderWidth: active === t.id ? 2 : StyleSheet.hairlineWidth, borderColor: active === t.id ? ACCENTS[t.accent] : theme.line }}>
              <Image source={t.wallpaper} style={StyleSheet.absoluteFill} resizeMode="cover" />
              <PhoneMock t={t} w={cardW} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENTS[cur.accent] }} />
          <Dot size={26}>{cur.name}</Dot>
        </View>
        <T size={14} muted style={{ textAlign: 'center' }}>{cur.note}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 6, paddingHorizontal: 20 }}>
          {themes.map((t, i) => <View key={t.id} style={{ width: i === index ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? theme.ink : theme.line }} />)}
        </View>
      </View>
      <Button kind="accent" label={active === cur.id ? 'Tema activo, aplicar de novo' : `Aplicar ${cur.name}`} onPress={() => onPick(cur)} />
    </>
  );
}

/** Desenho simplificado do ecrã inicial do tema: relógio, widgets em linhas finas e a barra das apps. */
function PhoneMock({ t, w }: { t: ReadyTheme; w: number }) {
  const light = t.surface === 'claro' || t.surface === 'vidro-claro';
  const fg = light ? 'rgba(17,17,17,0.85)' : 'rgba(242,242,239,0.9)';
  const box = light ? `rgba(255,255,255,${t.opacity * 0.85})` : `rgba(10,10,10,${t.opacity * 0.75})`;
  const u = w / 9;
  const first = t.pages[0] ?? [];
  return (
    <View style={{ flex: 1, padding: u * 0.6, paddingTop: u * 1.2, justifyContent: t.placement === 'baixo' ? 'flex-end' : 'flex-start' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: u * 0.3 }}>
        {first.slice(0, 6).map((x) => {
          const big = x.size === 'l', mid = x.size === 'm';
          return (
            <View key={x.id} style={{ width: big || mid ? '100%' : '48%', height: big ? u * 3.2 : u * 1.6, borderRadius: u * 0.6, backgroundColor: box, padding: u * 0.35, justifyContent: 'center' }}>
              <View style={{ width: big ? '40%' : '55%', height: u * 0.22, borderRadius: 2, backgroundColor: fg }} />
              <View style={{ width: '30%', height: u * 0.14, borderRadius: 2, backgroundColor: fg, opacity: 0.5, marginTop: u * 0.2 }} />
              {x.type === 'clock' && <View style={{ position: 'absolute', right: u * 0.5, width: u * 2, height: u * 2, borderRadius: u, borderWidth: 1.5, borderColor: ACCENTS[t.accent] }} />}
            </View>
          );
        })}
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: u * 0.8, flexDirection: 'row', justifyContent: 'center', gap: u * 0.45 }}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={{ width: u * 0.95, height: u * 0.95, borderRadius: u, backgroundColor: i === 3 ? ACCENTS[t.accent] : box }} />)}
      </View>
    </View>
  );
}

/** Temas do ecrã de bloqueio: pré-visualizações desenhadas no telefone, aplicadas num toque. */
function LockThemes({ onDone }: { onDone: (m: string) => void }) {
  const { theme } = useTheme();
  const [look, setLook] = useState<LockLook | null>(null);
  const [previews, setPreviews] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { getLockLook().then(setLook); }, []);
  const dark = look?.dark ?? true;
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const st of LOCK_STYLES) {
        const uri = await lockPreview({ style: st.id, dark, accent: theme.accent }).catch(() => null);
        if (!alive) return;
        setPreviews((p) => ({ ...p, [st.id]: uri }));
      }
    })();
    return () => { alive = false; };
  }, [dark, theme.accent]);
  const apply = async (style: LockStyle) => {
    setBusy(style);
    const next = { style, dark, accent: theme.accent };
    try { await setLockLook(next); setLook(next); onDone(`Bloqueio com o tema ${LOCK_STYLES.find((x) => x.id === style)?.name}.`); }
    catch { onDone('O Android não deixou mudar o fundo do bloqueio.'); }
    finally { setBusy(null); }
  };
  return (
    <>
      <SectionTitle>Temas do ecrã de bloqueio</SectionTitle>
      <T size={13} muted>O NOTHING desenha o fundo do bloqueio com a sua agenda, o tempo e a frase do dia, e refaz-o quando mudam. O relógio e o desbloqueio continuam a ser os do Android.</T>
      <Chips>
        <Chip label="Escuro" active={dark} onPress={() => setLook((l) => ({ ...(l ?? { style: 'semana', accent: theme.accent }), dark: true }))} />
        <Chip label="Claro" active={!dark} onPress={() => setLook((l) => ({ ...(l ?? { style: 'semana', accent: theme.accent }), dark: false }))} />
      </Chips>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {LOCK_STYLES.map((st) => {
          const on = look?.style === st.id;
          return (
            <Pressable key={st.id} onPress={() => apply(st.id)} disabled={!!busy} accessibilityRole="button" accessibilityLabel={`Bloqueio ${st.name}${on ? ', activo' : ''}`}
              style={({ pressed }) => ({ width: 124, transform: [{ scale: pressed ? 0.97 : 1 }], opacity: busy && busy !== st.id ? 0.5 : 1 })}>
              <View style={{ width: 124, aspectRatio: 9 / 19.5, borderRadius: 20, overflow: 'hidden', borderWidth: on ? 2 : StyleSheet.hairlineWidth, borderColor: on ? theme.accent : theme.line, backgroundColor: theme.card }}>
                {previews[st.id] ? <Image source={{ uri: previews[st.id]! }} style={{ width: '100%', height: '100%' }} /> : <Loading label="" />}
              </View>
              <T size={14} weight="700" style={{ marginTop: 6 }}>{busy === st.id ? 'A aplicar' : st.name}</T>
              <T size={12} muted numberOfLines={2}>{st.note}</T>
            </Pressable>
          );
        })}
      </ScrollView>
    </>
  );
}

function PontoCard() {
  const { go } = useNav();
  return (
    <Card onPress={() => go('ponto')} accessibilityLabel="Abrir os temas">
      <Dot size={22}>Temas</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>{`${TEMAS.length} estilos e ${READY_THEMES.length} fundos: cores, letras, widgets, bloqueio e teclado.`}</T>
    </Card>
  );
}

registerModule({
  id: 'ponto',
  title: 'Temas',
  glyph: 'P',
  tagline: `${TEMAS.length} estilos, ${READY_THEMES.length} fundos, editor e teclado, sem outras apps`,
  order: 11,
  screens: { index: PontoHome, teclado: KeyboardScreen, centro: CentroScreen },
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

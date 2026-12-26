import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LOCK_STYLES, getLockLook, lockPreview, setLockLook, type LockLook, type LockStyle } from '../../core/system';
import { registerModule } from '../../core/registry';
import { useNav, useRouteState } from '../../core/nav';
import { ACCENTS, useTheme } from '../../core/theme';
import { READY_THEMES, applyReadyTheme, currentReadyTheme, filterThemes, undoReadyTheme, type ReadyTheme, type ThemeFilter } from '../../core/themes';
import { load, save } from '../../core/storage';
import { Ponto } from '../../../modules/ponto';
import { isDefaultLauncher, setMono, openHomeSettings } from '../../core/launcher';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Row, Screen, SectionTitle, Sheet, Stagger, T, tap } from '../../ui/kit';
import { HairIcon } from '../../ui/icons';
import { DEFAULT_KEYBOARD, KEYBOARD_THEMES, Keyboard, applyKeyboardTheme, type KeyHeight, type KeyboardPrefs, type KeyboardTheme } from '../../../modules/ponto/keyboard';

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
  const [tab, setTab] = useRouteState<'inicio' | 'bloqueio' | 'teclado' | 'classico'>('tab', 'inicio');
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
    <Screen title="Temas" subtitle="Fundo, cores, widgets e ecrãs num só toque, sem outras apps">
      <Segmented value={tab} onChange={setTab} options={[['inicio', 'Início'], ['bloqueio', 'Bloqueio'], ['teclado', 'Teclado'], ['classico', 'Ponto']]} />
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
      {tab === 'teclado' && <KeyboardSection />}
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

const HEIGHTS: [KeyHeight, string][] = [['compacto', 'Compacto'], ['normal', 'Normal'], ['alto', 'Alto']];

/** Teclado do NOTHING: activar no Android, escolher o tema das teclas e experimentar. */
function KeyboardSection() {
  const { theme } = useTheme();
  const [prefs, setPrefs] = useState<KeyboardPrefs>(DEFAULT_KEYBOARD);
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [selected, setSelected] = useState(false);
  const [note, setNote] = useState('');
  const [trial, setTrial] = useState('');
  const check = useCallback(() => {
    try { setEnabled(!!Keyboard?.isKeyboardEnabled()); setSelected(!!Keyboard?.isKeyboardSelected()); } catch { setEnabled(false); setSelected(false); }
  }, []);
  useEffect(() => {
    load<KeyboardPrefs>('keyboard:prefs', DEFAULT_KEYBOARD).then((p) => { setPrefs({ ...DEFAULT_KEYBOARD, ...p }); setReady(true); });
    check();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => sub.remove();
  }, [check]);
  // O tema segue a cor de destaque do NOTHING: volta a enviá-lo quando a cor ou as opções mudam.
  useEffect(() => {
    if (!ready) return;
    const t = KEYBOARD_THEMES.find((x) => x.id === prefs.theme) ?? KEYBOARD_THEMES[0];
    applyKeyboardTheme(t, prefs, theme.accent);
  }, [ready, prefs, theme.accent]);
  const update = (patch: Partial<KeyboardPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next); save('keyboard:prefs', next);
    if (patch.theme) setNote(`Tema ${KEYBOARD_THEMES.find((x) => x.id === patch.theme)?.name ?? ''} escolhido. Abra um campo de texto para o ver.`);
  };
  const kb = Keyboard;
  if (!kb) return <EmptyState title="Só no Android" hint="O teclado do NOTHING funciona na app instalada num telefone Android." />;
  const state = selected ? 'Activo e escolhido' : enabled ? 'Activo, falta escolhê-lo' : 'Ainda não está activo';
  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <HairIcon id="keyboard" size={32} color={theme.ink} accent={theme.accent} play={state} />
          <View style={{ flex: 1 }}>
            <Dot size={22}>Teclado NOTHING</Dot>
            <T size={14} muted>{state}</T>
          </View>
        </View>
        {!selected && (
          <T size={14} style={{ marginTop: 12 }}>{enabled
            ? 'Toque em Escolher e seleccione NOTHING na lista de teclados.'
            : 'Definições do Android, Teclados, activar NOTHING. O Android mostra um aviso igual para todos os teclados: o NOTHING não guarda nem envia o que escreve.'}</T>
        )}
        <View style={{ gap: 8, marginTop: 14 }}>
          {!enabled && <Button kind="accent" label="Abrir definições de teclados" onPress={() => { if (!kb.openKeyboardSettings()) setNote('Não consegui abrir as definições. Abra Definições, Sistema, Teclados.'); }} />}
          {enabled && !selected && <Button kind="accent" label="Escolher o teclado" onPress={() => kb.showKeyboardPicker()} />}
          {enabled && selected && <Button kind="ghost" label="Mudar de teclado" onPress={() => kb.showKeyboardPicker()} />}
        </View>
      </Card>

      <SectionTitle>Tema das teclas</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {KEYBOARD_THEMES.map((t, i) => {
          const on = prefs.theme === t.id;
          return (
            <Stagger key={t.id} index={i}>
              <Pressable onPress={() => { tap('select'); update({ theme: t.id }); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Teclado ${t.name}${on ? ', escolhido' : ''}`}
                style={({ pressed }) => ({ width: 176, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                <View style={{ borderRadius: 20, overflow: 'hidden', borderWidth: on ? 2 : StyleSheet.hairlineWidth, borderColor: on ? theme.accent : theme.line }}>
                  <KeyboardPreview t={t} accent={t.accent ?? theme.accent} width={176} numberRow={prefs.numberRow} />
                </View>
                <T size={14} weight="700" style={{ marginTop: 6 }}>{t.name}</T>
                <T size={12} muted numberOfLines={2}>{t.note}</T>
              </Pressable>
            </Stagger>
          );
        })}
      </ScrollView>
      {!!note && <T size={14} muted>{note}</T>}

      <SectionTitle>Opções</SectionTitle>
      <T size={13} muted>Altura das teclas</T>
      <Chips>{HEIGHTS.map(([k, label]) => <Chip key={k} label={label} active={prefs.height === k} onPress={() => update({ height: k })} />)}</Chips>
      <Card>
        <Row title="Vibração ao tocar" subtitle="Segue também a definição de vibração do Android" right={<Chip label={prefs.haptic ? 'Ligada' : 'Desligada'} active={prefs.haptic} onPress={() => update({ haptic: !prefs.haptic })} />} />
        <Row title="Fila de números" subtitle="Números por cima das letras; sem ela, toque longo na primeira fila" right={<Chip label={prefs.numberRow ? 'Ligada' : 'Desligada'} active={prefs.numberRow} onPress={() => update({ numberRow: !prefs.numberRow })} />} />
      </Card>
      <T size={13} muted>Acentos: toque longo em a, e, i, o, u, c ou n. Maiúsculas: um toque na seta; dois toques seguidos fixam. Dois espaços seguidos escrevem um ponto. Toque longo no espaço muda de teclado.</T>

      <SectionTitle>Experimentar</SectionTitle>
      <Field label="Escreva aqui" value={trial} onChangeText={setTrial} placeholder="Olá, tudo bem?" helper={selected ? 'Está a usar o teclado NOTHING.' : 'Com o teclado NOTHING escolhido, aparece aqui com o tema.'} counter maxLength={140} multiline />
    </>
  );
}

/** Desenho do teclado com as cores e a forma do tema: quatro filas, Enter na cor de destaque. */
function KeyboardPreview({ t, accent, width, numberRow }: { t: KeyboardTheme; accent: string; width: number; numberRow: boolean }) {
  const pad = 6, gap = 3;
  const unit = (width - pad * 2 - gap * 9) / 10;
  const h = unit * 1.3;
  const radius = t.shape === 'quadrado' ? 2 : t.shape === 'pilula' ? h / 2 : 5;
  const outline = t.shape === 'contorno';
  const key = (k: string, w = 1, kind: 'key' | 'special' | 'enter' = 'key') => (
    <View key={k} style={{ width: unit * w + gap * (w - 1), height: h, borderRadius: radius, alignItems: 'center', justifyContent: 'center',
      backgroundColor: kind === 'enter' ? accent : outline ? 'transparent' : kind === 'special' ? t.special : t.key,
      borderWidth: outline || t.border ? StyleSheet.hairlineWidth * 2 : 0, borderColor: t.border || t.special }}>
      {kind === 'key' && w === 1 && <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: t.keyText, opacity: 0.7 }} />}
    </View>
  );
  const row = (items: React.ReactNode[], indent = 0) => <View style={{ flexDirection: 'row', gap, paddingHorizontal: indent }}>{items}</View>;
  const ten = (p: string) => Array.from({ length: 10 }, (_, i) => key(`${p}${i}`));
  return (
    <View style={{ backgroundColor: t.bg, padding: pad, gap }}>
      {numberRow && row(ten('n'))}
      {row(ten('q'))}
      {row(ten('a'))}
      {row([key('s', 1.5, 'special'), ...Array.from({ length: 7 }, (_, i) => key(`z${i}`)), key('b', 1.5, 'special')])}
      {row([key('p', 1.5, 'special'), key('c'), key('sp', 4.5), key('d'), key('e', 2, 'enter')])}
    </View>
  );
}

function PontoCard() {
  const { go } = useNav();
  return (
    <Card onPress={() => go('ponto')} accessibilityLabel="Abrir os temas">
      <Dot size={22}>Temas</Dot>
      <T size={14} muted style={{ marginTop: 6 }}>{`${READY_THEMES.length} temas prontos: fundo, cores, widgets, bloqueio e teclado.`}</T>
    </Card>
  );
}

registerModule({
  id: 'ponto',
  title: 'Temas',
  glyph: 'P',
  tagline: `${READY_THEMES.length} temas prontos, teclado e o tema Ponto, sem outras apps`,
  order: 11,
  screens: { index: PontoHome },
  HomeCard: PontoCard,
  sources: [
    { name: 'Doto', url: 'https://fonts.google.com/specimen/Doto', licence: 'SIL Open Font License 1.1' },
    { name: 'Fundos dos temas', url: 'https://github.com/ruifrcosta/Nothing_to_do_rc/blob/main/scripts/temas-fundos.py', licence: 'Originais do NOTHING, gerados por código' },
  ],
});

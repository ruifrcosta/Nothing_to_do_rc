import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Row, Screen, SectionTitle, Stagger, T, tap } from '@nothing/ui/kit';
import { HairIcon } from '@nothing/ui/icons';
import {
  DEFAULT_KEYBOARD, KEYBOARD_THEMES, Keyboard, THEME_NOTHING, THEME_SYSTEM, applyKeyboard, keyboardState, normalizeKeyboardPrefs,
  type HapticStrength, type KeyHeight, type KeyboardPrefs, type KeyboardState, type KeyboardTheme, type SoundVolume,
} from '@nothing/native/keyboard';

const PREFS_KEY = 'keyboard:prefs';
const HEIGHTS: [KeyHeight, string][] = [['minimo', 'Mínimo'], ['compacto', 'Compacto'], ['normal', 'Normal'], ['alto', 'Alto'], ['maximo', 'Máximo']];
const HAPTICS: [HapticStrength, string][] = [['leve', 'Leve'], ['media', 'Média'], ['forte', 'Forte']];
const VOLUMES: [SoundVolume, string][] = [['baixo', 'Baixo'], ['medio', 'Médio'], ['alto', 'Alto']];

/** Linha com um interruptor em forma de etiqueta (Ligado ou Desligado). */
function Toggle({ title, subtitle, value, onChange }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <Row title={title} subtitle={subtitle} right={<Chip label={value ? 'Ligado' : 'Desligado'} active={value} onPress={() => onChange(!value)} />} />;
}

/**
 * Definições do teclado do NOTHING: activar e escolher no Android, tema, disposição, escrita, extras,
 * privacidade e um campo para experimentar. Aparece em Temas, Teclado e em Definições, Teclado.
 */
export function KeyboardSettings() {
  const { theme } = useTheme();
  const [prefs, setPrefs] = useState<KeyboardPrefs>(DEFAULT_KEYBOARD);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<KeyboardState>(() => keyboardState());
  const [note, setNote] = useState('');
  const [trial, setTrial] = useState('');
  const [trialMail, setTrialMail] = useState('');
  const [trialNumber, setTrialNumber] = useState('');
  const refresh = useCallback(() => setState(keyboardState()), []);

  useEffect(() => {
    load<Partial<KeyboardPrefs>>(PREFS_KEY, DEFAULT_KEYBOARD).then((p) => { setPrefs(normalizeKeyboardPrefs(p)); setReady(true); });
    refresh();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);

  // O teclado segue a cor de destaque do NOTHING: volta a enviar as definições quando a cor ou as opções mudam.
  useEffect(() => { if (ready) applyKeyboard(prefs, theme.accent); }, [ready, prefs, theme.accent]);

  const update = (patch: Partial<KeyboardPrefs>) => {
    const next = normalizeKeyboardPrefs({ ...prefs, ...patch });
    setPrefs(next);
    save(PREFS_KEY, next);
  };

  const kb = Keyboard;
  if (!kb) return <EmptyState title="Só no Android" hint="O teclado do NOTHING funciona na app instalada num telefone Android." />;

  const status = state.selected ? 'Activo e escolhido' : state.enabled ? 'Activo, falta escolhê-lo' : 'Ainda não está activo';
  const pickTheme = (id: string, name: string) => { tap('select'); update({ theme: id }); setNote(`Tema ${name} escolhido. Abra um campo de texto para o ver.`); };
  const clearWords = () => Alert.alert('Apagar palavras aprendidas?', 'O teclado esquece as palavras novas e as sequências que aprendeu consigo. A lista de palavras portuguesas fica.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { kb.clearLearnedWords?.(); refresh(); setNote('Palavras aprendidas apagadas.'); } },
  ]);
  const clearClips = () => { kb.clearClipboardHistory?.(); refresh(); setNote('Histórico da área de transferência limpo.'); };
  const oneHanded = state.oneHanded ?? 'off';
  const setOneHanded = (m: 'off' | 'left' | 'right') => { kb.setOneHanded?.(m); refresh(); };

  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <HairIcon id="keyboard" size={32} color={theme.ink} accent={theme.accent} play={status} />
          <View style={{ flex: 1 }}>
            <Dot size={22}>Teclado NOTHING</Dot>
            <T size={14} muted>{status}</T>
          </View>
        </View>
        {!state.selected && (
          <T size={14} style={{ marginTop: 12 }}>{state.enabled
            ? 'Toque em Escolher e seleccione NOTHING na lista de teclados.'
            : 'Definições do Android, Teclados, activar NOTHING. O Android mostra o mesmo aviso para todos os teclados: o teclado do NOTHING não usa a internet e não guarda o que escreve, só as palavras novas, no telefone.'}</T>
        )}
        <View style={{ gap: 8, marginTop: 14 }}>
          {!state.enabled && <Button kind="accent" label="Abrir definições de teclados" onPress={() => { if (!kb.openKeyboardSettings()) setNote('Não consegui abrir as definições. Abra Definições, Sistema, Teclados.'); }} />}
          {state.enabled && !state.selected && <Button kind="accent" label="Escolher o teclado" onPress={() => kb.showKeyboardPicker()} />}
          {state.enabled && state.selected && <Button kind="ghost" label="Mudar de teclado" onPress={() => kb.showKeyboardPicker()} />}
        </View>
      </Card>

      <SectionTitle>Experimentar</SectionTitle>
      <Field label="Texto" value={trial} onChangeText={setTrial} placeholder="Olá, tudo bem?" helper={state.selected ? 'Está a usar o teclado NOTHING.' : 'Com o teclado NOTHING escolhido, aparece aqui.'} multiline autoCapitalize="sentences" />
      <Field label="Email" value={trialMail} onChangeText={setTrialMail} placeholder="nome@exemplo.ao" keyboardType="email-address" autoCapitalize="none" helper="Teclas @ e .com" />
      <Field label="Número" value={trialNumber} onChangeText={setTrialNumber} placeholder="923 000 000" keyboardType="phone-pad" helper="Teclado de telefone" />

      <SectionTitle>Tema</SectionTitle>
      <Chips>
        <Chip label="Segue o NOTHING" active={prefs.theme === THEME_NOTHING} onPress={() => pickTheme(THEME_NOTHING, 'do NOTHING')} />
        {state.materialYou && <Chip label="Cores do sistema" active={prefs.theme === THEME_SYSTEM} onPress={() => pickTheme(THEME_SYSTEM, 'com as cores do sistema')} />}
      </Chips>
      <T size={13} muted>Segue o NOTHING: escuro ou claro como a app, Enter na cor de destaque. Cores do sistema: as do Android 12 ou superior, tiradas do fundo do ecrã.</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {KEYBOARD_THEMES.map((t, i) => {
          const on = prefs.theme === t.id;
          return (
            <Stagger key={t.id} index={i}>
              <Pressable onPress={() => pickTheme(t.id, t.name)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Teclado ${t.name}${on ? ', escolhido' : ''}`}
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

      <SectionTitle>Disposição</SectionTitle>
      <Chips>
        <Chip label="Português" active={prefs.layout === 'pt'} onPress={() => update({ layout: 'pt' })} />
        <Chip label="Inglês" active={prefs.layout === 'en'} onPress={() => update({ layout: 'en' })} />
      </Chips>
      <T size={13} muted>Altura das teclas</T>
      <Chips>{HEIGHTS.map(([k, label]) => <Chip key={k} label={label} active={prefs.height === k} onPress={() => update({ height: k })} />)}</Chips>
      <T size={13} muted>Uma mão</T>
      <Chips>
        <Chip label="Desligado" active={oneHanded === 'off'} onPress={() => setOneHanded('off')} />
        <Chip label="Esquerda" active={oneHanded === 'left'} onPress={() => setOneHanded('left')} />
        <Chip label="Direita" active={oneHanded === 'right'} onPress={() => setOneHanded('right')} />
      </Chips>
      <Card>
        <Toggle title="Fila de números" subtitle="Números por cima das letras; sem ela, toque longo na primeira fila" value={prefs.numberRow} onChange={(v) => update({ numberRow: v })} />
        <Toggle title="Barra de ferramentas" subtitle="Por cima das sugestões: área de transferência, emojis, teclas de cursor, voz, uma mão e definições. A seta fecha-a; os três pontos voltam a abri-la" value={prefs.toolbar} onChange={(v) => update({ toolbar: v })} />
        <Toggle title="Letra matricial" subtitle="Letra de pontos no espaço e na faixa de sugestões" value={prefs.dotMatrix} onChange={(v) => update({ dotMatrix: v })} />
        <Toggle title="Balão ao tocar" subtitle="Mostra a letra por cima do dedo" value={prefs.preview} onChange={(v) => update({ preview: v })} />
        <Toggle title="Vibração" subtitle="Segue também a definição de vibração ao tocar do Android" value={prefs.haptic} onChange={(v) => update({ haptic: v })} />
        {prefs.haptic && <Chips>{HAPTICS.map(([k, label]) => <Chip key={k} label={label} active={prefs.hapticStrength === k} onPress={() => update({ hapticStrength: k })} />)}</Chips>}
        <Toggle title="Som das teclas" subtitle="Só com o telefone em modo normal, nunca em silêncio" value={prefs.sound} onChange={(v) => update({ sound: v })} />
        {prefs.sound && <Chips>{VOLUMES.map(([k, label]) => <Chip key={k} label={label} active={prefs.soundVolume === k} onPress={() => update({ soundVolume: k })} />)}</Chips>}
      </Card>

      <SectionTitle>Deslize</SectionTitle>
      <Card>
        <Toggle title="Escrever a deslizar" subtitle="Passe o dedo pelas letras sem levantar; o espaço entre palavras é posto sozinho e o apagar tira a palavra inteira" value={prefs.glide} onChange={(v) => update({ glide: v })} />
        {prefs.glide && <Toggle title="Rasto do dedo" subtitle="Linha fina que segue o dedo enquanto desliza" value={prefs.glideTrail} onChange={(v) => update({ glideTrail: v })} />}
      </Card>

      <SectionTitle>Escrita</SectionTitle>
      <Card>
        <Toggle title="Sugestões" subtitle="Faixa por cima das teclas com a palavra e a seguinte" value={prefs.suggestions} onChange={(v) => update({ suggestions: v })} />
        <Toggle title="Correcção automática" subtitle="Corrige ao escrever espaço; toque no apagar logo a seguir para desfazer" value={prefs.autoCorrect} onChange={(v) => update({ autoCorrect: v })} />
        <Toggle title="Maiúscula no início da frase" subtitle="Quando o campo o pede" value={prefs.autoCaps} onChange={(v) => update({ autoCaps: v })} />
        <Toggle title="Ponto com dois espaços" value={prefs.doubleSpace} onChange={(v) => update({ doubleSpace: v })} />
        <Toggle title="Pontuação inteligente" subtitle="Sem espaço antes de vírgula, ponto, ponto de exclamação e de interrogação; espaço depois" value={prefs.smartPunct} onChange={(v) => update({ smartPunct: v })} />
        <Toggle title="Fechar aspas e parênteses" subtitle="Escreve o par e deixa o cursor no meio" value={prefs.autoPairs} onChange={(v) => update({ autoPairs: v })} />
        <Toggle title="Emojis nas sugestões" subtitle="Para algumas palavras, como obrigado, parabéns ou café" value={prefs.emojiSuggest} onChange={(v) => update({ emojiSuggest: v })} />
        <Toggle title="Deslizar no espaço move o cursor" value={prefs.spaceCursor} onChange={(v) => update({ spaceCursor: v })} />
        <Toggle title="Deslizar no apagar apaga palavras" subtitle="Para a esquerda marca palavras; largue para apagar" value={prefs.deleteSwipe} onChange={(v) => update({ deleteSwipe: v })} />
      </Card>
      <T size={13} muted>Acentos: toque sem largar em a, e, i, o, u, c, n ou s e deslize até ao acento. Maiúsculas: um toque na seta; dois toques seguidos fixam. Toque sem largar na vírgula abre os emojis. Toque sem largar no espaço muda de teclado. Abreviaturas como vc, tb ou obg mostram a palavra inteira na faixa.</T>

      <SectionTitle>Privacidade</SectionTitle>
      <Card>
        <Toggle title="Aprender palavras novas" subtitle={`Só no telefone, nunca em palavras-passe nem quando a app pede para não aprender. ${state.learnedWords} palavras aprendidas.`} value={prefs.learn} onChange={(v) => update({ learn: v })} />
        <Toggle title="Aprender a palavra seguinte" subtitle={`Lembra as palavras que costuma escrever juntas, para as sugerir a seguir. ${state.learnedPairs ?? 0} pares aprendidos.`} value={prefs.learnPairs} onChange={(v) => update({ learnPairs: v })} />
        <Row title="Apagar palavras aprendidas" subtitle="Esquece o que o teclado aprendeu consigo, palavras e pares" onPress={clearWords} />
        <Toggle title="Histórico da área de transferência" subtitle="Guarda os textos copiados na última hora, só em memória; nunca palavras-passe" value={prefs.clipboard} onChange={(v) => update({ clipboard: v })} />
        {prefs.clipboard && <Row title="Limpar o histórico" subtitle={`${state.clips} textos guardados`} onPress={clearClips} />}
      </Card>
      <T size={13} muted>O teclado não tem acesso à internet e não regista o que escreve. As palavras aprendidas ficam num ficheiro privado da app, fora das cópias de segurança. A lista de palavras portuguesas vem do projecto FrequencyWords (CC BY-SA 4.0).</T>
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

/** Ecrã próprio, aberto pelo botão de definições do teclado (nothingapp://m/ponto/teclado). */
export function KeyboardScreen() {
  return <Screen title="Teclado"><KeyboardSettings /></Screen>;
}

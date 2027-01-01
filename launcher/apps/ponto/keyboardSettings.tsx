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
import { tLauncher } from '../../i18n';

const PREFS_KEY = 'keyboard:prefs';
const HEIGHTS = (): [KeyHeight, string][] => ([['minimo', tLauncher('teclado.minimo')], ['compacto', tLauncher('teclado.compacto')], ['normal', tLauncher('teclado.normal')], ['alto', tLauncher('teclado.alto')], ['maximo', tLauncher('teclado.maximo')]]);
const HAPTICS = (): [HapticStrength, string][] => ([['leve', tLauncher('teclado.leve')], ['media', tLauncher('teclado.media')], ['forte', tLauncher('teclado.forte')]]);
const VOLUMES = (): [SoundVolume, string][] => ([['baixo', tLauncher('teclado.baixo')], ['medio', tLauncher('teclado.medio')], ['alto', tLauncher('teclado.alto')]]);

/** Linha com um interruptor em forma de etiqueta (Ligado ou Desligado). */
function Toggle({ title, subtitle, value, onChange }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <Row title={title} subtitle={subtitle} right={<Chip label={value ? tLauncher('teclado.ligado') : tLauncher('teclado.desligado')} active={value} onPress={() => onChange(!value)} />} />;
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
  if (!kb) return <EmptyState title={tLauncher('teclado.so_android')} hint={tLauncher('teclado.teclado_nothing_funciona_app')} />;

  const status = state.selected ? tLauncher('teclado.activo_escolhido') : state.enabled ? tLauncher('teclado.activo_falta_escolhe_lo') : tLauncher('teclado.ainda_nao_esta_activo');
  const pickTheme = (id: string, name: string) => { tap('select'); update({ theme: id }); setNote(tLauncher('teclado.tema_escolhido_abra_campo', { name })); };
  const clearWords = () => Alert.alert(tLauncher('teclado.apagar_palavras_aprendidas_2'), tLauncher('teclado.teclado_esquece_palavras_novas'), [
    { text: tLauncher('teclado.cancelar'), style: 'cancel' },
    { text: tLauncher('teclado.apagar'), style: 'destructive', onPress: () => { kb.clearLearnedWords?.(); refresh(); setNote(tLauncher('teclado.palavras_aprendidas_apagadas')); } },
  ]);
  const clearClips = () => { kb.clearClipboardHistory?.(); refresh(); setNote(tLauncher('teclado.historico_area_transferencia_limpo')); };
  const oneHanded = state.oneHanded ?? 'off';
  const setOneHanded = (m: 'off' | 'left' | 'right') => { kb.setOneHanded?.(m); refresh(); };

  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <HairIcon id="keyboard" size={32} color={theme.ink} accent={theme.accent} play={status} />
          <View style={{ flex: 1 }}>
            <Dot size={22}>{tLauncher('teclado.teclado_nothing')}</Dot>
            <T size={14} muted>{status}</T>
          </View>
        </View>
        {!state.selected && (
          <T size={14} style={{ marginTop: 12 }}>{state.enabled
            ? tLauncher('teclado.toque_escolher_seleccione_nothing')
            : tLauncher('teclado.definicoes_android_teclados_activar')}</T>
        )}
        <View style={{ gap: 8, marginTop: 14 }}>
          {!state.enabled && <Button kind="accent" label={tLauncher('teclado.abrir_definicoes_teclados')} onPress={() => { if (!kb.openKeyboardSettings()) setNote(tLauncher('teclado.nao_consegui_abrir_definicoes')); }} />}
          {state.enabled && !state.selected && <Button kind="accent" label={tLauncher('teclado.escolher_teclado')} onPress={() => kb.showKeyboardPicker()} />}
          {state.enabled && state.selected && <Button kind="ghost" label={tLauncher('teclado.mudar_teclado')} onPress={() => kb.showKeyboardPicker()} />}
        </View>
      </Card>

      <SectionTitle>{tLauncher('teclado.experimentar')}</SectionTitle>
      <Field label={tLauncher('teclado.texto')} value={trial} onChangeText={setTrial} placeholder={tLauncher('teclado.ola_tudo_bem')} helper={state.selected ? tLauncher('teclado.esta_usar_teclado_nothing') : tLauncher('teclado.teclado_nothing_escolhido_aparece')} multiline autoCapitalize="sentences" />
      <Field label={tLauncher('teclado.email')} value={trialMail} onChangeText={setTrialMail} placeholder="nome@exemplo.ao" keyboardType="email-address" autoCapitalize="none" helper={tLauncher('teclado.teclas')} />
      <Field label={tLauncher('teclado.numero')} value={trialNumber} onChangeText={setTrialNumber} placeholder="923 000 000" keyboardType="phone-pad" helper={tLauncher('teclado.teclado_telefone')} />

      <SectionTitle>{tLauncher('teclado.tema')}</SectionTitle>
      <Chips>
        <Chip label={tLauncher('teclado.segue_nothing')} active={prefs.theme === THEME_NOTHING} onPress={() => pickTheme(THEME_NOTHING, tLauncher('teclado.nothing'))} />
        {state.materialYou && <Chip label={tLauncher('teclado.cores_sistema')} active={prefs.theme === THEME_SYSTEM} onPress={() => pickTheme(THEME_SYSTEM, tLauncher('teclado.cores_sistema_2'))} />}
      </Chips>
      <T size={13} muted>{tLauncher('teclado.segue_nothing_escuro_ou')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {KEYBOARD_THEMES.map((t, i) => {
          const on = prefs.theme === t.id;
          return (
            <Stagger key={t.id} index={i}>
              <Pressable onPress={() => pickTheme(t.id, t.name)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={tLauncher('teclado.teclado', { tName: t.name, v: on ? tLauncher('teclado.escolhido') : '' })}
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

      <SectionTitle>{tLauncher('teclado.disposicao')}</SectionTitle>
      <Chips>
        <Chip label={tLauncher('teclado.portugues')} active={prefs.layout === 'pt'} onPress={() => update({ layout: 'pt' })} />
        <Chip label={tLauncher('teclado.ingles')} active={prefs.layout === 'en'} onPress={() => update({ layout: 'en' })} />
      </Chips>
      <T size={13} muted>{tLauncher('teclado.altura_teclas')}</T>
      <Chips>{HEIGHTS().map(([k, label]) => <Chip key={k} label={label} active={prefs.height === k} onPress={() => update({ height: k })} />)}</Chips>
      <T size={13} muted>{tLauncher('teclado.mao')}</T>
      <Chips>
        <Chip label={tLauncher('teclado.desligado')} active={oneHanded === 'off'} onPress={() => setOneHanded('off')} />
        <Chip label={tLauncher('teclado.esquerda')} active={oneHanded === 'left'} onPress={() => setOneHanded('left')} />
        <Chip label={tLauncher('teclado.direita')} active={oneHanded === 'right'} onPress={() => setOneHanded('right')} />
      </Chips>
      <Card>
        <Toggle title={tLauncher('teclado.fila_numeros')} subtitle={tLauncher('teclado.numeros_cima_letras_sem')} value={prefs.numberRow} onChange={(v) => update({ numberRow: v })} />
        <Toggle title={tLauncher('teclado.barra_ferramentas')} subtitle={tLauncher('teclado.cima_sugestoes_area_transferencia')} value={prefs.toolbar} onChange={(v) => update({ toolbar: v })} />
        <Toggle title={tLauncher('teclado.letra_matricial')} subtitle={tLauncher('teclado.letra_pontos_espaco_faixa')} value={prefs.dotMatrix} onChange={(v) => update({ dotMatrix: v })} />
        <Toggle title={tLauncher('teclado.balao_ao_tocar')} subtitle={tLauncher('teclado.mostra_letra_cima_dedo')} value={prefs.preview} onChange={(v) => update({ preview: v })} />
        <Toggle title={tLauncher('teclado.vibracao')} subtitle={tLauncher('teclado.segue_tambem_definicao_vibracao')} value={prefs.haptic} onChange={(v) => update({ haptic: v })} />
        {prefs.haptic && <Chips>{HAPTICS().map(([k, label]) => <Chip key={k} label={label} active={prefs.hapticStrength === k} onPress={() => update({ hapticStrength: k })} />)}</Chips>}
        <Toggle title={tLauncher('teclado.som_teclas')} subtitle={tLauncher('teclado.so_telefone_modo_normal')} value={prefs.sound} onChange={(v) => update({ sound: v })} />
        {prefs.sound && <Chips>{VOLUMES().map(([k, label]) => <Chip key={k} label={label} active={prefs.soundVolume === k} onPress={() => update({ soundVolume: k })} />)}</Chips>}
      </Card>

      <SectionTitle>{tLauncher('teclado.deslize')}</SectionTitle>
      <Card>
        <Toggle title={tLauncher('teclado.escrever_deslizar')} subtitle={tLauncher('teclado.passe_dedo_pelas_letras')} value={prefs.glide} onChange={(v) => update({ glide: v })} />
        {prefs.glide && <Toggle title={tLauncher('teclado.rasto_dedo')} subtitle={tLauncher('teclado.linha_fina_segue_dedo')} value={prefs.glideTrail} onChange={(v) => update({ glideTrail: v })} />}
      </Card>

      <SectionTitle>{tLauncher('teclado.escrita')}</SectionTitle>
      <Card>
        <Toggle title={tLauncher('teclado.sugestoes')} subtitle={tLauncher('teclado.faixa_cima_teclas_palavra')} value={prefs.suggestions} onChange={(v) => update({ suggestions: v })} />
        <Toggle title={tLauncher('teclado.correccao_automatica')} subtitle={tLauncher('teclado.corrige_ao_escrever_espaco')} value={prefs.autoCorrect} onChange={(v) => update({ autoCorrect: v })} />
        <Toggle title={tLauncher('teclado.maiuscula_inicio_frase')} subtitle={tLauncher('teclado.quando_campo_pede')} value={prefs.autoCaps} onChange={(v) => update({ autoCaps: v })} />
        <Toggle title={tLauncher('teclado.ponto_dois_espacos')} value={prefs.doubleSpace} onChange={(v) => update({ doubleSpace: v })} />
        <Toggle title={tLauncher('teclado.pontuacao_inteligente')} subtitle={tLauncher('teclado.sem_espaco_antes_virgula')} value={prefs.smartPunct} onChange={(v) => update({ smartPunct: v })} />
        <Toggle title={tLauncher('teclado.fechar_aspas_parenteses')} subtitle={tLauncher('teclado.escreve_par_deixa_cursor')} value={prefs.autoPairs} onChange={(v) => update({ autoPairs: v })} />
        <Toggle title={tLauncher('teclado.emojis_nas_sugestoes')} subtitle={tLauncher('teclado.algumas_palavras_como_obrigado')} value={prefs.emojiSuggest} onChange={(v) => update({ emojiSuggest: v })} />
        <Toggle title={tLauncher('teclado.deslizar_espaco_move_cursor')} value={prefs.spaceCursor} onChange={(v) => update({ spaceCursor: v })} />
        <Toggle title={tLauncher('teclado.deslizar_apagar_apaga_palavras')} subtitle={tLauncher('teclado.esquerda_marca_palavras_largue')} value={prefs.deleteSwipe} onChange={(v) => update({ deleteSwipe: v })} />
      </Card>
      <T size={13} muted>{tLauncher('teclado.acentos_toque_sem_largar')}</T>

      <SectionTitle>{tLauncher('teclado.privacidade')}</SectionTitle>
      <Card>
        <Toggle title={tLauncher('teclado.aprender_palavras_novas')} subtitle={tLauncher('teclado.so_telefone_nunca_palavras', { learnedWords: state.learnedWords })} value={prefs.learn} onChange={(v) => update({ learn: v })} />
        <Toggle title={tLauncher('teclado.aprender_palavra_seguinte')} subtitle={tLauncher('teclado.lembra_palavras_costuma_escrever', { v: state.learnedPairs ?? 0 })} value={prefs.learnPairs} onChange={(v) => update({ learnPairs: v })} />
        <Row title={tLauncher('teclado.apagar_palavras_aprendidas')} subtitle={tLauncher('teclado.esquece_teclado_aprendeu_consigo')} onPress={clearWords} />
        <Toggle title={tLauncher('teclado.historico_area_transferencia')} subtitle={tLauncher('teclado.guarda_textos_copiados_ultima')} value={prefs.clipboard} onChange={(v) => update({ clipboard: v })} />
        {prefs.clipboard && <Row title={tLauncher('teclado.limpar_historico')} subtitle={tLauncher('teclado.textos_guardados', { clips: state.clips })} onPress={clearClips} />}
      </Card>
      <T size={13} muted>{tLauncher('teclado.teclado_nao_tem_acesso')}</T>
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
  return <Screen title={tLauncher('teclado.teclado_2')}><KeyboardSettings /></Screen>;
}

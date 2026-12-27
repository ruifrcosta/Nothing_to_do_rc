import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { fold } from '@nothing/core/launcher';
import { Ponto, type SoundInfo } from '@nothing/native';
import { Button, Card, Chip, Chips, Dot, EmptyState, ErrorState, Row, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';

/*
 * Centro de som do NOTHING: equalizador por bandas, reforço de graves, som envolvente e reforço de volume,
 * com os efeitos oficiais do Android (android.media.audiofx). Corre no telefone, sem rede.
 * As predefinições estão em decibéis para cinco frequências e adaptam-se às bandas de cada telefone.
 */

type Preset = { id: string; name: string; db: [number, number, number, number, number]; bass?: number; virt?: number };
const REF_HZ = [60, 230, 910, 3600, 14000];
export const SOUND_PRESETS: Preset[] = [
  { id: 'normal', name: 'Normal', db: [0, 0, 0, 0, 0], bass: 0, virt: 0 },
  { id: 'graves', name: 'Graves', db: [6, 4, 0, 0, 1], bass: 500 },
  { id: 'voz', name: 'Voz', db: [-2, 0, 4, 3, 0] },
  { id: 'agudos', name: 'Agudos', db: [0, 0, 0, 4, 6] },
  { id: 'kizomba', name: 'Kizomba', db: [5, 3, 0, 1, 2], bass: 400 },
  { id: 'rock', name: 'Rock', db: [4, 2, -1, 2, 4] },
  { id: 'pop', name: 'Pop', db: [-1, 2, 4, 2, -1] },
  { id: 'classica', name: 'Clássica', db: [3, 1, 0, 2, 3] },
  { id: 'noite', name: 'Noite', db: [-2, -1, 1, 0, -3], virt: 300 },
  { id: 'filmes', name: 'Filmes', db: [4, 1, 1, 2, 3], virt: 600, bass: 300 },
];

/** dB da predefinição na frequência pedida, por interpolação em escala logarítmica. */
function gainAt(p: Preset, hz: number) {
  const x = Math.log10(Math.max(20, hz));
  const xs = REF_HZ.map((f) => Math.log10(f));
  if (x <= xs[0]) return p.db[0];
  if (x >= xs[xs.length - 1]) return p.db[p.db.length - 1];
  for (let i = 0; i < xs.length - 1; i++) {
    if (x >= xs[i] && x <= xs[i + 1]) return p.db[i] + ((x - xs[i]) / (xs[i + 1] - xs[i])) * (p.db[i + 1] - p.db[i]);
  }
  return 0;
}

/** Aplica uma predefinição (também usado pelo FDAIE). Devolve o nome aplicado, ou null. */
export function applySoundPreset(query: string): string | null {
  if (!Ponto) return null;
  const p = SOUND_PRESETS.find((x) => x.id === fold(query) || fold(x.name) === fold(query) || fold(x.name).startsWith(fold(query)));
  if (!p) return null;
  try {
    Ponto.soundEnable(true);
    const info = Ponto.soundInfo();
    for (const b of info.bands) Ponto.soundBand(b.index, Math.round(Math.max(info.min, Math.min(info.max, gainAt(p, b.hz) * 100))));
    if (info.bassSupported) Ponto.soundBass(p.bass ?? 0);
    if (info.virtualizerSupported) Ponto.soundVirtualizer(p.virt ?? 0);
    save('sound:preset', p.id);
    return p.name;
  } catch { return null; }
}

/** Nomes das predefinições do Android (vêm em inglês): só as conhecidas aparecem, em português. */
const SYSTEM_NAMES: Record<string, string> = {
  normal: 'Normal', classical: 'Clássica', dance: 'Dança', flat: 'Plano', folk: 'Folclore', 'heavy metal': 'Metal pesado',
  'hip hop': 'Hip-hop', jazz: 'Jazz', pop: 'Pop', rock: 'Rock', latin: 'Latina', 'bass boost': 'Mais graves', 'treble boost': 'Mais agudos', vocal: 'Voz', acoustic: 'Acústica',
};
const systemName = (n: string) => SYSTEM_NAMES[fold(n).trim()] ?? null;

const fmtHz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1).replace('.', ',')} kHz` : `${hz} Hz`);
const fmtDb = (mb: number) => `${mb > 0 ? '+' : ''}${(mb / 100).toFixed(1).replace('.', ',')} dB`;

/** Barra deslizante feita com PanResponder (não há biblioteca de sliders instalada). */
function Slider({ label, value, min, max, step = 1, format, onChange, onDone, disabled }: {
  label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string;
  onChange: (v: number) => void; onDone?: (v: number) => void; disabled?: boolean;
}) {
  const { theme } = useTheme();
  const [w, setW] = useState(1);
  const start = useRef(0);
  const last = useRef(value);
  const cb = useRef({ onChange, onDone });
  cb.current = { onChange, onDone };
  const range = Math.max(1, max - min);
  const toValue = useCallback((x: number) => {
    const r = Math.max(0, Math.min(1, x / Math.max(1, w)));
    return Math.round((min + r * range) / step) * step;
  }, [w, min, range, step]);
  const pr = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onMoveShouldSetPanResponder: () => !disabled,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { start.current = e.nativeEvent.locationX; last.current = toValue(start.current); cb.current.onChange(last.current); },
    onPanResponderMove: (_, g) => { const v = toValue(start.current + g.dx); if (v !== last.current) { last.current = v; cb.current.onChange(v); } },
    onPanResponderRelease: () => { tap('select'); cb.current.onDone?.(last.current); },
  }), [toValue, disabled]);
  const ratio = (value - min) / range;
  const zero = min < 0 && max > 0 ? (0 - min) / range : 0;
  const fillLeft = Math.min(ratio, zero), fillWidth = Math.abs(ratio - zero);
  const bump = (d: number) => { const v = Math.max(min, Math.min(max, value + d)); onChange(v); onDone?.(v); };
  return (
    <View style={{ gap: 6, opacity: disabled ? 0.4 : 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={14}>{label}</T>
        <T size={14} muted>{format(value)}</T>
      </View>
      <View
        {...pr.panHandlers}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => bump(e.nativeEvent.actionName === 'increment' ? Math.max(step, range / 20) : -Math.max(step, range / 20))}
        style={{ height: 44, justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: theme.line }}>
          <View style={{ position: 'absolute', left: fillLeft * w, width: fillWidth * w, height: 4, borderRadius: 2, backgroundColor: theme.accent }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, Math.min(w - 22, ratio * w - 11)), width: 22, height: 22, borderRadius: 11, backgroundColor: theme.ink, borderWidth: 3, borderColor: theme.bg }} />
      </View>
    </View>
  );
}

function SoundHome() {
  const { theme } = useTheme();
  const [info, setInfo] = useState<SoundInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  const read = useCallback(() => {
    if (!Ponto) return;
    try { setInfo(Ponto.soundInfo()); setError(null); } catch { setError('Não consegui ler os efeitos de som deste telefone.'); }
  }, []);
  useEffect(() => { read(); load<string | null>('sound:preset', null).then(setPreset); }, [read]);

  if (!Ponto) return <Screen title="Centro de som"><EmptyState title="Só na app instalada no Android" hint="O equalizador usa os efeitos de som do próprio Android." /></Screen>;
  if (error) return <Screen title="Centro de som"><ErrorState message={error} onRetry={read} /></Screen>;
  if (!info) return <Screen title="Centro de som"><T muted>A ler os efeitos de som.</T></Screen>;
  if (!info.available) {
    return (
      <Screen title="Centro de som">
        <ErrorState message="Este telefone não deixa outras apps usarem o equalizador na saída geral. Use o equalizador do fabricante, nas definições de som do Android." onRetry={read}>
          <Button kind="ghost" label="Abrir definições de som" onPress={() => Ponto?.openPanel('volume')} />
        </ErrorState>
      </Screen>
    );
  }

  const setBandLocal = (index: number, level: number) => setInfo((s) => (s ? { ...s, bands: s.bands.map((b) => (b.index === index ? { ...b, level } : b)) } : s));
  const toggle = () => { Ponto?.soundEnable(!info.enabled); read(); };
  const pick = (p: Preset) => { const n = applySoundPreset(p.id); if (n) { setPreset(p.id); read(); } };

  return (
    <Screen title="Centro de som" subtitle="Equalizador e efeitos do Android, para todo o telefone">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Dot size={28}>{info.enabled ? 'Ligado' : 'Desligado'}</Dot>
            <T size={14} muted>{info.enabled ? `Predefinição: ${SOUND_PRESETS.find((p) => p.id === preset)?.name ?? 'personalizada'}` : 'Ligue para aplicar o equalizador ao som do telefone.'}</T>
          </View>
          <Button kind={info.enabled ? 'ghost' : 'accent'} label={info.enabled ? 'Desligar' : 'Ligar'} onPress={toggle} />
        </View>
      </Card>

      <SectionTitle>Predefinições</SectionTitle>
      <Chips>
        {SOUND_PRESETS.map((p) => <Chip key={p.id} label={p.name} active={info.enabled && preset === p.id} onPress={() => pick(p)} />)}
      </Chips>

      <SectionTitle>Equalizador</SectionTitle>
      <View style={{ gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, paddingTop: 10 }}>
        {info.bands.length === 0 && <T muted size={14}>Este telefone não tem equalizador por bandas.</T>}
        {info.bands.map((b) => (
          <Slider key={b.index} label={fmtHz(b.hz)} value={b.level} min={info.min} max={info.max} step={50} format={fmtDb} disabled={!info.enabled}
            onChange={(v) => { setBandLocal(b.index, v); Ponto?.soundBand(b.index, v); }}
            onDone={() => { setPreset(null); save('sound:preset', null); }} />
        ))}
      </View>

      <SectionTitle>Efeitos</SectionTitle>
      <View style={{ gap: 10 }}>
        {info.bassSupported && (
          <Slider label="Reforço de graves" value={info.bass} min={0} max={1000} step={10} format={(v) => `${Math.round(v / 10)}%`} disabled={!info.enabled}
            onChange={(v) => { setInfo({ ...info, bass: v }); Ponto?.soundBass(v); }} />
        )}
        {info.virtualizerSupported && (
          <Slider label="Som envolvente" value={info.virtualizer} min={0} max={1000} step={10} format={(v) => `${Math.round(v / 10)}%`} disabled={!info.enabled}
            onChange={(v) => { setInfo({ ...info, virtualizer: v }); Ponto?.soundVirtualizer(v); }} />
        )}
        {info.loudnessSupported && (
          <Slider label="Reforço de volume" value={info.loudness} min={0} max={1500} step={50} format={(v) => `+${(v / 100).toFixed(1).replace('.', ',')} dB`} disabled={!info.enabled}
            onChange={(v) => { setInfo({ ...info, loudness: v }); Ponto?.soundLoudness(v); }} />
        )}
        {!info.bassSupported && !info.virtualizerSupported && !info.loudnessSupported && <T muted size={14}>Este telefone não tem efeitos extra além do equalizador.</T>}
      </View>

      {info.systemPresets.some((n) => systemName(n)) && (
        <>
          <SectionTitle>Predefinições do telefone</SectionTitle>
          <Chips>
            {info.systemPresets.map((name, i) => {
              const pt = systemName(name);
              return pt ? <Chip key={`${i}-${name}`} label={pt} onPress={() => { Ponto?.soundEnable(true); Ponto?.soundSystemPreset(i); setPreset(null); save('sound:preset', null); read(); }} /> : null;
            })}
          </Chips>
        </>
      )}

      <Card style={{ padding: 0, paddingHorizontal: 20 }}>
        <Row title="Repor tudo" subtitle="Põe o equalizador e os efeitos a zero e desliga o centro de som." onPress={() => { Ponto?.soundReset(); setPreset(null); save('sound:preset', null); read(); }} />
        <Row title="Volume e sons do Android" subtitle="Abre o painel de volume do sistema." onPress={() => Ponto?.openPanel('volume')} />
      </Card>
      <T size={13} muted>Alguns telefones só aplicam efeitos à música de certas apps, ou têm o seu próprio equalizador que se sobrepõe a este. Reforço de volume alto pode distorcer: suba aos poucos.</T>
    </Screen>
  );
}

registerModule({
  id: 'sound',
  title: 'Centro de som',
  glyph: 'S',
  tagline: 'Equalizador, graves, som envolvente e reforço de volume',
  order: 40,
  screens: { index: SoundHome },
  search: async (q) => (/(som|equali|graves|volume|audio)/.test(fold(q)) ? [{ id: 'sound', moduleId: 'sound', title: 'Centro de som', subtitle: 'Equalizador e efeitos', screen: 'index' }] : []),
  sources: [{ name: 'Efeitos de som do Android (android.media.audiofx)', url: 'https://developer.android.com/reference/android/media/audiofx/package-summary', licence: 'Apache 2.0 (Android)' }],
});

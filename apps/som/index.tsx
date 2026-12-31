import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { fold } from '@nothing/core/launcher';
import { Ponto, type SoundInfo } from '@nothing/native';
import { Button, Card, Chip, Chips, Dot, ErrorState, Loading, Row, Screen, SectionTitle, T, tap, Slider as UiSlider } from '@nothing/ui/componentes';
import { SOUND_PRESETS, applySoundPreset, type Preset } from './presets';
import './tools';
import { SoNaApp } from '@nothing/services/ui-apps/estados';

export { SOUND_PRESETS, applySoundPreset } from './presets';

/*
 * Centro de som do NOTHING: equalizador por bandas, reforço de graves, som envolvente e reforço de volume,
 * com os efeitos oficiais do Android (android.media.audiofx). Corre no telefone, sem rede.
 * As predefinições estão em decibéis para cinco frequências e adaptam-se às bandas de cada telefone.
 */

/** Nomes das predefinições do Android (vêm em inglês): só as conhecidas aparecem, em português. */
const SYSTEM_NAMES: Record<string, string> = {
  normal: 'Normal', classical: 'Clássica', dance: 'Dança', flat: 'Plano', folk: 'Folclore', 'heavy metal': 'Metal pesado',
  'hip hop': 'Hip-hop', jazz: 'Jazz', pop: 'Pop', rock: 'Rock', latin: 'Latina', 'bass boost': 'Mais graves', 'treble boost': 'Mais agudos', vocal: 'Voz', acoustic: 'Acústica',
};
const systemName = (n: string) => SYSTEM_NAMES[fold(n).trim()] ?? null;

const fmtHz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1).replace('.', ',')} kHz` : `${hz} Hz`);
const fmtDb = (mb: number) => `${mb > 0 ? '+' : ''}${(mb / 100).toFixed(1).replace('.', ',')} dB`;

/** Barra deslizante com nome e valor: a do sistema de desenho, com a parte cheia a partir do zero nos dB. */
function Slider({ label, value, min, max, step = 1, format, onChange, onDone, disabled }: {
  label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string;
  onChange: (v: number) => void; onDone?: (v: number) => void; disabled?: boolean;
}) {
  return <UiSlider heading label={label} value={value} min={min} max={max} step={step} format={format} onChange={onChange} onCommit={onDone} disabled={disabled} origin={min < 0 && max > 0 ? 0 : undefined} />;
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

  if (!Ponto) return <Screen title="Centro de som"><SoNaApp hint="O equalizador usa os efeitos de som do próprio Android." /></Screen>;
  if (error) return <Screen title="Centro de som"><ErrorState message={error} onRetry={read} /></Screen>;
  if (!info) return <Screen title="Centro de som"><Loading label="A ler os efeitos de som" /></Screen>;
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
      <View style={{ gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line, paddingTop: 12 }}>
        {info.bands.length === 0 && <T muted size={14}>Este telefone não tem equalizador por bandas.</T>}
        {info.bands.map((b) => (
          <Slider key={b.index} label={fmtHz(b.hz)} value={b.level} min={info.min} max={info.max} step={50} format={fmtDb} disabled={!info.enabled}
            onChange={(v) => { setBandLocal(b.index, v); Ponto?.soundBand(b.index, v); }}
            onDone={() => { setPreset(null); save('sound:preset', null); }} />
        ))}
      </View>

      <SectionTitle>Efeitos</SectionTitle>
      <View style={{ gap: 12 }}>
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

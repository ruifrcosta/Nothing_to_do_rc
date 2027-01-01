import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { registerModule } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { load, save } from '@nothing/core/storage';
import { fold } from '@nothing/core/launcher';
import { Ponto, type SoundInfo } from '@nothing/native';
import { Button, Card, Chip, Chips, Dot, ErrorState, ESPACO, Field, Loading, Row, Screen, SectionTitle, Sheet, T, TOQUE, alerta, aviso, tap, Slider as UiSlider } from '@nothing/ui/componentes';
import { newId } from '@nothing/core/schema';
import { REF_HZ, SOUND_PRESETS, applySoundPreset, type Preset } from './presets';
import { curva, guardarPerfil, limparPerfis, niveisPara, nomePerfil, riscoDistorcao, type Banda, type Perfil } from './logica';

export const PERFIS_KEY = 'sound:profiles';
import './tools';
import { SoNaApp } from '@nothing/services/ui-apps/estados';

export { SOUND_PRESETS, applySoundPreset } from './presets';

/*
 * Centro de som do FDAIE: equalizador por bandas, reforço de graves, som envolvente e reforço de volume,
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

/** Curva do equalizador em pontos: uma coluna por frequência, de 20 Hz a 20 kHz, com a linha do zero. */
function Curva({ values, zero, on, label }: { values: number[]; zero: number; on: boolean; label: string }) {
  const { theme } = useTheme();
  const H = 96, dot = 6;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <View style={{ height: H + dot }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: (1 - zero) * H + dot / 2, height: StyleSheet.hairlineWidth, backgroundColor: theme.line }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', height: H + dot }}>
          {values.map((v, i) => (
            <View key={i} style={{ width: dot, height: H + dot }}>
              <View style={{ position: 'absolute', top: (1 - v) * H, width: dot, height: dot, borderRadius: dot / 2, backgroundColor: on ? theme.accent : theme.muted }} />
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: ESPACO.xs }}>
        {['20 Hz', '200 Hz', '2 kHz', '20 kHz'].map((t) => <T key={t} size="legenda" muted>{t}</T>)}
      </View>
    </View>
  );
}

const presetBands = (p: Preset): Banda[] => REF_HZ.map((hz, i) => ({ index: i, hz, level: p.db[i] * 100 }));

/** Na pré-visualização web e nas apps sem o módulo nativo: o que é o Centro de som e como ficam as predefinições. */
function SoundPreview() {
  const [pick, setPick] = useState(SOUND_PRESETS[1]);
  return (
    <Screen title="Centro de som" subtitle="Equalizador e efeitos do Android, para todo o telefone">
      <SoNaApp hint="O equalizador usa os efeitos de som do próprio Android. Aqui pode ver como fica cada predefinição." />
      <SectionTitle>Predefinições</SectionTitle>
      <Chips>{SOUND_PRESETS.map((p) => <Chip key={p.id} label={p.name} active={pick.id === p.id} onPress={() => setPick(p)} />)}</Chips>
      <Card>
        <Curva values={curva(presetBands(pick), -1200, 1200)} zero={0.5} on label={`Curva da predefinição ${pick.name}`} />
      </Card>
    </Screen>
  );
}

function SoundHome() {
  const [info, setInfo] = useState<SoundInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [naming, setNaming] = useState(false);
  const [nome, setNome] = useState('');
  const [comparing, setComparing] = useState(false);
  const read = useCallback(() => {
    if (!Ponto) return;
    try { setInfo(Ponto.soundInfo()); setError(null); } catch { setError('Não consegui ler os efeitos de som deste telefone.'); }
  }, []);
  useEffect(() => {
    read();
    load<string | null>('sound:preset', null).then(setPreset);
    load<unknown>(PERFIS_KEY, []).then((v) => setPerfis(limparPerfis(v))).catch(() => {});
  }, [read]);
  const values = useMemo(() => (info ? curva(info.bands, info.min, info.max) : []), [info]);

  if (!Ponto) return <SoundPreview />;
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

  const custom = () => { setPreset(null); save('sound:preset', null); };
  const setBandLocal = (index: number, level: number) => setInfo((s) => (s ? { ...s, bands: s.bands.map((b) => (b.index === index ? { ...b, level } : b)) } : s));
  const toggle = () => { Ponto?.soundEnable(!info.enabled); read(); };
  const pick = (p: Preset) => { const n = applySoundPreset(p.id); if (n) { setPreset(p.id); read(); } };
  const risco = riscoDistorcao(info.bands, info.loudnessSupported ? info.loudness : 0, info.bassSupported ? info.bass : 0);
  const zero = Math.max(0, Math.min(1, -info.min / Math.max(1, info.max - info.min)));

  /** Manter premido: ouve sem efeitos; ao largar, volta ao que estava. */
  const compareStart = () => { if (!info.enabled) return; setComparing(true); tap('select'); try { Ponto?.soundEnable(false); } catch {} };
  const compareEnd = () => { if (!comparing) return; setComparing(false); try { Ponto?.soundEnable(true); } catch {} };

  const applyPerfil = (p: Perfil) => {
    try {
      Ponto?.soundEnable(true);
      for (const n of niveisPara(p.points, info.bands, info.min, info.max)) Ponto?.soundBand(n.index, n.level);
      if (info.bassSupported) Ponto?.soundBass(p.bass);
      if (info.virtualizerSupported) Ponto?.soundVirtualizer(p.virt);
      if (info.loudnessSupported) Ponto?.soundLoudness(p.loud);
      setPreset(null); save('sound:preset', null); read(); tap('success');
    } catch { aviso('Não foi possível aplicar o perfil.'); }
  };
  const savePerfil = () => {
    const n = nomePerfil(nome);
    if (!n) return;
    const next = guardarPerfil(perfis, n, info, newId());
    setPerfis(next); save(PERFIS_KEY, next); setNaming(false); setNome(''); aviso(`Perfil ${n} guardado`);
  };
  const removePerfil = (p: Perfil) => alerta(`Apagar o perfil ${p.name}?`, 'O som actual não muda.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: () => { const next = perfis.filter((x) => x.id !== p.id); setPerfis(next); save(PERFIS_KEY, next); } },
  ]);
  const resetAll = () => {
    const before = info;
    const prev = preset;
    Ponto?.soundReset(); custom(); read();
    aviso('Som reposto a zero', { label: 'Desfazer', run: () => {
      try {
        Ponto?.soundEnable(before.enabled);
        for (const b of before.bands) Ponto?.soundBand(b.index, b.level);
        if (before.bassSupported) Ponto?.soundBass(before.bass);
        if (before.virtualizerSupported) Ponto?.soundVirtualizer(before.virtualizer);
        if (before.loudnessSupported) Ponto?.soundLoudness(before.loudness);
        setPreset(prev); save('sound:preset', prev); read();
      } catch {}
    } });
  };

  return (
    <Screen title="Centro de som" subtitle="Equalizador e efeitos do Android, para todo o telefone">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.m }}>
          <View style={{ flex: 1, gap: ESPACO.xs }}>
            <Dot size={28}>{comparing ? 'Sem efeitos' : info.enabled ? 'Ligado' : 'Desligado'}</Dot>
            <T size="apoio" muted>{info.enabled ? `Predefinição: ${SOUND_PRESETS.find((p) => p.id === preset)?.name ?? 'personalizada'}` : 'Ligue para aplicar o equalizador ao som do telefone.'}</T>
          </View>
          <Button kind={info.enabled ? 'ghost' : 'accent'} label={info.enabled ? 'Desligar' : 'Ligar'} onPress={toggle} />
        </View>
        <View style={{ marginTop: ESPACO.l }}>
          <Curva values={values} zero={zero} on={info.enabled && !comparing} label="Curva do equalizador" />
        </View>
        {info.enabled && (
          <Pressable onPressIn={compareStart} onPressOut={compareEnd} accessibilityRole="button" accessibilityLabel="Comparar sem efeitos"
            accessibilityHint="Mantenha premido para ouvir o som sem o equalizador; ao largar, volta"
            style={({ pressed }) => ({ marginTop: ESPACO.m, minHeight: TOQUE, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <T size="nota" weight="600">{comparing ? 'A ouvir sem efeitos. Largue para voltar.' : 'Manter premido para comparar sem efeitos'}</T>
          </Pressable>
        )}
      </Card>
      {info.enabled && risco.risco !== 'baixo' && (
        <T size="nota" tone={risco.risco === 'alto' ? 'danger' : undefined} muted={risco.risco !== 'alto'} accessibilityLiveRegion="polite">
          {risco.risco === 'alto'
            ? `Os ganhos somam cerca de ${String(risco.db).replace('.', ',')} dB: o som pode distorcer. Baixe o reforço de volume, os graves ou as bandas mais altas.`
            : `Os ganhos somam cerca de ${String(risco.db).replace('.', ',')} dB. Se ouvir distorção, baixe um pouco.`}
        </T>
      )}

      <SectionTitle>Predefinições</SectionTitle>
      <Chips>
        {SOUND_PRESETS.map((p) => <Chip key={p.id} label={p.name} active={info.enabled && preset === p.id} onPress={() => pick(p)} />)}
      </Chips>

      <SectionTitle action={<Button kind="text" size="s" label="Guardar o actual" onPress={() => { setNome(''); setNaming(true); }} />}>Os meus perfis</SectionTitle>
      {perfis.length ? (
        <Card>{perfis.map((p) => <Row key={p.id} title={p.name} subtitle="Toque para aplicar, toque longo para apagar" onPress={() => applyPerfil(p)} onLongPress={() => removePerfil(p)} accessibilityHint="Aplica este perfil. Toque longo apaga." />)}</Card>
      ) : <T size="nota" muted>Ajuste o som a gosto e guarde-o com um nome, por exemplo Auscultadores ou Carro. </T>}

      <SectionTitle>Equalizador</SectionTitle>
      <View style={{ gap: ESPACO.m }}>
        {info.bands.length === 0 && <T muted size="apoio">Este telefone não tem equalizador por bandas.</T>}
        {info.bands.map((b) => (
          <Slider key={b.index} label={fmtHz(b.hz)} value={b.level} min={info.min} max={info.max} step={50} format={fmtDb} disabled={!info.enabled}
            onChange={(v) => { setBandLocal(b.index, v); Ponto?.soundBand(b.index, v); }}
            onDone={custom} />
        ))}
      </View>

      <SectionTitle>Efeitos</SectionTitle>
      <View style={{ gap: ESPACO.m }}>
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
        {!info.bassSupported && !info.virtualizerSupported && !info.loudnessSupported && <T muted size="apoio">Este telefone não tem efeitos extra além do equalizador.</T>}
      </View>

      {info.systemPresets.some((n) => systemName(n)) && (
        <>
          <SectionTitle>Predefinições do telefone</SectionTitle>
          <Chips>
            {info.systemPresets.map((name, i) => {
              const pt = systemName(name);
              return pt ? <Chip key={`${i}-${name}`} label={pt} onPress={() => { Ponto?.soundEnable(true); Ponto?.soundSystemPreset(i); custom(); read(); }} /> : null;
            })}
          </Chips>
        </>
      )}

      <Card>
        <Row title="Repor tudo" subtitle="Põe o equalizador e os efeitos a zero e desliga o centro de som." onPress={resetAll} />
        <Row title="Volume e sons do Android" subtitle="Abre o painel de volume do sistema." onPress={() => Ponto?.openPanel('volume')} />
      </Card>
      <T size="nota" muted>Alguns telefones só aplicam efeitos à música de certas apps, ou têm o seu próprio equalizador que se sobrepõe a este. Reforço de volume alto pode distorcer: suba aos poucos.</T>

      <Sheet visible={naming} onClose={() => setNaming(false)} title="Guardar perfil" subtitle="As bandas e os efeitos de agora ficam guardados com este nome.">
        <Field label="Nome" value={nome} onChangeText={setNome} placeholder="Por exemplo: Auscultadores" maxLength={24} autoFocus onSubmitEditing={savePerfil} returnKeyType="done" />
        <View style={{ flexDirection: 'row', gap: ESPACO.s, marginTop: ESPACO.l }}>
          <Button kind="ghost" label="Cancelar" onPress={() => setNaming(false)} style={{ flex: 1 }} />
          <Button label="Guardar" onPress={savePerfil} disabled={!nomePerfil(nome)} style={{ flex: 1 }} />
        </View>
      </Sheet>
    </Screen>
  );
}

registerModule({
  id: 'sound',
  en: { title: "Sound centre", tagline: "Equaliser, bass, surround sound and volume boost" },
  title: 'Centro de som',
  glyph: 'S',
  tagline: 'Equalizador, graves, som envolvente e reforço de volume',
  order: 40,
  screens: { index: SoundHome },
  search: async (q) => (/(som|equali|graves|volume|audio)/.test(fold(q)) ? [{ id: 'sound', moduleId: 'sound', title: 'Centro de som', subtitle: 'Equalizador e efeitos', screen: 'index' }] : []),
  sources: [{ name: 'Efeitos de som do Android (android.media.audiofx)', url: 'https://developer.android.com/reference/android/media/audiofx/package-summary', licence: 'Apache 2.0 (Android)' }],
});

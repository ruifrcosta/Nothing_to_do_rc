import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ponto, type IconPack } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { launcherAvailable, setMono, useInstalledApps } from '@nothing/core/launcher';
import { Button, Row, SectionTitle, T, tap } from '@nothing/ui/kit';
import { IconFace } from '../launcherUi';
import { appGlyphFor } from '@nothing/ui/hairline';
import { ICON_SHAPES, ICON_STYLES, iconPlate, listIconPacks, resetThemedIcons, setIconPrefs, useIconPrefs, type IconShape, type IconStyle } from '@nothing/ui/themedIcons';
import { HairIcon } from '@nothing/ui/hairline';

/**
 * Definições dos ícones das apps instaladas: estilo (Monocromático, Traço fino, Original) e pacote de ícones.
 * Montar em Definições, Ecrã inicial.
 */
export function IconSettings() {
  const { theme } = useTheme();
  const prefs = useIconPrefs();
  const { apps } = useInstalledApps();
  const [packs, setPacks] = useState<IconPack[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadPacks = useCallback(() => { listIconPacks().then(setPacks).catch(() => setPacks([])); }, []);
  useEffect(() => { loadPacks(); }, [loadPacks]);

  // Pré-visualização: até cinco apps instaladas, primeiro as que têm desenho de traço fino.
  const sample = useMemo(() => {
    const known = apps.filter((a) => appGlyphFor(a.package, a.activity, a.label));
    const rest = apps.filter((a) => !known.includes(a));
    return [...known, ...rest].slice(0, 5);
  }, [apps]);

  if (!launcherAvailable()) return null;

  const dot = (on: boolean) => on
    ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />
    : <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: theme.line }} />;

  const chooseStyle = (s: IconStyle) => {
    tap('select');
    setIconPrefs({ style: s });
    // Original mostra o ícone da app a cores; os ícones em cinzento ficam para quem os escolher de novo acima.
    if (s === 'original') setMono(false).catch(() => {});
  };
  const chooseShape = (f: IconShape) => {
    tap('select');
    setIconPrefs({ shape: f });
  };
  const choosePack = (p: IconPack | null) => {
    tap('select');
    setIconPrefs({ pack: p?.package ?? null, packLabel: p?.label ?? null });
  };
  const packGone = !!prefs.pack && packs !== null && !packs.some((p) => p.package === prefs.pack);

  return (
    <>
      <SectionTitle>Ícones das apps</SectionTitle>
      {sample.length > 0 && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }} accessibilityLabel="Pré-visualização dos ícones">
          {sample.map((a) => (
            <View key={`${a.package}/${a.activity}`} style={{ alignItems: 'center', width: 56 }}>
              <IconFace size={48} image={a.icon} app={a} label={a.label} />
            </View>
          ))}
        </View>
      )}
      {ICON_STYLES.map((s) => (
        <Row key={s.id} title={s.label} subtitle={s.desc} right={dot(prefs.style === s.id)} onPress={() => chooseStyle(s.id)} />
      ))}

      <SectionTitle>Forma dos ícones</SectionTitle>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
        {ICON_SHAPES.map((f) => {
          const on = (prefs.shape ?? 'circulo') === f.id;
          const pl = iconPlate(f.id, 52);
          return (
            <Pressable key={f.id} onPress={() => chooseShape(f.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${f.label}. ${f.desc}`}
              style={{ alignItems: 'center', gap: 6, width: 72 }}>
              <View style={{ padding: 3, borderRadius: pl.radius + 4, borderWidth: 2, borderColor: on ? theme.accent : 'transparent' }}>
                <View style={{ width: 52, height: 52, borderRadius: pl.radius, backgroundColor: pl.bare ? 'transparent' : theme.card, borderWidth: pl.bare ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
                  <HairIcon id="assistant" size={52 * 0.56 * pl.glyphScale} color={theme.ink} accent={theme.accent} autoPlay={false} />
                </View>
              </View>
              <T size={12} weight={on ? '700' : '500'} numberOfLines={2} style={{ textAlign: 'center' }}>{f.label}</T>
            </Pressable>
          );
        })}
      </View>
      <T size={13} muted>A forma vale para o ecrã inicial, a gaveta, a barra de baixo, as pastas e as apps do NOTHING. Os ícones das apps no telefone seguem a forma escolhida pelo próprio Android.</T>

      <SectionTitle>Pacote de ícones</SectionTitle>
      <Row title="Nenhum" subtitle="Usa o estilo escolhido acima" right={dot(!prefs.pack)} onPress={() => choosePack(null)} />
      {(packs ?? []).map((p) => (
        <Row key={p.package} title={p.label} subtitle="As apps que o pacote não tem seguem o estilo escolhido" right={dot(prefs.pack === p.package)} onPress={() => choosePack(p)} />
      ))}
      {packGone && <T size={13} muted>{`O pacote ${prefs.packLabel ?? ''} já não está instalado. As apps seguem o estilo escolhido.`}</T>}
      {packs !== null && packs.length === 0 && (
        <T size={14} muted>Nenhum pacote de ícones instalado. Os pacotes no formato habitual dos ecrãs iniciais (ADW e Nova) aparecem aqui depois de instalados a partir da loja.</T>
      )}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" label="Procurar na loja" onPress={() => {
            Linking.openURL('market://search?q=icon%20pack&c=apps').catch(() => setMsg('Não foi possível abrir a loja. Abra a loja do telefone e procure pacotes de ícones.'));
          }} />
        </View>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" label="Actualizar a lista" onPress={() => { setPacks(null); loadPacks(); }} />
        </View>
      </View>
      <Row title="Gerar os ícones de novo" subtitle="Apaga os ícones temáticos guardados e volta a criá-los" onPress={() => {
        resetThemedIcons();
        setMsg(Ponto ? 'Os ícones vão ser gerados de novo ao abrir a gaveta.' : null);
      }} />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

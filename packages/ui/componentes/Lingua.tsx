import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { getDeviceLanguage, setLanguagePref, tComum, useLanguagePref, type LanguagePref } from '@nothing/core/i18n';
import { Card } from './Cartao';
import { SectionTitle } from './Seccao';
import { T } from './Texto';
import { tap } from './toque';
import { linha, PRESSAO } from './tokens';

/*
 * Language choice (docs/I18N.md): Portuguese, English or follow the phone. The same block in the first-run setup,
 * in Settings, in Personalise and in each standalone app's settings. The change applies at once.
 * Language names are written in their own language, so the person finds theirs whatever is on screen.
 */

const OPTIONS: LanguagePref[] = ['pt', 'en', 'system'];

function Radio({ on }: { on: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? theme.accent : theme.muted, alignItems: 'center', justifyContent: 'center' }}>
      {on && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />}
    </View>
  );
}

/**
 * The three choices as radio rows. onChange runs after the choice is applied (for example to move to the next step).
 * disabled keeps the rows visible but inert, for screens whose unsaved work would be lost when the layers redraw.
 */
export function LanguageChoice({ onChange, disabled = false }: { onChange?: (p: LanguagePref) => void; disabled?: boolean }) {
  const { theme } = useTheme();
  const pref = useLanguagePref();
  const device = getDeviceLanguage();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={tComum('lingua.titulo')}>
      {OPTIONS.map((p, i) => {
        const on = pref === p;
        const title = p === 'system' ? tComum('lingua.sistema') : tComum(p === 'pt' ? 'lingua.pt' : 'lingua.en');
        const sub = p === 'system' ? tComum('lingua.sistema_agora', { lingua: tComum(device === 'en' ? 'lingua.en' : 'lingua.pt') }) : undefined;
        return (
          <Pressable key={p} disabled={disabled} onPress={() => { if (!on) { tap('select'); setLanguagePref(p).catch(() => {}); } onChange?.(p); }}
            accessibilityRole="radio" accessibilityState={{ selected: on, checked: on, disabled }} accessibilityLabel={[title, sub].filter(Boolean).join(', ')}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 12, opacity: disabled ? 0.45 : 1, minHeight: theme.touch(56), paddingVertical: theme.sp(12),
              borderBottomWidth: i === OPTIONS.length - 1 ? 0 : linha(theme, 1.5), borderColor: theme.line,
              transform: [{ scale: pressed ? PRESSAO.linha : 1 }],
            })}>
            <Radio on={on} />
            <View style={{ flex: 1 }}>
              <T size={16} weight="600" numberOfLines={2}>{title}</T>
              {!!sub && <T size="nota" muted numberOfLines={1}>{sub}</T>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Section for a settings screen: title, the choices in a card and one line on what changes.
 * When disabled, hint replaces the note and says why the choice is locked.
 */
export function LanguageSection({ title = true, note = true, disabled = false, hint }: { title?: boolean; note?: boolean; disabled?: boolean; hint?: string }) {
  return (
    <>
      {title && <SectionTitle>{tComum('lingua.titulo')}</SectionTitle>}
      <Card><LanguageChoice disabled={disabled} /></Card>
      {disabled && hint ? <T size="nota" muted>{hint}</T> : note && <T size="nota" muted>{tComum('lingua.explicacao')}</T>}
    </>
  );
}

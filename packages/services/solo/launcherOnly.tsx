import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { hasModule } from '@nothing/core/registry';
import { openInside } from '@nothing/core/openInside';
import { Button, T } from '@nothing/ui/componentes';
import { tSolo } from './i18n';

/** Página dos lançamentos do NOTHING (launcher e apps), aberta dentro da app. */
export const NOTHING_RELEASES = 'https://github.com/ruifrcosta/Nothing_to_do_rc/releases';

/**
 * Botão para descarregar o modelo FDAIE. No launcher abre o gestor de modelos; numa app autónoma, que não traz o
 * motor dos modelos para ficar leve, explica onde o modelo vive e mostra onde obter o NOTHING.
 */
export function ModelLink({ label = tSolo('launcheronly.descarregar_modelo'), kind = 'ghost', style }: { label?: string; kind?: 'solid' | 'ghost' | 'accent'; style?: StyleProp<ViewStyle> }) {
  const { go } = useNav();
  if (hasModule('assistant')) return <Button kind={kind} label={label} onPress={() => go('assistant', 'models')} style={style} />;
  return (
    <View style={[{ gap: 8 }, style]}>
      <T size={13} muted>{tSolo('launcheronly.modelo_fdaie_corre_nothing')}</T>
      <Button kind={kind} label={tSolo('launcheronly.conhecer_nothing')} onPress={() => { openInside(NOTHING_RELEASES, { title: 'NOTHING' }); }} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

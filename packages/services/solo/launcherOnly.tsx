import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { hasModule } from '@nothing/core/registry';
import { openInside } from '@nothing/core/openInside';
import { Button, T } from '@nothing/ui/componentes';

/** Página dos lançamentos do NOTHING (launcher e apps), aberta dentro da app. */
export const NOTHING_RELEASES = 'https://github.com/ruifrcosta/Nothing_to_do_rc/releases';

/**
 * Botão para descarregar o modelo FDAIE. No launcher abre o gestor de modelos; numa app autónoma, que não traz o
 * motor dos modelos para ficar leve, explica onde o modelo vive e mostra onde obter o NOTHING.
 */
export function ModelLink({ label = 'Descarregar o modelo', kind = 'ghost', style }: { label?: string; kind?: 'solid' | 'ghost' | 'accent'; style?: StyleProp<ViewStyle> }) {
  const { go } = useNav();
  if (hasModule('assistant')) return <Button kind={kind} label={label} onPress={() => go('assistant', 'models')} style={style} />;
  return (
    <View style={[{ gap: 8 }, style]}>
      <T size={13} muted>O modelo FDAIE corre no NOTHING, o ecrã inicial. Esta app autónoma não o traz, para ser leve; o resto funciona sem ele.</T>
      <Button kind={kind} label="Conhecer o NOTHING" onPress={() => { openInside(NOTHING_RELEASES, { title: 'NOTHING' }); }} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

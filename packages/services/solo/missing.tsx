import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { soloRoot } from '@nothing/core/solo';
import { hasModule } from '@nothing/core/registry';
import { recordError } from '@nothing/core/errors';
import { Button, Screen, T } from '@nothing/ui/componentes';
import { tSolo } from './i18n';

/**
 * Ecrã para um destino que este pacote não tem (outra app, ou um ecrã que deixou de existir). Nunca fica em branco:
 * diz o que aconteceu e deixa voltar ou ir ao início da app. O destino fica no registo de erros para ser corrigido.
 */
export function MissingScreen() {
  const { route, depth, back, go } = useNav();
  const what = route.moduleId ?? route.screen;
  const otherApp = !!route.moduleId && !hasModule(route.moduleId);
  useEffect(() => {
    recordError(new Error(`Destino em falta: ${route.moduleId ?? 'inicio'}/${route.screen}`), { module: route.moduleId ?? 'inicio', fatal: false }).catch(() => {});
  }, [route.moduleId, route.screen]);
  const root = soloRoot();
  return (
    <Screen title={tSolo('missing.indisponivel')}>
      <T>{otherApp ? tSolo('missing.esta_funcao_pertence_outra') : tSolo('missing.este_ecra_nao_existe')}</T>
      <T size={13} muted>{tSolo('missing.referencia', { what })}</T>
      <View style={{ gap: 12, marginTop: 8 }}>
        {depth > 1 && <Button kind="accent" label={tSolo('missing.voltar')} onPress={back} />}
        {root && root !== route.moduleId && <Button kind="ghost" label={tSolo('missing.ir_ao_inicio_app')} onPress={() => go(root)} />}
      </View>
    </Screen>
  );
}

/** Numa app autónoma não há ecrã inicial do NOTHING: um pedido para ele abre a primeira app do pacote. */
export function SoloHome() {
  const { go } = useNav();
  useEffect(() => { const root = soloRoot(); if (root) go(root); }, [go]);
  return null;
}

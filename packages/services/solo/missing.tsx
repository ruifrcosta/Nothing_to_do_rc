import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { soloRoot } from '@nothing/core/solo';
import { hasModule } from '@nothing/core/registry';
import { recordError } from '@nothing/core/errors';
import { Button, Screen, T } from '@nothing/ui/componentes';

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
    <Screen title="Indisponível">
      <T>{otherApp ? 'Esta função pertence a outra app do NOTHING e não faz parte desta.' : 'Este ecrã não existe nesta versão da app.'}</T>
      <T size={13} muted>Referência: {what}</T>
      <View style={{ gap: 12, marginTop: 8 }}>
        {depth > 1 && <Button kind="accent" label="Voltar" onPress={back} />}
        {root && root !== route.moduleId && <Button kind="ghost" label="Ir ao início da app" onPress={() => go(root)} />}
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

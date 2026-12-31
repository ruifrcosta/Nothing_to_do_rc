// Estados comuns das apps NOTHING, com o mesmo texto em todas: o que só existe na app instalada no Android.
import React from 'react';
import { EmptyState } from '@nothing/ui/componentes';

/**
 * Funcionalidade que só existe na app instalada (efeitos de som, ficheiros, correio, alarmes). Título igual em
 * todas as apps; a linha de apoio diz o que fica disponível no telefone.
 */
export function SoNaApp({ hint, action }: { hint: string; action?: { label: string; onPress: () => void } }) {
  return <EmptyState title="Só na app instalada" hint={hint} action={action} />;
}

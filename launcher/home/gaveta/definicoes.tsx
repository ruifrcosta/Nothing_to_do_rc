import React, { useState } from 'react';
import { View } from 'react-native';
import { Row, SectionTitle, Segmented, SwitchRow, T } from '@nothing/ui/componentes';
import { MODOS, type ModoGaveta } from './categorias';
import { setArrumacao, useArrumacao } from './estado';
import { GerirCategorias } from './gerir';
import { tLauncher } from '../../i18n';

/**
 * Organizar a gaveta, no Personalizar (separador Disposição) e nas opções da gaveta: Categorias, Lista A a Z
 * ou Grelha, mosaicos do topo e gestão das categorias. Muda logo: não entra no rascunho nem espera por Aplicar,
 * porque a pré-visualização do Personalizar não mostra a gaveta. onGerir: quem já está numa folha abre a gestão
 * das categorias no lugar dela (sem folhas dentro de folhas).
 */
export function OrganizarGaveta({ titulo = true, onGerir }: { titulo?: boolean; onGerir?: () => void }) {
  const a = useArrumacao();
  const [gerir, setGerir] = useState(false);
  const nota = MODOS.find((m) => m.id === a.modo)?.nota;
  return (
    <View style={{ gap: 8 }}>
      {titulo && <SectionTitle>{tLauncher('gaveta_definicoes.organizar_gaveta')}</SectionTitle>}
      <Segmented<ModoGaveta> label={tLauncher('gaveta_definicoes.organizar_gaveta')} options={MODOS.map((m) => [m.id, m.nome] as [ModoGaveta, string])} value={a.modo} onChange={(k) => setArrumacao({ modo: k }).catch(() => {})} />
      {!!nota && <T size="nota" muted>{tLauncher('gaveta_definicoes.muda_logo_sem_aplicar', { nota })}</T>}
      {a.modo === 'categorias' && (
        <>
          <SwitchRow title={tLauncher('gaveta_definicoes.sugestoes')} subtitle={tLauncher('gaveta_definicoes.apps_costuma_abrir_esta')} value={a.sugestoes} onValueChange={(v) => setArrumacao({ sugestoes: v }).catch(() => {})} />
          <SwitchRow title={tLauncher('gaveta_definicoes.adicionadas_recentemente')} subtitle={tLauncher('gaveta_definicoes.apps_instaladas_nos_ultimos')} value={a.recentes} onValueChange={(v) => setArrumacao({ recentes: v }).catch(() => {})} />
          <Row title={tLauncher('gaveta_definicoes.gerir_categorias')} subtitle={tLauncher('gaveta_definicoes.ordem_nomes_categorias_escondidas')} onPress={() => (onGerir ? onGerir() : setGerir(true))} />
        </>
      )}
      <GerirCategorias aberta={gerir} onFechar={() => setGerir(false)} />
    </View>
  );
}

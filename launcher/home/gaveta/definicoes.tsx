import React, { useState } from 'react';
import { View } from 'react-native';
import { Row, SectionTitle, Segmented, SwitchRow, T } from '@nothing/ui/componentes';
import { MODOS, type ModoGaveta } from './categorias';
import { setArrumacao, useArrumacao } from './estado';
import { GerirCategorias } from './gerir';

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
      {titulo && <SectionTitle>Organizar a gaveta</SectionTitle>}
      <Segmented<ModoGaveta> label="Organizar a gaveta" options={MODOS.map((m) => [m.id, m.nome] as [ModoGaveta, string])} value={a.modo} onChange={(k) => setArrumacao({ modo: k }).catch(() => {})} />
      {!!nota && <T size="nota" muted>{nota}. Muda logo, sem Aplicar.</T>}
      {a.modo === 'categorias' && (
        <>
          <SwitchRow title="Sugestões" subtitle="As apps que costuma abrir a esta hora" value={a.sugestoes} onValueChange={(v) => setArrumacao({ sugestoes: v }).catch(() => {})} />
          <SwitchRow title="Adicionadas recentemente" subtitle="Apps instaladas nos últimos 30 dias" value={a.recentes} onValueChange={(v) => setArrumacao({ recentes: v }).catch(() => {})} />
          <Row title="Gerir categorias" subtitle="Ordem, nomes e categorias escondidas" onPress={() => (onGerir ? onGerir() : setGerir(true))} />
        </>
      )}
      <GerirCategorias aberta={gerir} onFechar={() => setGerir(false)} />
    </View>
  );
}

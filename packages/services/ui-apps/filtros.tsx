// Filtros numa folha: em vez de quatro ou cinco filas de chips antes do conteúdo, uma fila só com o botão
// Filtros (e o número de filtros activos) e os filtros activos à vista; tocar num deles abre a folha.
// Usado nos Filmes e séries (arquivo e pesquisa); serve a qualquer lista com vários critérios.
import React, { useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Button, Chip, Chips, Sheet, T } from '@nothing/ui/componentes';

export type OpcaoFiltro = { id: string; label: string };
export type GrupoFiltro = {
  titulo: string;
  opcoes: readonly OpcaoFiltro[];
  valor: string;
  onChange: (id: string) => void;
  /** Valor que quer dizer "sem filtro" (por omissão, a primeira opção). */
  omissao?: string;
  /** Escondido quando não se aplica (por exemplo, duração nas séries). */
  oculto?: boolean;
};

const omissaoDe = (g: GrupoFiltro) => g.omissao ?? g.opcoes[0]?.id ?? '';

/** Quantos grupos têm um valor diferente da omissão. */
export function filtrosActivos(grupos: GrupoFiltro[]): number {
  return grupos.filter((g) => !g.oculto && g.valor !== omissaoDe(g)).length;
}

export function Filtros({ grupos, antes }: { grupos: GrupoFiltro[]; antes?: React.ReactNode }) {
  const { theme } = useTheme();
  const [aberto, setAberto] = useState(false);
  const visiveis = grupos.filter((g) => !g.oculto);
  const activos = visiveis.filter((g) => g.valor !== omissaoDe(g));
  const limpar = () => visiveis.forEach((g) => g.onChange(omissaoDe(g)));
  return (
    <>
      <Chips>
        <Chip label={activos.length ? `Filtros (${activos.length})` : 'Filtros'} onPress={() => setAberto(true)} />
        {activos.map((g) => (
          <Chip key={g.titulo} label={g.opcoes.find((o) => o.id === g.valor)?.label ?? g.valor} active onPress={() => setAberto(true)} />
        ))}
        {antes}
      </Chips>
      <Sheet visible={aberto} onClose={() => setAberto(false)}>
        <T size={20} weight="700">Filtros</T>
        {visiveis.map((g) => (
          <View key={g.titulo} style={{ gap: 8, marginTop: 8 }}>
            <T size={13} muted weight="600">{g.titulo}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {g.opcoes.map((o) => <Chip key={o.id || 'omissao'} label={o.label} active={g.valor === o.id} onPress={() => g.onChange(o.id)} />)}
            </View>
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
          <Button kind="ghost" label="Limpar" onPress={limpar} disabled={!activos.length} style={{ flex: 1 }} />
          <Button label="Ver resultados" onPress={() => setAberto(false)} style={{ flex: 1, backgroundColor: theme.invert }} />
        </View>
      </Sheet>
    </>
  );
}

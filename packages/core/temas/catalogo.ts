import { construirTema, type EspecPaleta, type EspecTema, type Familia, type Tema } from './modelo';

/*
 * Catálogo de temas do NOTHING: 46 estilos completos, em 13 famílias (a primeira é a identidade FDAIE). As paletas são originais.
 * As de inspiração angolana usam cores de paisagens (mar, quedas de água, dunas, pedra), sem bandeiras nem
 * símbolos protegidos. O contraste de cada paleta é verificado em __tests__/temas-catalogo.test.ts.
 */

/** Atalho: neutros com matiz e saturação, mesma cor de destaque nos dois modos (ajustada ao contraste). */
const p = (matiz: number, croma: number, destaque: string, extra: Partial<EspecPaleta> = {}): EspecPaleta => ({ matiz, croma, destaque, ...extra });

const ESPECS: EspecTema[] = [
  /* FDAIE (identidade própria, docs/os/IDENTIDADE-FDAIE.md) ----------------------------------- */
  {
    id: 'fdaie', nome: 'FDAIE', nota: 'Preto, osso e um vermelho, na letra FDAIE. A identidade FDE/AI e o tema de origem.', familia: 'fdaie',
    claro: p(36, 0.12, '#E10600', { fixo: { bg: '#F2EFEA', card: '#FAF8F4', ink: '#0A0A0A', soft: '#2B2926', muted: '#5E5A54', line: '#D6D1C7', invert: '#0A0A0A', onInvert: '#F2EFEA' } }),
    escuro: p(0, 0, '#E10600', { fixo: { bg: '#0A0A0A', card: '#141414', ink: '#F2EFEA', soft: '#D3CFC8', muted: '#8F8A83', line: '#2A2A2A', invert: '#F2EFEA', onInvert: '#0A0A0A' } }),
    fonte: 'propria', titulos: 'propria', raio: 'suave', traco: 'fino', assinatura: 'cursor', etiquetas: 'mono',
    inicio: 'widgets', bloqueio: 'data',
  },
  {
    id: 'lista', nome: 'Lista', nota: 'Só nomes, em letra grande. Sem ícones nem cartões. Para quem quer silêncio no ecrã.', familia: 'fdaie',
    claro: p(36, 0.08, '#E10600', { fixo: { bg: '#F7F5F1', card: '#EFECE6', ink: '#0A0A0A', line: '#E0DBD2' } }),
    escuro: p(0, 0, '#E10600', { fixo: { bg: '#0A0A0A', card: '#141414', ink: '#F2EFEA', line: '#232323' } }),
    fonte: 'propria', titulos: 'propria', raio: 'amplo', traco: 'fino', densidade: 'espacosa', superficie: 'plano', assinatura: 'cursor', etiquetas: 'texto',
    inicio: 'lista', bloqueio: 'minimo',
  },
  {
    id: 'fdaie-papel', nome: 'Papel FDAIE', nota: 'Papel quente, tinta preta e azul cobalto, com contornos finos.', familia: 'fdaie', modo: 'claro',
    claro: p(42, 0.12, '#2F55D4', { fixo: { bg: '#F6F4EF', card: '#FBFAF7', ink: '#121212', line: '#DAD6CC' } }),
    escuro: p(220, 0.06, '#7F9BFF', { luz: 0.06 }),
    fonte: 'plex', titulos: 'grotesca', raio: 'suave', traco: 'fino', superficie: 'contorno', assinatura: 'cursor', etiquetas: 'mono',
    inicio: 'editorial', bloqueio: 'papel',
  },
  {
    id: 'fdaie-carvao', nome: 'Carvão', nota: 'Preto puro para ecrãs AMOLED, superfícies sem contorno e o vermelho FDE/AI.', familia: 'fdaie', modo: 'escuro',
    claro: p(0, 0, '#E10600', { luz: 0.95 }),
    escuro: p(0, 0, '#E10600', { fixo: { bg: '#000000', card: '#0F0F0F', ink: '#F2EFEA', line: '#1F1F1F' } }),
    fonte: 'propria', titulos: 'propria', raio: 'recto', superficie: 'plano', assinatura: 'cursor', etiquetas: 'mono',
    inicio: 'foco', bloqueio: 'minimo',
  },

  /* NOTHING ------------------------------------------------------------------------------- */
  {
    id: 'nothing', nome: 'NOTHING', nota: 'Monocromático com um único vermelho. O tema de origem.', familia: 'nothing',
    claro: p(60, 0.04, '#D71921', { fixo: { bg: '#EEEEEB', card: '#FFFFFF', ink: '#111111', soft: '#2E2E2E', muted: '#666663', line: '#D6D6D2' } }),
    escuro: p(0, 0, '#D71921', { fixo: { bg: '#0A0A0A', card: '#161616', ink: '#F2F2EF', soft: '#CFCFCB', muted: '#8A8A8A', line: '#2E2E2E' } }),
    inicio: 'widgets', bloqueio: 'semana',
  },
  {
    id: 'branco-absoluto', nome: 'Branco Absoluto', nota: 'Branco puro, tinta preta e linhas finas em vez de cartões.', familia: 'nothing', modo: 'claro',
    claro: p(0, 0, '#D71921', { luz: 1, fixo: { bg: '#FFFFFF', card: '#FFFFFF', line: '#DADADA', ink: '#000000' } }),
    escuro: p(0, 0, '#E5322D', { luz: 0.03 }),
    superficie: 'contorno', traco: 'fino', inicio: 'minimal', bloqueio: 'papel',
  },
  {
    id: 'vidro-cinza', nome: 'Vidro Cinza', nota: 'Cinzento transparente, como o corpo de um telefone à vista.', familia: 'nothing',
    claro: p(210, 0.03, '#D71921', { luz: 0.86 }),
    escuro: p(210, 0.03, '#E5322D', { luz: 0.13 }),
    superficie: 'vidro', inicio: 'widgets', bloqueio: 'foto',
  },
  {
    id: 'grotesco', nome: 'Grotesco', nota: 'NOTHING com letra grotesca em todo o lado, sem pontos.', familia: 'nothing',
    claro: p(60, 0.03, '#D71921', { luz: 0.95 }),
    escuro: p(0, 0, '#E5322D', { luz: 0.04 }),
    fonte: 'grotesca', titulos: 'grotesca', raio: 'suave', inicio: 'grelha', bloqueio: 'linha',
  },

  /* Matriz de pontos ------------------------------------------------------------------------ */
  {
    id: 'matriz', nome: 'Matriz', nota: 'Títulos, ícones e indicadores feitos de pontos.', familia: 'pontos', modo: 'escuro',
    claro: p(0, 0, '#D71921', { luz: 0.92 }),
    escuro: p(0, 0, '#FF3B30', { luz: 0.02 }),
    fonte: 'grotesca', titulos: 'pontos', icones: 'pontos', superficie: 'contorno', inicio: 'grelha', bloqueio: 'grelha',
  },
  {
    id: 'matriz-ambar', nome: 'Matriz Âmbar', nota: 'Pontos cor de âmbar sobre fundo quente e escuro.', familia: 'pontos', modo: 'escuro',
    claro: p(35, 0.25, '#B36B00', { luz: 0.93 }),
    escuro: p(30, 0.18, '#FFB000', { luz: 0.05 }),
    fonte: 'grotesca', titulos: 'pontos', icones: 'pontos', inicio: 'widgets', bloqueio: 'data',
  },
  {
    id: 'painel-led', nome: 'Painel LED', nota: 'Luzes ciano em pontos, como um painel de informação.', familia: 'pontos', modo: 'escuro',
    claro: p(200, 0.2, '#00829E', { luz: 0.93 }),
    escuro: p(215, 0.35, '#2BD9FF', { luz: 0.05 }),
    titulos: 'pontos', icones: 'pontos', raio: 'suave', inicio: 'painel', bloqueio: 'anel',
  },

  /* Tonais (inspiração Material) ---------------------------------------------------------- */
  {
    id: 'tonal-azul', nome: 'Tonal Azul', nota: 'Superfícies em tons de azul e cantos generosos.', familia: 'tonal',
    claro: p(220, 0.35, '#2F5FD0', { luz: 0.95 }),
    escuro: p(220, 0.25, '#9DB8FF', { luz: 0.08 }),
    titulos: 'sistema', raio: 'amplo', superficie: 'plano', densidade: 'espacosa', inicio: 'paginas', bloqueio: 'data',
  },
  {
    id: 'tonal-verde', nome: 'Tonal Verde', nota: 'Tons de verde suave em todas as superfícies.', familia: 'tonal',
    claro: p(140, 0.25, '#2E7D4F', { luz: 0.94 }),
    escuro: p(140, 0.2, '#86D7A4', { luz: 0.08 }),
    titulos: 'sistema', raio: 'amplo', superficie: 'plano', inicio: 'paginas', bloqueio: 'semana',
  },
  {
    id: 'tonal-violeta', nome: 'Tonal Violeta', nota: 'Violeta calmo, com superfícies cheias e sem linhas.', familia: 'tonal',
    claro: p(270, 0.3, '#6A45C8', { luz: 0.95 }),
    escuro: p(270, 0.22, '#C9B2FF', { luz: 0.09 }),
    titulos: 'sistema', raio: 'amplo', superficie: 'plano', inicio: 'inteligente', bloqueio: 'anel',
  },
  {
    id: 'tonal-barro', nome: 'Tonal Barro', nota: 'Tons de barro e cor de tijolo, quentes e calmos.', familia: 'tonal',
    claro: p(18, 0.3, '#A8472A', { luz: 0.94 }),
    escuro: p(18, 0.2, '#FFB49A', { luz: 0.08 }),
    titulos: 'sistema', fonte: 'outfit', raio: 'amplo', superficie: 'plano', inicio: 'widgets', bloqueio: 'linha',
  },

  /* Clareza (luz e profundidade suave) ---------------------------------------------------- */
  {
    id: 'clareza', nome: 'Clareza', nota: 'Claro, com vidro e profundidade suave. Tudo legível.', familia: 'clareza',
    claro: p(240, 0.12, '#0A6FE0', { fixo: { bg: '#F2F2F7', card: '#FFFFFF', line: '#D8D8DE' } }),
    escuro: p(240, 0.04, '#3A93FF', { fixo: { bg: '#000000', card: '#1C1C1E', line: '#38383A' } }),
    titulos: 'sistema', raio: 'amplo', superficie: 'vidro', densidade: 'espacosa', inicio: 'grelha', bloqueio: 'foto',
  },
  {
    id: 'grafite-suave', nome: 'Grafite Suave', nota: 'Cinzento escuro com azul vivo e cartões em relevo.', familia: 'clareza', modo: 'escuro',
    claro: p(240, 0.06, '#0A6FE0', { luz: 0.95 }),
    escuro: p(240, 0.04, '#0A84FF', { fixo: { bg: '#1C1C1E', card: '#2C2C2E', line: '#3A3A3C' } }),
    titulos: 'sistema', raio: 'amplo', superficie: 'cartao', inicio: 'grelha', bloqueio: 'data',
  },
  {
    id: 'perola', nome: 'Pérola', nota: 'Branco quente com reflexos cor de cobre.', familia: 'clareza', modo: 'claro',
    claro: p(30, 0.25, '#A55A2A', { luz: 0.96 }),
    escuro: p(30, 0.1, '#E0A070', { luz: 0.08 }),
    titulos: 'sistema', fonte: 'outfit', raio: 'amplo', superficie: 'vidro', inicio: 'widgets', bloqueio: 'papel',
  },

  /* Alto contraste ------------------------------------------------------------------------ */
  {
    id: 'contraste-escuro', nome: 'Contraste Máximo Escuro', nota: 'Preto e branco puros, amarelo forte e traço grosso.', familia: 'contraste', modo: 'escuro',
    claro: p(0, 0, '#0033CC', { fixo: { bg: '#FFFFFF', card: '#FFFFFF', ink: '#000000', soft: '#000000', muted: '#333333', line: '#000000' } }),
    escuro: p(0, 0, '#FFD400', { fixo: { bg: '#000000', card: '#000000', ink: '#FFFFFF', soft: '#FFFFFF', muted: '#D0D0D0', line: '#FFFFFF' } }),
    titulos: 'sistema', traco: 'forte', superficie: 'contorno', movimento: 'reduzido', densidade: 'espacosa', inicio: 'grelha', bloqueio: 'data',
  },
  {
    id: 'contraste-claro', nome: 'Contraste Máximo Claro', nota: 'Branco puro, tinta preta e azul intenso.', familia: 'contraste', modo: 'claro',
    claro: p(0, 0, '#0033CC', { fixo: { bg: '#FFFFFF', card: '#FFFFFF', ink: '#000000', soft: '#000000', muted: '#333333', line: '#000000' } }),
    escuro: p(0, 0, '#FFD400', { fixo: { bg: '#000000', card: '#000000', ink: '#FFFFFF', soft: '#FFFFFF', muted: '#D0D0D0', line: '#FFFFFF' } }),
    titulos: 'sistema', traco: 'forte', superficie: 'contorno', movimento: 'reduzido', densidade: 'espacosa', inicio: 'grelha', bloqueio: 'papel',
  },

  /* Preto AMOLED -------------------------------------------------------------------------- */
  {
    id: 'amoled', nome: 'AMOLED', nota: 'Preto puro: o ecrã apaga os pixéis e gasta menos bateria.', familia: 'amoled', modo: 'escuro',
    claro: p(0, 0, '#D71921', { luz: 0.95 }),
    escuro: p(0, 0, '#FF453A', { fixo: { bg: '#000000', card: '#0D0D0D', line: '#262626' } }),
    superficie: 'contorno', inicio: 'minimal', bloqueio: 'minimo',
  },
  {
    id: 'noite-profunda', nome: 'Noite Profunda', nota: 'Preto puro com azul frio, para ler à noite.', familia: 'amoled', modo: 'escuro',
    claro: p(220, 0.1, '#2457C5', { luz: 0.95 }),
    escuro: p(220, 0.2, '#5B9BFF', { fixo: { bg: '#000000', card: '#0A0D14', line: '#1F2633' } }),
    superficie: 'contorno', movimento: 'reduzido', inicio: 'minimal', bloqueio: 'linha',
  },
  {
    id: 'eclipse', nome: 'Eclipse', nota: 'Preto puro e um anel de luz verde menta.', familia: 'amoled', modo: 'escuro',
    claro: p(160, 0.15, '#0F7A5C', { luz: 0.95 }),
    escuro: p(160, 0.2, '#3CE0B0', { fixo: { bg: '#000000', card: '#08110E', line: '#1A2B25' } }),
    superficie: 'contorno', icones: 'pontos', inicio: 'widgets', bloqueio: 'anel',
  },

  /* Papel e tinta electrónica ------------------------------------------------------------- */
  {
    id: 'papel', nome: 'Papel', nota: 'Papel creme, tinta castanha e uma marca vermelha.', familia: 'papel', modo: 'claro',
    claro: p(40, 0.35, '#B3261E', { luz: 0.93, fixo: { card: '#FBF8F1', ink: '#2A2118' } }),
    escuro: p(35, 0.12, '#E8735B', { luz: 0.09 }),
    fonte: 'plex', titulos: 'corpo', traco: 'fino', superficie: 'contorno', movimento: 'reduzido', inicio: 'minimal', bloqueio: 'papel',
  },
  {
    id: 'tinta-electronica', nome: 'Tinta Electrónica', nota: 'Cinzentos de leitor de livros, sem cor nem animações.', familia: 'papel', modo: 'claro',
    claro: p(60, 0.04, '#3A3A3A', { luz: 0.9 }),
    escuro: p(0, 0, '#BDBDBD', { luz: 0.1 }),
    fonte: 'plex', titulos: 'corpo', traco: 'forte', superficie: 'contorno', movimento: 'nenhum', icones: 'traco', inicio: 'minimal', bloqueio: 'papel',
    semente: '#3D6E9E',
  },
  {
    id: 'jornal', nome: 'Jornal', nota: 'Papel de jornal, colunas finas e azul de tinta.', familia: 'papel', modo: 'claro',
    claro: p(45, 0.12, '#1F4E99', { luz: 0.91 }),
    escuro: p(45, 0.06, '#8FB3F0', { luz: 0.1 }),
    fonte: 'plex', titulos: 'grotesca', raio: 'recto', traco: 'fino', superficie: 'contorno', inicio: 'paginas', bloqueio: 'linha',
  },

  /* Natureza ------------------------------------------------------------------------------ */
  {
    id: 'oceano', nome: 'Oceano', nota: 'Azul profundo com a luz do mar à superfície.', familia: 'natureza', modo: 'escuro',
    claro: p(205, 0.35, '#0B6E99', { luz: 0.94 }),
    escuro: p(210, 0.45, '#36B5E8', { luz: 0.07 }),
    superficie: 'vidro', inicio: 'widgets', bloqueio: 'anel',
  },
  {
    id: 'savana', nome: 'Savana', nota: 'Erva seca, ocre e o sol baixo da tarde.', familia: 'natureza', modo: 'claro',
    claro: p(42, 0.4, '#A3620F', { luz: 0.92 }),
    escuro: p(38, 0.25, '#E8A84A', { luz: 0.08 }),
    fonte: 'outfit', inicio: 'inteligente', bloqueio: 'linha',
  },
  {
    id: 'deserto', nome: 'Deserto', nota: 'Areia clara e terracota, com muito espaço.', familia: 'natureza', modo: 'claro',
    claro: p(30, 0.45, '#B4532F', { luz: 0.93 }),
    escuro: p(25, 0.25, '#F08C64', { luz: 0.08 }),
    fonte: 'outfit', densidade: 'espacosa', superficie: 'vidro', inicio: 'widgets', bloqueio: 'papel',
  },
  {
    id: 'floresta', nome: 'Floresta', nota: 'Verde escuro de folhagem e verde vivo de rebento.', familia: 'natureza', modo: 'escuro',
    claro: p(140, 0.25, '#1F7A45', { luz: 0.93 }),
    escuro: p(150, 0.3, '#45C97E', { luz: 0.06 }),
    inicio: 'inteligente', bloqueio: 'foto',
  },

  /* Angola -------------------------------------------------------------------------------- */
  {
    id: 'luanda', nome: 'Luanda', nota: 'Céu do fim da tarde sobre a baía, do violeta ao coral.', familia: 'angola', modo: 'escuro',
    claro: p(330, 0.25, '#C2452F', { luz: 0.94 }),
    escuro: p(265, 0.35, '#FF7A59', { luz: 0.08 }),
    fonte: 'outfit', superficie: 'vidro', inicio: 'widgets', bloqueio: 'foto',
  },
  {
    id: 'kalandula', nome: 'Kalandula', nota: 'Água que cai em espuma branca sobre rocha verde.', familia: 'angola', modo: 'escuro',
    claro: p(175, 0.3, '#0E7C74', { luz: 0.93 }),
    escuro: p(180, 0.35, '#3DD6C6', { luz: 0.07 }),
    superficie: 'vidro', inicio: 'inteligente', bloqueio: 'linha',
  },
  {
    id: 'namibe', nome: 'Namibe', nota: 'Dunas quentes, céu limpo e o verde raro do deserto.', familia: 'angola', modo: 'claro',
    claro: p(28, 0.5, '#B0502C', { luz: 0.92 }),
    escuro: p(25, 0.3, '#F09A6B', { luz: 0.08 }),
    fonte: 'grotesca', densidade: 'espacosa', inicio: 'widgets', bloqueio: 'papel', semente: '#C0603A',
  },
  {
    id: 'benguela', nome: 'Benguela', nota: 'Areia da praia e azul do Atlântico ao meio-dia.', familia: 'angola', modo: 'claro',
    claro: p(45, 0.35, '#0F62A8', { luz: 0.94 }),
    escuro: p(210, 0.3, '#5AA8F0', { luz: 0.08 }),
    fonte: 'outfit', raio: 'amplo', inicio: 'paginas', bloqueio: 'semana',
  },
  {
    id: 'mussulo', nome: 'Mussulo', nota: 'Água calma da restinga, turquesa e branco.', familia: 'angola', modo: 'claro',
    claro: p(185, 0.35, '#007F86', { luz: 0.95 }),
    escuro: p(185, 0.3, '#43D1D9', { luz: 0.07 }),
    raio: 'amplo', superficie: 'vidro', inicio: 'widgets', bloqueio: 'data',
  },
  {
    id: 'tundavala', nome: 'Tundavala', nota: 'Pedra avermelhada da fenda e nevoeiro do vale.', familia: 'angola', modo: 'escuro',
    claro: p(15, 0.2, '#A3402A', { luz: 0.92 }),
    escuro: p(12, 0.18, '#E2694A', { luz: 0.08 }),
    fonte: 'grotesca', titulos: 'grotesca', raio: 'suave', inicio: 'inteligente', bloqueio: 'semana',
  },

  /* Terminal ------------------------------------------------------------------------------ */
  {
    id: 'fosforo-verde', nome: 'Fósforo Verde', nota: 'Ecrã de terminal antigo: letra mono e verde a brilhar.', familia: 'terminal', modo: 'escuro',
    claro: p(120, 0.2, '#11772E', { luz: 0.93 }),
    escuro: p(130, 0.4, '#33FF66', { luz: 0.03, fixo: { ink: '#C8FFD4', soft: '#9BE8AE', muted: '#6FC285' } }),
    fonte: 'mono', titulos: 'corpo', raio: 'recto', icones: 'pontos', superficie: 'contorno', movimento: 'reduzido', inicio: 'minimal', bloqueio: 'minimo',
  },
  {
    id: 'fosforo-ambar', nome: 'Fósforo Âmbar', nota: 'Terminal cor de âmbar, quente e fácil para os olhos.', familia: 'terminal', modo: 'escuro',
    claro: p(38, 0.3, '#9A5A00', { luz: 0.93 }),
    escuro: p(35, 0.4, '#FFB000', { luz: 0.03, fixo: { ink: '#FFE2A8', soft: '#F0C878', muted: '#C99A4A' } }),
    fonte: 'mono', titulos: 'corpo', raio: 'recto', icones: 'pontos', superficie: 'contorno', movimento: 'reduzido', inicio: 'minimal', bloqueio: 'linha',
  },
  {
    id: 'consola', nome: 'Consola', nota: 'Azul-marinho de editor de código, ciano e letra mono.', familia: 'terminal', modo: 'escuro',
    claro: p(215, 0.2, '#0B6FA3', { luz: 0.95 }),
    escuro: p(220, 0.35, '#4FD6FF', { luz: 0.1 }),
    fonte: 'mono', titulos: 'grotesca', raio: 'suave', inicio: 'grelha', bloqueio: 'grelha',
  },

  /* Pastel -------------------------------------------------------------------------------- */
  {
    id: 'pessego', nome: 'Pêssego', nota: 'Fundo cor de pêssego e coral suave.', familia: 'pastel', modo: 'claro',
    claro: p(20, 0.75, '#C24E36', { luz: 0.94 }),
    escuro: p(20, 0.2, '#FF9F86', { luz: 0.09 }),
    fonte: 'outfit', titulos: 'grotesca', raio: 'amplo', superficie: 'plano', inicio: 'widgets', bloqueio: 'data',
  },
  {
    id: 'lavanda', nome: 'Lavanda', nota: 'Lilás claro, como um campo de alfazema.', familia: 'pastel', modo: 'claro',
    claro: p(260, 0.6, '#6B4BC4', { luz: 0.95 }),
    escuro: p(260, 0.2, '#C2ADFF', { luz: 0.09 }),
    fonte: 'outfit', titulos: 'grotesca', raio: 'amplo', superficie: 'plano', inicio: 'paginas', bloqueio: 'anel',
  },
  {
    id: 'menta', nome: 'Menta', nota: 'Verde-água fresco e cantos redondos.', familia: 'pastel', modo: 'claro',
    claro: p(160, 0.45, '#0E7A5E', { luz: 0.94 }),
    escuro: p(160, 0.2, '#7FE3C2', { luz: 0.08 }),
    fonte: 'outfit', titulos: 'grotesca', raio: 'amplo', superficie: 'plano', inicio: 'widgets', bloqueio: 'semana',
  },

  /* Monocromáticos por cor ---------------------------------------------------------------- */
  {
    id: 'mono-azul', nome: 'Só Azul', nota: 'Tudo em tons do mesmo azul, do fundo ao destaque.', familia: 'mono',
    claro: p(218, 0.45, '#1E50C8', { luz: 0.94 }),
    escuro: p(218, 0.4, '#7EA6FF', { luz: 0.07 }),
    inicio: 'grelha', bloqueio: 'grelha',
  },
  {
    id: 'mono-verde', nome: 'Só Verde', nota: 'Tudo em tons do mesmo verde.', familia: 'mono',
    claro: p(145, 0.35, '#18794A', { luz: 0.93 }),
    escuro: p(145, 0.35, '#6EDB9E', { luz: 0.06 }),
    inicio: 'widgets', bloqueio: 'semana',
  },
  {
    id: 'mono-violeta', nome: 'Só Violeta', nota: 'Tudo em tons do mesmo violeta.', familia: 'mono',
    claro: p(275, 0.4, '#7036C8', { luz: 0.94 }),
    escuro: p(275, 0.35, '#C59BFF', { luz: 0.07 }),
    inicio: 'widgets', bloqueio: 'anel',
  },
  {
    id: 'mono-laranja', nome: 'Só Laranja', nota: 'Tudo em tons do mesmo laranja.', familia: 'mono',
    claro: p(25, 0.55, '#B8470E', { luz: 0.93 }),
    escuro: p(25, 0.4, '#FF9A5C', { luz: 0.06 }),
    inicio: 'widgets', bloqueio: 'data',
  },
];

export const TEMAS: Tema[] = ESPECS.map(construirTema);
export const TEMA_ORIGEM = 'fdaie';

export const temaPorId = (id: string | null | undefined): Tema | undefined => TEMAS.find((t) => t.id === id);

/** Pesquisa por nome, descrição ou família, sem acentos nem maiúsculas. */
export function pesquisarTemas(q: string, lista: Tema[] = TEMAS, familia?: Familia | null): Tema[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const k = fold(q.trim());
  return lista.filter((t) => (!familia || t.familia === familia) && (!k || fold(`${t.nome} ${t.nota} ${t.familia}`).includes(k)));
}

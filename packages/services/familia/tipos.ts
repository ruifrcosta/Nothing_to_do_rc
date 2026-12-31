// Família: tipos partilhados pela lógica pura, pelo servidor e pela app (apps/familia).
// Desenho e regras de consentimento em docs/FAMILIA.md.

/** Papel de cada pessoa na família. O organizador criou a família; adultos e crianças entram por convite. */
export type Papel = 'organizador' | 'adulto' | 'crianca';
export const PAPEIS: readonly Papel[] = ['organizador', 'adulto', 'crianca'];

/**
 * O que um membro pode partilhar. Cada função é aceite no telefone do próprio membro, uma a uma.
 * localizacao: última posição; bateria: nível e carga; lugares: avisos de chegada e saída de lugares combinados;
 * checkin: pedidos de "cheguei bem"; uso: tempo de ecrã por app (crianças); limites: tempo diário por app ou
 * categoria (crianças); deitar: hora de deitar (crianças); filtro: filtro de conteúdo por DNS (crianças);
 * aprovacoes: pedir autorização para apps novas ou mais tempo (crianças).
 */
export type Funcao = 'localizacao' | 'bateria' | 'lugares' | 'checkin' | 'uso' | 'limites' | 'deitar' | 'filtro' | 'aprovacoes';
export const FUNCOES: readonly Funcao[] = ['localizacao', 'bateria', 'lugares', 'checkin', 'uso', 'limites', 'deitar', 'filtro', 'aprovacoes'];

/** Funções que se podem pedir a um adulto. As outras são só para crianças. */
export const FUNCOES_ADULTO: readonly Funcao[] = ['localizacao', 'bateria', 'lugares', 'checkin'];

/** Texto curto de cada função, para a interface. */
export const NOME_FUNCAO: Record<Funcao, string> = {
  localizacao: 'Localização',
  bateria: 'Bateria',
  lugares: 'Avisos de chegada e saída',
  checkin: 'Pedidos de "cheguei bem"',
  uso: 'Tempo de ecrã por app',
  limites: 'Limites de tempo nas apps',
  deitar: 'Hora de deitar',
  filtro: 'Filtro de conteúdo',
  aprovacoes: 'Pedidos de autorização',
};

/** Explicação simples do que cada função mostra à família. */
export const EXPLICA_FUNCAO: Record<Funcao, string> = {
  localizacao: 'A família vê onde está o seu telefone, actualizado de tempos a tempos. O histórico guarda 7 dias e apaga-se sozinho.',
  bateria: 'A família vê a percentagem da bateria e se o telefone está a carregar.',
  lugares: 'A família recebe um aviso quando chega ou sai de um lugar combinado, como a escola ou casa.',
  checkin: 'A família pode pedir-lhe um "cheguei bem". Responde só se quiser.',
  uso: 'A família vê quanto tempo usou cada app hoje. Nunca vê o que escreveu, as mensagens nem o ecrã.',
  limites: 'As apps escolhidas fecham quando acaba o tempo do dia. Vê sempre quanto tempo falta e pode pedir mais.',
  deitar: 'À hora combinada, só ficam abertas as apps sempre permitidas, como o telefone.',
  filtro: 'Sites para adultos ficam bloqueados pelo filtro de DNS do NOTHING, neste telefone.',
  aprovacoes: 'Pode pedir autorização para usar uma app bloqueada ou para ter mais tempo. A família aprova ou recusa.',
};

/** Estado do consentimento de um membro para uma função. */
export type EstadoConsentimento = 'nao_pedido' | 'pedido' | 'aceite' | 'recusado' | 'pausado' | 'terminado';

export type Consentimento = {
  funcao: Funcao;
  estado: EstadoConsentimento;
  /** Hora da última mudança (ms). */
  em: number;
  /** Pausa até esta hora (ms); sem valor, a pausa dura até o membro retomar. */
  ate?: number | null;
  /** Quem pediu (identificador da conta), quando estado = pedido. */
  pedidoPor?: string | null;
};

export type Membro = {
  userId: string;
  nome: string;
  papel: Papel;
  activo: boolean;
  entrouEm: number;
  /** Chave pública X25519 da Família (Base64), fixada neste telefone. */
  chave?: string | null;
  /** A chave mudou desde que foi fixada neste telefone: nada é aceite até confirmar. */
  chaveMudou?: boolean;
};

export type Ponto = { lat: number; lon: number };

export type Lugar = {
  id: string;
  nome: string;
  lat: number;
  lon: number;
  /** Raio em metros (50 a 2000). */
  raio: number;
  chegada: boolean;
  saida: boolean;
  /** Membros a que o lugar se aplica; vazio = todos os que partilham lugares. */
  membros: string[];
};

export type Categoria = 'jogos' | 'social' | 'video' | 'musica' | 'fotografia' | 'noticias' | 'mapas' | 'produtividade' | 'outras';
export const CATEGORIAS: readonly Categoria[] = ['jogos', 'social', 'video', 'musica', 'fotografia', 'noticias', 'mapas', 'produtividade', 'outras'];
export const NOME_CATEGORIA: Record<Categoria, string> = {
  jogos: 'Jogos', social: 'Redes sociais', video: 'Vídeo', musica: 'Música e áudio', fotografia: 'Fotografia',
  noticias: 'Notícias', mapas: 'Mapas', produtividade: 'Produtividade', outras: 'Outras',
};

/** Janela da hora de deitar, em "HH:MM" no fuso do telefone da criança. Pode passar a meia-noite. */
export type Deitar = { inicio: string; fim: string; dias: number[] };

/** Regras de tempo de uma criança, definidas por um responsável com o conhecimento da criança. */
export type Politica = {
  v: 1;
  crianca: string;
  actualizada: number;
  /** Minutos por dia, por pacote Android. */
  porApp: Record<string, number>;
  /** Minutos por dia, por categoria. */
  porCategoria: Partial<Record<Categoria, number>>;
  /** Minutos por dia em todas as apps com limite (sem contar as sempre permitidas). */
  total: number | null;
  deitar: Deitar | null;
  /** Sempre permitidas, mesmo sem tempo e à hora de deitar. */
  sempre: string[];
  /** Precisam de autorização antes de abrir. */
  bloqueadas: string[];
  /** Tempo extra aprovado, por dia ("AAAA-MM-DD"). alvo: pacote, categoria ou "total". */
  extra: { alvo: string; minutos: number; dia: string }[];
  /** Pacotes autorizados depois de um pedido. */
  autorizadas: string[];
};

export type Pedido = {
  id: string;
  de: string;
  tipo: 'app' | 'tempo';
  pacote: string | null;
  nomeApp: string | null;
  minutos: number | null;
  /** Categoria da app (para o tempo extra valer no limite da categoria). */
  categoria?: Categoria | null;
  nota: string | null;
  em: number;
  /** null enquanto espera. */
  aprovado: boolean | null;
  decididoPor?: string | null;
};

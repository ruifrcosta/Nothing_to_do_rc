import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Centro próprio do NOTHING (centro/*.kt, módulo PontoCentro): centro de notificações e controlo desenhado em
 * nativo por cima de qualquer app, com as cores do tema do NOTHING, aberto ao puxar do topo do ecrã.
 * Usa um serviço de acessibilidade próprio (CentroService), que não lê o ecrã. Não existe na versão para a
 * Play Store nem nas apps autónomas: aí shade.available() é false. Explicação em docs/TEMA-SISTEMA.md.
 */

/** Pacote do tema enviado ao centro (packages/services/centro/tema.ts). Cores em #RRGGBB, medidas em dp. */
export type CentroTemaPayload = {
  v: 1;
  nome: string;
  modo: 'light' | 'dark';
  fundo: string; cartao: string; tinta: string; suave: string; apagado: string; linha: string;
  destaque: string; sobreDestaque: string; perigo: string;
  raioS: number; raioM: number; raioL: number; pilula: boolean;
  traco: number; densidade: number;
  /** 'propria': a letra própria do FDAIE (ficheiros Propria-Regular e Propria-Bold), docs/PERSONALIZAR.md. */
  fonte: 'sistema' | 'grotesca' | 'outfit' | 'plex' | 'mono' | 'propria';
  titulosPontos: boolean; pontos: boolean;
  superficie: 'cartao' | 'plano' | 'contorno' | 'vidro';
  movimento: 'completo' | 'reduzido' | 'nenhum';
};

export type CentroZona = 'toda' | 'esquerda' | 'direita';
export type CentroOpcoes = { zona: CentroZona; noBloqueio: boolean; conteudoNoBloqueio: boolean; livreEmEcraCompleto: boolean };

/** O que cada controlo faz ao toque (CentroLogica.kt, Modo). */
export type CentroModo = 'directo' | 'pedido' | 'painel' | 'definicoes' | 'autorizar' | 'indisponivel';
export type CentroCapacidade = { id: string; nome: string; modo: CentroModo; texto: string; nota: string };

export type CentroEstadoNative = {
  /** O serviço existe nesta compilação (falta na versão Play e nas apps autónomas). */
  disponivel: boolean;
  /** Ligado em Definições, Acessibilidade. */
  servico: boolean;
  aCorrer: boolean;
  /** Ligado no NOTHING (a margem de toque aparece quando o serviço corre). */
  ligado: boolean;
  /** A margem de toque está no ecrã agora. */
  activo: boolean;
  aberto: boolean;
  acessoNotificacoes: boolean;
  escreverDefinicoes: boolean;
  dndAutorizado: boolean;
  sdk: number;
  fabricante: string;
  opcoes: CentroOpcoes;
  /** Nome do tema guardado no telefone. */
  tema: string;
  capacidades: CentroCapacidade[];
};

type CentroNative = {
  estado(): CentroEstadoNative;
  ligar(on: boolean): CentroEstadoNative;
  abrirConfiguracao(): boolean;
  abrirAcessoNotificacoes(): boolean;
  abrirEscreverDefinicoes(): boolean;
  abrirNaoIncomodar(): boolean;
  definirTema(payload: CentroTemaPayload): boolean;
  definirOpcoes(opcoes: Partial<CentroOpcoes>): CentroOpcoes;
  abrir(): boolean;
  fechar(): boolean;
};

export const PontoCentro: CentroNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<CentroNative>('PontoCentro') : null;

const safe = <T,>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };

/** A presença do serviço não muda com a app a correr (vem do manifesto): lê-se uma vez. */
let disponivel: boolean | null = null;

/** Interface do centro próprio para o resto do NOTHING. Nenhuma função lança. */
export const shade = {
  /** O centro existe nesta instalação (Android, versão fora da Play Store, launcher). */
  available(): boolean {
    if (disponivel === null) disponivel = !!PontoCentro && safe(() => PontoCentro!.estado().disponivel, false);
    return disponivel;
  },
  status(): CentroEstadoNative | null {
    return PontoCentro ? safe(() => PontoCentro!.estado(), null) : null;
  },
  /** Liga o centro no NOTHING. Se o serviço ainda não está ligado nas definições, quem chama usa openSetup. */
  enable(): CentroEstadoNative | null {
    return PontoCentro ? safe(() => PontoCentro!.ligar(true), null) : null;
  },
  disable(): CentroEstadoNative | null {
    return PontoCentro ? safe(() => PontoCentro!.ligar(false), null) : null;
  },
  /** Abre Definições, Acessibilidade, no serviço do centro. Mostre antes a explicação. */
  openSetup(): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.abrirConfiguracao(), false);
  },
  openNotificationAccess(): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.abrirAcessoNotificacoes(), false);
  },
  openWriteSettings(): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.abrirEscreverDefinicoes(), false);
  },
  openDndAccess(): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.abrirNaoIncomodar(), false);
  },
  /** Guarda o tema no telefone (o centro abre com ele mesmo antes de o NOTHING arrancar). true se mudou. */
  setTheme(payload: CentroTemaPayload): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.definirTema(payload), false);
  },
  setOptions(o: Partial<CentroOpcoes>): CentroOpcoes | null {
    return PontoCentro ? safe(() => PontoCentro!.definirOpcoes(o), null) : null;
  },
  /** Abre o centro de uma vez. false se não está ligado ou o serviço não corre. */
  open(): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.abrir(), false);
  },
  close(): boolean {
    return !!PontoCentro && safe(() => PontoCentro!.fechar(), false);
  },
};

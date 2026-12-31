import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Família (familia/*.kt, módulo NothingFamilia): partilha da localização e da bateria por um serviço em primeiro
 * plano com notificação sempre visível, avisos de lugares, leitura do tempo de ecrã (UsageStatsManager, com a
 * autorização da própria pessoa) e limites de tempo nas apps no telefone da criança. Só existe nas compilações
 * Android com o módulo registado; noutros casos é null e a app explica o que falta. Desenho em docs/FAMILIA.md.
 * Os argumentos compostos vão em JSON para não depender da conversão de registos do Expo.
 */

export type FamiliaEstadoNativo = {
  versao: number;
  /** O serviço de partilha está a correr (com a notificação visível). */
  servico: boolean;
  localizacao: 'nao' | 'aproximada' | 'exacta';
  segundoPlano: boolean;
  /** Acesso ao uso das apps (Definições, Acesso de utilização). */
  uso: boolean;
  /** Serviço de limites (Definições, Acessibilidade) ligado. */
  guarda: boolean;
  /** Pode mostrar o ecrã de limite por cima das outras apps. */
  sobrepor: boolean;
  bateria: { nivel: number; carga: boolean };
  semOptimizacao: boolean;
  /** Fornecedor de localização combinado do Android (Android 12 ou superior). */
  fundido: boolean;
};

export type FamiliaNativo = {
  version(): number;
  estado(): FamiliaEstadoNativo;
  /** Liga ou actualiza o serviço. config: JSON de ConfigPartilha (packages/services/familia/nativo.ts). */
  iniciar(config: string): boolean;
  parar(): boolean;
  /** Lê e esvazia a fila de leituras e eventos guardados pelo serviço (JSON de uma lista). */
  pendentes(): string;
  localizacaoAgora(timeoutMs: number): Promise<{ lat: number; lon: number; precisao: number | null; t: number } | null>;
  /** Eventos de uso entre duas horas (JSON de [{ p, t, k }]). Vazio sem o acesso ao uso. */
  usoEventos(desde: number, ate: number): Promise<string>;
  /** Nome e categoria de cada pacote (JSON de [{ p, nome, cat }]). */
  apps(pacotes: string): string;
  /** Apps que abrem pela gaveta (JSON de [{ p, nome, cat }]). */
  appsInstaladas(): Promise<string>;
  /** Regras de tempo para o telefone desta criança (JSON da política, ou "" para desligar). */
  definirRegras(politica: string): boolean;
  /** Abre um ecrã das Definições: uso, acessibilidade, sobrepor, bateria, localizacao, notificacoes, app. */
  abrirDefinicoes(qual: string): boolean;
  addListener(evento: 'onPendente', fn: (e: { n: number }) => void): { remove(): void };
};

export const NothingFamilia: FamiliaNativo | null = Platform.OS === 'android' ? requireOptionalNativeModule<FamiliaNativo>('NothingFamilia') : null;

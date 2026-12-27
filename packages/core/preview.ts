import { Platform } from 'react-native';

// Adaptador da pré-visualização web publicada como página de demonstração.
// Nessa página o navegador bloqueia pedidos a outros servidores, por isso:
// o assistente usa a capacidade "sample" e o chat usa a capacidade "room".
// Fora dessa página tudo isto devolve null e a app usa as suas fontes normais.

type ClaudeGlobal = { use: (name: string) => Promise<any> };

const g: any = typeof globalThis !== 'undefined' ? globalThis : {};

/** Avaliado no momento: a página de demonstração pode injectar window.claude depois do arranque. */
export const isPreview = () => Platform.OS === 'web' && typeof (g.claude as ClaudeGlobal | undefined)?.use === 'function';

const cache = new Map<string, Promise<any>>();
export function getCapability(name: 'sample' | 'room'): Promise<any> {
  if (!isPreview()) return Promise.resolve(null);
  if (!cache.has(name)) cache.set(name, (g.claude as ClaudeGlobal).use(name).catch(() => null));
  return cache.get(name)!;
}

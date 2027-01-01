import { AppState } from 'react-native';
import { MODELS, prefill, warmUp, type LlmState } from '@nothing/core/llm';
import { readDeviceSpecs, type DeviceSpecs } from '@nothing/core/device';
import { agentSystem } from './prompt';

/*
 * Preparar o agente antes do pedido: carregar o modelo e ler já o início fixo do prompt do agente, para a
 * primeira resposta não esperar pela leitura do ficheiro nem pelo sistema. Chama-se ao abrir o chat do FDAIE
 * e ao abrir a barra do ecrã inicial. Só com a app à frente e memória livre suficiente.
 */

/**
 * Só pré-carrega o modelo com memória livre para ele e mais metade, sem aviso de pouca memória do Android.
 * Sem números do aparelho (versão antiga da app), não pré-carrega: o modelo carrega no primeiro pedido.
 */
export function canWarm(modelBytes: number, d: Pick<DeviceSpecs, 'availRam' | 'lowMemory' | 'lowRamDevice'> | null): boolean {
  if (!d || d.lowMemory || d.lowRamDevice || d.availRam == null || modelBytes <= 0) return false;
  return d.availRam > modelBytes * 1.5 + 300 * 1048576;
}

/** Prefixo fixo de todos os pedidos do agente (o que fica em cache), na língua escolhida. */
export const agentPrefix = () => [{ role: 'system' as const, content: agentSystem() }];

let preparing: Promise<boolean> | null = null;

/** Carrega o modelo e lê o prefixo do agente. Devolve true se ficou pronto. Nunca lança erro. */
export function prepararAgente(llm: LlmState, o: { safe?: boolean } = {}): Promise<boolean> {
  if (llm.status !== 'ready' || o.safe || AppState.currentState !== 'active') return Promise.resolve(false);
  if (preparing) return preparing;
  const bytes = MODELS.find((m) => m.id === llm.id)?.bytes ?? 0;
  preparing = (async () => {
    try {
      const d = await readDeviceSpecs();
      if (!canWarm(bytes, d)) return false;
      await warmUp();
      await prefill(agentPrefix());
      return true;
    } catch { return false; } finally { preparing = null; }
  })();
  return preparing;
}

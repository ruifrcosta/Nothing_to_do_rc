/*
 * Passos da configuração que só o launcher tem: o modelo do FDAIE (as apps autónomas não trazem o motor dos modelos).
 * Importado por launcher/shell.ts, antes de a moldura montar o assistente.
 */
import { registerSetupProvider } from '@nothing/services/setup';
import { refreshLlm } from '@nothing/core/llm';

registerSetupProvider('modelo', {
  read: async () => (await refreshLlm()).status === 'ready',
  open: ({ go }) => go('assistant', 'models'),
});

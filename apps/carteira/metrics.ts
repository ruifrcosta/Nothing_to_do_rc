import { registerMetric, type Point } from '@nothing/services/dados/metrics';
import { getWallet, txInBase } from './store';

/*
 * Despesas da Carteira no registo de métricas do NOTHING: o agente responde a "quanto gastei esta semana" e a
 * camada de dados vê tendências, sem importar a app. Valores na moeda principal; despesas em moedas sem câmbio
 * conhecido ficam fora (sem rede não há taxas guardadas).
 */

let done = false;
export function registerWalletMetrics() {
  if (done) return;
  done = true;
  registerMetric({
    id: 'carteira.despesas', label: 'Despesas na moeda principal', unit: '', app: 'wallet', daily: 'sum', higherIsBetter: false,
    read: async (days) => {
      try {
        const w = await getWallet();
        const from = Date.now() - days * 86_400_000;
        const pts: Point[] = [];
        for (const t of w.txs) {
          if (t.type !== 'despesa') continue;
          const at = Date.parse(`${t.date}T12:00:00`);
          if (!Number.isFinite(at) || at < from) continue;
          const v = txInBase(t, w.accounts, w.prefs.base, null);
          if (v != null) pts.push({ t: at, v });
        }
        return pts;
      } catch { return []; }
    },
  });
}
registerWalletMetrics();


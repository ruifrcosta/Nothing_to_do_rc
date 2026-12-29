/*
 * Medidor de desempenho do agente: um modelo falso com tempos realistas de um telefone (Qwen2.5 1.5B Q4 em CPU)
 * conta as chamadas ao modelo, os tokens do pedido lidos, os reaproveitados da cache e os gerados.
 * Tempos: leitura do pedido a 60 tokens por segundo, geração a 10 tokens por segundo, 0,25 s por chamada.
 * A cache do llama.rn reaproveita o início do pedido igual ao anterior (só se lê a parte nova).
 */

export type Msg = { role: 'system' | 'user' | 'assistant'; content: string };

export const VEL_LEITURA = 60;
export const VEL_GERACAO = 10;
export const CUSTO_CHAMADA_S = 0.25;

/** Tokens aproximados de um texto em português (Qwen: cerca de 3,3 caracteres por token). */
export const tokens = (s: string) => Math.ceil(String(s ?? '').length / 3.3);

/** Pedido como o modelo o lê (formato ChatML do Qwen). */
export const render = (msgs: Msg[]) => `${msgs.map((m) => `<|im_start|>${m.role}\n${m.content}<|im_end|>\n`).join('')}<|im_start|>assistant\n`;

const commonPrefix = (a: string, b: string) => { let i = 0; const n = Math.min(a.length, b.length); while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++; return i; };

export type Chamada = { lidos: number; reaproveitados: number; gerados: number; s: number };

export class Medidor {
  chamadas: Chamada[] = [];
  private anterior = '';
  /** Regista uma chamada: o pedido e o texto gerado. */
  registar(msgs: Msg[], saida: string) {
    const p = render(msgs);
    const igual = commonPrefix(this.anterior, p);
    const total = tokens(p);
    const reaproveitados = Math.min(total, Math.floor(igual / 3.3));
    const lidos = total - reaproveitados;
    const gerados = tokens(saida);
    this.anterior = p + saida;
    this.chamadas.push({ lidos, reaproveitados, gerados, s: lidos / VEL_LEITURA + gerados / VEL_GERACAO + CUSTO_CHAMADA_S });
  }
  /** Leitura antecipada (n_predict 0): o pedido fica em cache sem gerar. Não conta como chamada do pedido. */
  preencher(msgs: Msg[]) { this.anterior = render(msgs); }
  resumo() {
    const sum = (k: keyof Chamada) => this.chamadas.reduce((s, c) => s + c[k], 0);
    return { chamadas: this.chamadas.length, lidos: sum('lidos'), reaproveitados: sum('reaproveitados'), gerados: sum('gerados'), segundos: Math.round(sum('s') * 10) / 10 };
  }
}

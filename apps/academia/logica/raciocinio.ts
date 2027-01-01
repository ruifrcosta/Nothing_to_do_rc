// Jogo Raciocínio: sequências numéricas, matrizes 3 por 3 e grelhas lógicas, todas geradas pela semente e
// adaptadas ao nível. Treina as tarefas treinadas; não promete subir o QI (docs/ACADEMIA.md).
import type { Rng } from './rng';
import type { Pergunta } from './tipos';

const base = (id: string, nivel: number) => ({ id: `raciocinio:${id}`, jogo: 'raciocinio' as const, competencia: 'raciocinio' as const, nivel, fontes: [] });

function opcoesNumero(rng: Rng, certa: number, perto: number[]): { opcoes: string[]; certa: number } {
  const set = new Set<number>();
  for (const v of perto) if (v !== certa && Number.isFinite(v) && Math.abs(v) < 1e7) set.add(v);
  let k = 1;
  while (set.size < 3) { const v = certa + k * (k % 2 ? 1 : -1) * rng.inteiro(1, 4); if (v !== certa) set.add(v); k++; }
  const todas = rng.baralhar([certa, ...rng.baralhar([...set]).slice(0, 3)]);
  return { opcoes: todas.map(String), certa: todas.indexOf(certa) };
}

/** Sequência de 5 termos e o 6.º por descobrir. */
export function sequencia(rng: Rng, nivel: number): Pergunta {
  const tipos: Record<number, string[]> = { 1: ['soma'], 2: ['soma', 'produto'], 3: ['alternada', 'quadrados', 'produto'], 4: ['diferencas', 'fibonacci', 'alternada'], 5: ['duplicar-somar', 'diferencas', 'fibonacci'] };
  const tipo = rng.escolher(tipos[Math.min(5, Math.max(1, nivel))]);
  let t: number[] = [];
  let regra = '';
  let perto: number[] = [];
  if (tipo === 'soma') {
    const a = rng.inteiro(1, 30); const d = rng.inteiro(2, 9) * (nivel > 1 && rng.real() < 0.3 ? -1 : 1);
    t = Array.from({ length: 6 }, (_, i) => a + i * d); regra = `Soma ${d} a cada termo.`;
    perto = [t[5] + d, t[5] - 1, t[4] + d + 1];
  } else if (tipo === 'produto') {
    const a = rng.inteiro(1, 6); const q = rng.inteiro(2, 3);
    t = Array.from({ length: 6 }, (_, i) => a * q ** i); regra = `Multiplica por ${q} a cada termo.`;
    perto = [t[4] + (t[4] - t[3]), t[5] + q, t[4] * (q + 1)];
  } else if (tipo === 'alternada') {
    const a = rng.inteiro(1, 20), b = rng.inteiro(20, 60), da = rng.inteiro(2, 6), db = -rng.inteiro(2, 6);
    t = Array.from({ length: 6 }, (_, i) => (i % 2 === 0 ? a + (i / 2) * da : b + ((i - 1) / 2) * db)); regra = `Duas sequências intercaladas: uma soma ${da}, a outra subtrai ${-db}.`;
    perto = [t[4] + da, t[3] + 2 * db, t[5] - db];
  } else if (tipo === 'quadrados') {
    const c = rng.inteiro(-3, 5), s = rng.inteiro(1, 4);
    t = Array.from({ length: 6 }, (_, i) => (i + s) ** 2 + c); regra = `Quadrados de ${s} a ${s + 5}${c ? `, ${c > 0 ? 'mais' : 'menos'} ${Math.abs(c)}` : ''}.`;
    perto = [t[5] + 1, t[4] + (t[4] - t[3]), (s + 6) ** 2 + c];
  } else if (tipo === 'diferencas') {
    const a = rng.inteiro(1, 12), d = rng.inteiro(1, 5), e = rng.inteiro(1, 4);
    t = [a]; for (let i = 1; i < 6; i++) t.push(t[i - 1] + d + (i - 1) * e); regra = `As diferenças crescem ${e} de cada vez.`;
    perto = [t[4] + (t[4] - t[3]), t[5] + e, t[5] - e];
  } else if (tipo === 'fibonacci') {
    const a = rng.inteiro(1, 5), b = rng.inteiro(2, 8);
    t = [a, b]; for (let i = 2; i < 6; i++) t.push(t[i - 1] + t[i - 2]); regra = 'Cada termo é a soma dos dois anteriores.';
    perto = [t[4] + (t[4] - t[3]), t[4] * 2, t[5] + 1];
  } else {
    const a = rng.inteiro(1, 5), k = rng.inteiro(1, 4);
    t = [a]; for (let i = 1; i < 6; i++) t.push(i % 2 ? t[i - 1] * 2 : t[i - 1] + k); regra = `Alterna: duplica, depois soma ${k}.`;
    perto = [t[4] + k, t[4] * 2 + k, t[5] + k];
  }
  const o = opcoesNumero(rng, t[5], perto);
  return { ...base(`seq:${tipo}:${t.join(',')}`, nivel), tipo: 'escolha', enunciado: 'Que número vem a seguir?', detalhe: t.slice(0, 5).join('   '), ...o, explicacao: `${regra} Por isso vem ${t[5]}.` };
}

const FORMAS = ['●', '■', '▲', '◆'];
const VAZIAS = ['○', '□', '△', '◇'];
type Celula = { f: number; n: number; v: boolean };
const desenhar = (c: Celula) => (c.v ? VAZIAS : FORMAS)[c.f].repeat(c.n);

/** Matriz 3 por 3 com uma regra por linha e por coluna; falta a última célula. */
export function matriz(rng: Rng, nivel: number): Pergunta {
  const nv = Math.min(5, Math.max(2, nivel));
  const formas = rng.baralhar([0, 1, 2, 3]).slice(0, 3);
  const latim = (r: number, c: number, desvio: number) => (r + c + desvio) % 3;
  const d1 = rng.inteiro(0, 2), d2 = rng.inteiro(0, 2), d3 = rng.inteiro(0, 2);
  const cel = (r: number, c: number): Celula => {
    if (nv === 2) return { f: formas[r], n: c + 1, v: false };
    if (nv === 3) return { f: formas[latim(r, c, d1)], n: r + 1, v: false };
    if (nv === 4) return { f: formas[latim(r, c, d1)], n: latim(r, 2 * c, d2) + 1, v: false };
    return { f: formas[latim(r, c, d1)], n: latim(r, 2 * c, d2) + 1, v: latim(2 * r, c, d3) === 0 };
  };
  const grelha: string[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) grelha.push(r === 2 && c === 2 ? '?' : desenhar(cel(r, c)));
  const certa = cel(2, 2);
  const erradas: Celula[] = [
    { ...certa, f: formas[(formas.indexOf(certa.f) + 1) % 3] },
    { ...certa, n: (certa.n % 3) + 1 },
    nv === 5 ? { ...certa, v: !certa.v } : { ...certa, f: formas[(formas.indexOf(certa.f) + 2) % 3], n: ((certa.n + 1) % 3) + 1 },
  ];
  const txt = [desenhar(certa), ...new Set(erradas.map(desenhar).filter((x) => x !== desenhar(certa)))].slice(0, 4);
  const todas = rng.baralhar(txt);
  const regra = nv === 2 ? 'Cada linha tem uma forma e a quantidade sobe da esquerda para a direita.'
    : nv === 3 ? 'Cada forma aparece uma vez por linha e por coluna; a quantidade é a da linha.'
    : nv === 4 ? 'Forma e quantidade aparecem uma vez por linha e por coluna.'
    : 'Forma, quantidade e preenchimento seguem cada um a sua regra de linha e coluna.';
  return { ...base(`mat:${nv}:${grelha.join('|')}`, nv), tipo: 'escolha', enunciado: 'Que célula completa a matriz?', grelha, opcoes: todas, certa: todas.indexOf(desenhar(certa)), explicacao: `${regra} Falta ${desenhar(certa)}.` };
}

const PESSOAS = ['Ana', 'Bruno', 'Carla', 'Dário'];
const TECNOLOGIAS = ['React', 'Python', 'Postgres', 'Expo'];
const CIDADES = ['Luanda', 'Benguela', 'Huambo', 'Lubango'];

function permutacoes(n: number): number[][] {
  if (n === 1) return [[0]];
  const out: number[][] = [];
  for (const p of permutacoes(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

type Pista = { tipo: 'usa' | 'nao-usa' | 'vive' | 'nao-vive' | 'liga' | 'nao-liga'; a: number; b: number };
const cumpre = (t: number[], c: number[], p: Pista) => {
  switch (p.tipo) {
    case 'usa': return t[p.a] === p.b;
    case 'nao-usa': return t[p.a] !== p.b;
    case 'vive': return c[p.a] === p.b;
    case 'nao-vive': return c[p.a] !== p.b;
    case 'liga': return c[t.indexOf(p.a)] === p.b;
    case 'nao-liga': return c[t.indexOf(p.a)] !== p.b;
  }
};
const textoPista = (p: Pista) => {
  switch (p.tipo) {
    case 'usa': return `${PESSOAS[p.a]} usa ${TECNOLOGIAS[p.b]}.`;
    case 'nao-usa': return `${PESSOAS[p.a]} não usa ${TECNOLOGIAS[p.b]}.`;
    case 'vive': return `${PESSOAS[p.a]} vive em ${CIDADES[p.b]}.`;
    case 'nao-vive': return `${PESSOAS[p.a]} não vive em ${CIDADES[p.b]}.`;
    case 'liga': return `Quem usa ${TECNOLOGIAS[p.a]} vive em ${CIDADES[p.b]}.`;
    case 'nao-liga': return `Quem usa ${TECNOLOGIAS[p.a]} não vive em ${CIDADES[p.b]}.`;
  }
};

/** Grelha lógica com solução única: pessoas, tecnologias e cidades. */
export function grelhaLogica(rng: Rng, nivel: number): Pergunta {
  const n = nivel >= 4 ? 4 : 3;
  const perms = permutacoes(n);
  const t = rng.escolher(perms);
  const c = rng.escolher(perms);
  const tipos: Pista['tipo'][] = nivel >= 4 ? ['nao-usa', 'nao-vive', 'liga', 'nao-liga', 'usa'] : ['usa', 'nao-usa', 'vive', 'nao-vive', 'liga'];
  const todas: Pista[] = [];
  for (const tipo of tipos) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const p: Pista = { tipo, a, b };
    if (cumpre(t, c, p)) todas.push(p);
  }
  const candidatos = () => perms.flatMap((pt) => perms.map((pc) => [pt, pc] as const));
  const unicas = (ps: Pista[]) => candidatos().filter(([pt, pc]) => ps.every((p) => cumpre(pt, pc, p))).length;
  // Junta pistas ao acaso até a solução ser única e depois tira as que sobram.
  const pistas: Pista[] = [];
  for (const p of rng.baralhar(todas)) {
    if (unicas(pistas) === 1) break;
    pistas.push(p);
  }
  for (let i = pistas.length - 1; i >= 0; i--) {
    const sem = pistas.filter((_, j) => j !== i);
    if (unicas(sem) === 1) pistas.splice(i, 1);
  }
  const pessoa = rng.inteiro(0, n - 1);
  const perguntaCidade = rng.real() < 0.5;
  const certaTxt = perguntaCidade ? CIDADES[c[pessoa]] : TECNOLOGIAS[t[pessoa]];
  const lista = (perguntaCidade ? CIDADES : TECNOLOGIAS).slice(0, n);
  const ops = rng.baralhar(lista);
  const solucao = PESSOAS.slice(0, n).map((x, i) => `${x}: ${TECNOLOGIAS[t[i]]}, ${CIDADES[c[i]]}`).join('; ');
  return {
    ...base(`logica:${n}:${t.join('')}:${c.join('')}:${pessoa}:${perguntaCidade ? 'c' : 't'}`, Math.max(3, nivel)),
    tipo: 'escolha',
    enunciado: `${PESSOAS.slice(0, n).join(', ')} usam cada um uma tecnologia diferente e vivem em cidades diferentes. ${perguntaCidade ? `Onde vive ${PESSOAS[pessoa]}?` : `Que tecnologia usa ${PESSOAS[pessoa]}?`}`,
    detalhe: pistas.map(textoPista).join('\n'),
    opcoes: ops,
    certa: ops.indexOf(certaTxt),
    explicacao: `Só uma distribuição cumpre todas as pistas: ${solucao}.`,
  };
}

/** Ronda de raciocínio: mistura dos três, com o nível a subir ligeiramente a meio. */
export function rondaRaciocinio(rng: Rng, nivel: number, n = 8): Pergunta[] {
  const out: Pergunta[] = [];
  const geradores = [sequencia, matriz, sequencia, grelhaLogica];
  for (let i = 0; i < n; i++) {
    const nv = Math.min(5, nivel + (i >= n / 2 && nivel < 5 && i % 3 === 0 ? 1 : 0));
    const g = geradores[i % geradores.length];
    out.push(g(rng.ramo(`r${i}`), nv));
  }
  return out;
}

// ---------- Memória dupla (dual n-back) ----------

export const LETRAS = ['C', 'H', 'K', 'L', 'Q', 'R', 'S', 'T'];
export type PassoNBack = { pos: number; letra: string };
export type RespostaNBack = [boolean, boolean];

/** Sequência com cerca de 30% de alvos em cada modalidade, nunca alvos por acaso a mais. */
export function sequenciaNBack(rng: Rng, n: number, passos = 20): PassoNBack[] {
  const total = passos + n;
  const out: PassoNBack[] = [];
  for (let i = 0; i < total; i++) {
    if (i < n) { out.push({ pos: rng.inteiro(0, 8), letra: rng.escolher(LETRAS) }); continue; }
    const ant = out[i - n];
    const alvoPos = rng.real() < 0.3;
    const alvoLetra = rng.real() < 0.3;
    let pos = ant.pos;
    if (!alvoPos) { do pos = rng.inteiro(0, 8); while (pos === ant.pos); }
    let letra = ant.letra;
    if (!alvoLetra) { do letra = rng.escolher(LETRAS); while (letra === ant.letra); }
    out.push({ pos, letra });
  }
  return out;
}

export type ResultadoNBack = { acertos: number; falhas: number; falsos: number; alvos: number; nota: number; certas: number; total: number };

/** respostas[i] diz se a pessoa marcou "mesma posição" e "mesma letra" no passo i (a partir de n). */
export function pontuarNBack(seq: readonly PassoNBack[], n: number, respostas: readonly RespostaNBack[]): ResultadoNBack {
  let acertos = 0, falhas = 0, falsos = 0, alvos = 0, naoAlvos = 0, certas = 0, total = 0;
  for (let i = n; i < seq.length; i++) {
    const r = respostas[i - n] ?? [false, false];
    const alvo: [boolean, boolean] = [seq[i].pos === seq[i - n].pos, seq[i].letra === seq[i - n].letra];
    for (const k of [0, 1]) {
      total++;
      const marcou = r[k] === true;
      if (alvo[k]) { alvos++; if (marcou) { acertos++; certas++; } else falhas++; }
      else { naoAlvos++; if (marcou) falsos++; else certas++; }
    }
  }
  const taxa = (alvos ? acertos / alvos : 1) - (naoAlvos ? falsos / naoAlvos : 0);
  return { acertos, falhas, falsos, alvos, nota: Math.max(0, Math.round(taxa * 100)), certas, total };
}

import { load, save } from '@nothing/core/storage';
import { fold } from './texto';

/*
 * Perfil pessoal do FDAIE: só o que a pessoa disse explicitamente sobre si ("chamo-me Ana", "a minha filha
 * chama-se Nzinga", "trabalho no Belas Business Park", "o meu ginásio é o Kilamba Fitness", "prefiro respostas curtas").
 * Nada é deduzido nem lido de páginas ou mensagens. Fica no telefone (chave fdaie:perfil), aparece em
 * O que o FDAIE aprendeu, onde se corrige ou apaga, e serve para perceber "à minha filha" ou "ao trabalho".
 * Palavras-passe, PIN, códigos, números de cartões e de documentos nunca são guardados.
 */

export type PessoaPerfil = { relacao: string; nome: string };
export type LugarPerfil = { tipo: string; valor: string };
export type Perfil = {
  nome?: string;
  tratamento?: string;
  profissao?: string;
  pessoas: PessoaPerfil[];
  lugares: LugarPerfil[];
  preferencias: string[];
  actualizado: number;
};

export const perfilVazio = (): Perfil => ({ pessoas: [], lugares: [], preferencias: [], actualizado: 0 });

const KEY = 'fdaie:perfil';
export async function carregarPerfil(): Promise<Perfil> {
  const p = await load<Perfil | null>(KEY, null);
  return limparPerfil(p);
}
export async function guardarPerfil(p: Perfil) { await save(KEY, limparPerfil(p)); }

/** Valida um perfil lido do disco (campos em falta, tipos errados). */
export function limparPerfil(p: Partial<Perfil> | null | undefined): Perfil {
  const s = (x: unknown, n = 80) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : undefined);
  return {
    nome: s(p?.nome, 40), tratamento: s(p?.tratamento, 40), profissao: s(p?.profissao),
    pessoas: (Array.isArray(p?.pessoas) ? p!.pessoas : []).filter((x) => x && s(x.relacao) && s(x.nome)).slice(0, 30).map((x) => ({ relacao: s(x.relacao, 30)!, nome: s(x.nome, 40)! })),
    lugares: (Array.isArray(p?.lugares) ? p!.lugares : []).filter((x) => x && s(x.tipo) && s(x.valor)).slice(0, 20).map((x) => ({ tipo: s(x.tipo, 30)!, valor: s(x.valor)! })),
    preferencias: (Array.isArray(p?.preferencias) ? p!.preferencias : []).map((x) => s(x, 120)).filter((x): x is string => !!x).slice(0, 20),
    actualizado: typeof p?.actualizado === 'number' ? p.actualizado : 0,
  };
}

// ------------------------------------------------------------------ segredos: nunca guardados

const SEGREDO = /\b(senhas?|palavras?[- ]passes?|password|passwords|pin|pins|codigos? (?:do|de|da) (?:cartao|banco|acesso|multibanco|seguranca|desbloqueio)|cvv|cvc|numero do cartao|cartao de credito|iban|nib|swift|bi|bilhete de identidade|passaporte|nif|carta de conducao|contribuinte|seguranca social|seed|frase de recuperacao|chave privada|token|api key)\b/;
export const RECUSA_SEGREDO = 'Não guardo palavras-passe, PIN, códigos, números de cartões nem de documentos. Guarde-os num gestor de palavras-passe, no próprio telefone.';

/** A frase pede para guardar um segredo (palavra-passe, PIN, número de documento ou de cartão)? */
export function pedeSegredo(texto: string): boolean {
  const f = fold(texto);
  const guardar = /^(?:lembra-te|lembra te|lembre-se|guarda|grava|memoriza|anota|fica a saber|o meu|a minha|os meus|as minhas)\b/.test(f);
  if (!guardar) return false;
  return SEGREDO.test(f) || /\d[\d\s.-]{7,}\d/.test(f) && /\b(numero|n\.?o|codigo|conta|cartao)\b/.test(f);
}

// ------------------------------------------------------------------ declarações

const RELACOES = ['filha', 'filho', 'filhas', 'filhos', 'mulher', 'esposa', 'marido', 'namorada', 'namorado', 'mae', 'pai', 'irma', 'irmao', 'avo', 'tia', 'tio', 'prima', 'primo', 'chefe', 'sogra', 'sogro', 'cunhada', 'cunhado', 'amiga', 'amigo', 'sobrinha', 'sobrinho', 'neta', 'neto', 'afilhada', 'afilhado', 'secretaria', 'secretario', 'professora', 'professor', 'treinador', 'treinadora', 'medico', 'medica', 'vizinha', 'vizinho', 'socio', 'socia', 'colega'];
const ACENTOS: Record<string, string> = { mae: 'mãe', irma: 'irmã', irmao: 'irmão', avo: 'avó', medico: 'médico', medica: 'médica', secretaria: 'secretária', secretario: 'secretário', socio: 'sócio', socia: 'sócia' };
const LUGARES = ['casa', 'trabalho', 'escritorio', 'ginasio', 'escola', 'igreja', 'dojo', 'academia', 'clube', 'universidade', 'faculdade', 'farmacia', 'mercado', 'supermercado', 'banco', 'hospital', 'clinica'];
const LUGAR_ACENTO: Record<string, string> = { escritorio: 'escritório', ginasio: 'ginásio', farmacia: 'farmácia', clinica: 'clínica' };

const REL = `(${RELACOES.join('|')})(?:\\s+(mais nova|mais novo|mais velha|mais velho|do meio))?`;
const FEM = (r: string) => /a$|^mae$|^avo$|^mulher$/.test(r);
const nomeProprio = (s: string) => s.trim().replace(/[.!?,;]+$/, '').split(/\s+/).map((w) => (/^(da|de|do|dos|das|e)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
const tiraPrefixo = (f: string) => f.replace(/^(?:lembra-te|lembra te|lembre-se|guarda|memoriza|fica a saber|sabias|toma nota)(?: de)?(?: que)?\s+/, '');

export type Declaracao = { perfil: Perfil; resposta: string } | { recusa: string };

/** Parte do original correspondente ao fim do texto sem acentos (o mesmo comprimento nos dois). */
const fimDe = (orig: string, f: string, parte: string) => (orig.length === f.length ? orig.slice(orig.length - parte.length) : parte);

/**
 * Lê uma declaração da pessoa sobre si. Devolve o perfil actualizado e a resposta, uma recusa (segredos) ou
 * null quando a frase não é uma declaração. Não guarda nada: quem chama guarda (guardarPerfil).
 */
export function lerDeclaracao(texto: string, p: Perfil, now = Date.now()): Declaracao | null {
  const orig0 = String(texto ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
  if (!orig0) return null;
  if (pedeSegredo(orig0)) return { recusa: RECUSA_SEGREDO };
  const f0 = fold(orig0);
  const f = tiraPrefixo(f0);
  const orig = orig0.slice(orig0.length - f.length);
  const novo = (mud: Partial<Perfil>, resposta: string): Declaracao => ({ perfil: { ...p, ...mud, actualizado: now }, resposta: `Fica guardado: ${resposta}. Pode ver e corrigir em O que o FDAIE aprendeu.` });

  let m = f.match(/^(?:chamo-me|o meu nome e|meu nome e|o meu nome é)\s+([a-z' -]{2,40})$/);
  if (m) { const nome = nomeProprio(fimDe(orig, f, m[1])); return novo({ nome }, `chama-se ${nome}`); }
  m = f.match(/^(?:trata-me|trate-me|chama-me)\s+por\s+([a-z' -]{2,40})$/);
  if (m) { const t = nomeProprio(fimDe(orig, f, m[1])); return novo({ tratamento: t }, `trato-o por ${t}`); }

  // Família e pessoas próximas: "a minha filha chama-se Nzinga", "o meu chefe é o Sr. Mbala".
  m = f.match(new RegExp(`^(?:a minha|o meu|minha|meu)\\s+${REL}\\s+(?:chama-se|se chama|e o|e a|e)\\s+([a-z' .-]{2,40})$`));
  if (m) {
    const relacao = `${ACENTOS[m[1]] ?? m[1]}${m[2] ? ` ${m[2]}` : ''}`;
    const nome = nomeProprio(fimDe(orig, f, m[3]).replace(/^(?:o|a)\s+/i, ''));
    const pessoas = [...p.pessoas.filter((x) => !(fold(x.relacao) === fold(relacao) && (fold(x.nome) === fold(nome) || !m![2] && !/s$/.test(m![1])))), { relacao, nome }];
    return novo({ pessoas }, `${FEM(m[1]) ? 'a sua' : 'o seu'} ${relacao} chama-se ${nome}`);
  }

  // Lugares: "trabalho no Belas Business Park", "moro no Kilamba", "o meu ginásio é o Kilamba Fitness".
  m = f.match(/^(?:vivo|moro)\s+(?:em|no|na|nos|nas)\s+(.{2,80})$/);
  if (m) { const v = fimDe(orig, f, m[1]); return novo({ lugares: comLugar(p.lugares, 'casa', v) }, `mora em ${v}`); }
  m = f.match(/^trabalho\s+como\s+(.{2,60})$/);
  if (m) { const v = fimDe(orig, f, m[1]); return novo({ profissao: v }, `trabalha como ${v}`); }
  m = f.match(/^trabalho\s+(?:em|no|na|nos|nas|para a|para o)\s+(.{2,80})$/);
  if (m) { const v = fimDe(orig, f, m[1]); return novo({ lugares: comLugar(p.lugares, 'trabalho', v) }, `trabalha em ${v}`); }
  m = f.match(new RegExp(`^(?:o meu|a minha|meu|minha)\\s+(${LUGARES.join('|')})\\s+(?:e|fica)\\s+(?:em |no |na |o |a )?(.{2,80})$`));
  if (m) {
    const tipo = LUGAR_ACENTO[m[1]] ?? m[1];
    const v = fimDe(orig, f, m[2]);
    return novo({ lugares: comLugar(p.lugares, tipo, v) }, `${/a$/.test(m[1]) ? 'a sua' : 'o seu'} ${tipo} é ${v}`);
  }
  m = f.match(/^prefiro\s+(.{3,100})$/);
  if (m) { const v = fimDe(orig, f, m[1]); return novo({ preferencias: [...p.preferencias.filter((x) => fold(x) !== fold(v)), v].slice(-20) }, `prefere ${v}`); }

  // Esquecer: "esquece a minha filha", "esquece o meu trabalho", "esquece o meu nome".
  m = f0.match(/^esquece\s+(?:o meu|a minha|os meus|as minhas)\s+([a-z ]{2,30})$/);
  if (m) {
    const w = m[1].trim();
    if (w === 'nome') return { perfil: { ...p, nome: undefined, actualizado: now }, resposta: 'Esqueci o seu nome.' };
    const pessoas = p.pessoas.filter((x) => fold(x.relacao) !== w);
    const lugares = p.lugares.filter((x) => fold(x.tipo) !== w);
    if (pessoas.length === p.pessoas.length && lugares.length === p.lugares.length) return null;
    return { perfil: { ...p, pessoas, lugares, actualizado: now }, resposta: `Esqueci: ${w}.` };
  }
  return null;
}

function comLugar(l: LugarPerfil[], tipo: string, valor: string): LugarPerfil[] {
  return [...l.filter((x) => fold(x.tipo) !== fold(tipo)), { tipo, valor: valor.trim() }];
}

/** Linhas para mostrar ("Nome: Ana", "Filha: Nzinga", "Trabalho: Belas Business Park, na Talatona"). */
export function perfilLinhas(p: Perfil): { chave: string; texto: string }[] {
  const out: { chave: string; texto: string }[] = [];
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (p.nome) out.push({ chave: 'nome', texto: `Nome: ${p.nome}` });
  if (p.tratamento) out.push({ chave: 'tratamento', texto: `Tratar por: ${p.tratamento}` });
  if (p.profissao) out.push({ chave: 'profissao', texto: `Profissão: ${p.profissao}` });
  p.pessoas.forEach((x, i) => out.push({ chave: `pessoa:${i}`, texto: `${cap(x.relacao)}: ${x.nome}` }));
  p.lugares.forEach((x, i) => out.push({ chave: `lugar:${i}`, texto: `${cap(x.tipo)}: ${x.valor}` }));
  p.preferencias.forEach((x, i) => out.push({ chave: `pref:${i}`, texto: `Prefere ${x}` }));
  return out;
}

/** Apaga uma linha do perfil (chave de perfilLinhas). */
export function semLinha(p: Perfil, chave: string): Perfil {
  const [k, i] = chave.split(':');
  const n = Number(i);
  if (k === 'nome') return { ...p, nome: undefined };
  if (k === 'tratamento') return { ...p, tratamento: undefined };
  if (k === 'profissao') return { ...p, profissao: undefined };
  if (k === 'pessoa') return { ...p, pessoas: p.pessoas.filter((_, j) => j !== n) };
  if (k === 'lugar') return { ...p, lugares: p.lugares.filter((_, j) => j !== n) };
  if (k === 'pref') return { ...p, preferencias: p.preferencias.filter((_, j) => j !== n) };
  return p;
}

/** Corrige o valor de uma linha (o nome da pessoa, o lugar, a preferência). */
export function comLinha(p: Perfil, chave: string, valor: string): Perfil {
  const v = valor.trim().slice(0, 80);
  if (!v) return semLinha(p, chave);
  const [k, i] = chave.split(':');
  const n = Number(i);
  if (k === 'nome' || k === 'tratamento' || k === 'profissao') return { ...p, [k]: v };
  if (k === 'pessoa') return { ...p, pessoas: p.pessoas.map((x, j) => (j === n ? { ...x, nome: v } : x)) };
  if (k === 'lugar') return { ...p, lugares: p.lugares.map((x, j) => (j === n ? { ...x, valor: v } : x)) };
  if (k === 'pref') return { ...p, preferencias: p.preferencias.map((x, j) => (j === n ? v : x)) };
  return p;
}

/** Resumo curto para o modelo (só o que ajuda a responder). */
export function perfilContexto(p: Perfil): string {
  const l = perfilLinhas(p).map((x) => x.texto);
  return l.length ? l.slice(0, 10).join('; ') : '';
}

/**
 * Troca referências pessoais pelo que a pessoa disse: "à minha filha" passa a "à Nzinga"; "ao trabalho", em pedidos
 * de caminho, passa ao lugar de trabalho. Mantém o resto da frase como está.
 */
export function aplicarPerfil(texto: string, p: Perfil): string {
  let out = String(texto ?? '');
  if (!p.pessoas.length && !p.lugares.length) return out;
  for (const x of p.pessoas) {
    const r = fold(x.relacao).replace(/\s+/g, '\\s+');
    const re = new RegExp(`(^|\\s)(?:(à|a|ao|para a|para o|pra|pro|da|do|com a|com o)\\s+)?(?:minha|meu)\\s+${r}(?=$|[\\s,.?!])`, 'i');
    const f = fold(out);
    const m = f.match(re);
    if (m && m.index !== undefined) {
      const prep = m[2] ? `${out.slice(m.index + m[1].length, m.index + m[1].length + m[2].length)} ` : '';
      out = `${out.slice(0, m.index)}${m[1]}${prep}${x.nome}${out.slice(m.index + m[0].length)}`;
    }
  }
  if (/\b(chego|chegar|vou|ir|rota|caminho|distancia|demora|leva|levo|navega|direcoes)\b/.test(fold(out))) {
    for (const l of p.lugares) {
      const t = fold(l.tipo);
      const re = new RegExp(`\\b(?:ao|para o|pro|pra o|ate ao|a|para|pra|ate)\\s+(?:minha\\s+|meu\\s+)?${t}\\b`);
      const f = fold(out);
      const m = f.match(re);
      if (m && m.index !== undefined) out = `${out.slice(0, m.index)}a ${l.valor}${out.slice(m.index + m[0].length)}`;
    }
  }
  return out;
}

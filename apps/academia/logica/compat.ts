// Jogo Compatibilidades: perguntas geradas a partir das tabelas verificadas do pacote conteudo/compatibilidades.json.
// Cada pergunta diz de onde vem o facto e quando foi verificado. Nenhuma resposta é inventada: as opções erradas são
// valores de outras linhas da mesma tabela.
import PACOTE from '../conteudo/compatibilidades.json';
import type { Rng } from './rng';
import type { Competencia, Fonte, Pergunta } from './tipos';

export type PacoteCompat = typeof PACOTE;
export const COMPAT = PACOTE;

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** "2027-04" passa a "Abril de 2027". */
export function mesAno(s: string): string {
  const [a, m] = s.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${MESES[m - 1]} de ${a}` : s;
}

/** Compara versões "22.13.0" e "20.9": negativo, zero ou positivo. */
export function compararVersoes(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
/** "22.13.0" passa a "22.13". */
const curta = (v: string) => v.replace(/\.0$/, '');

function fonte(p: PacoteCompat, id: string): Fonte {
  const f = (p.fontes as Record<string, Fonte>)[id];
  return f ?? { nome: id, url: '' };
}
/** "2025-10-21" passa a "21 de Outubro de 2025". */
export function dataLonga(s: string): string {
  const [a, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d ? `${d} de ${MESES[m - 1]} de ${a}` : s;
}
const verificado = (p: PacoteCompat, data?: string) => (data ? `Publicado a ${dataLonga(data)}, verificado a ${dataLonga(p.verificado)}.` : `Verificado a ${dataLonga(p.verificado)}.`);

/** Opções únicas com a certa num lugar escolhido pela semente. */
function opcoes(rng: Rng, certa: string, erradas: string[], n = 4): { opcoes: string[]; certa: number } {
  const unicas = [...new Set(erradas.filter((e) => e !== certa))];
  const escolhidas = rng.baralhar(unicas).slice(0, n - 1);
  const todas = rng.baralhar([certa, ...escolhidas]);
  return { opcoes: todas, certa: todas.indexOf(certa) };
}

type Gerador = { id: string; nivel: number; competencia: Competencia; gerar: (rng: Rng, p: PacoteCompat) => Pergunta | null };

const base = (id: string, nivel: number, competencia: Competencia) => ({ id: `compat:${id}`, jogo: 'compat' as const, nivel, competencia, tipo: 'escolha' as const });

export const GERADORES: Gerador[] = [
  {
    id: 'rn-expo', nivel: 1, competencia: 'mobile',
    gerar: (rng, p) => {
      const e = rng.escolher(p.expo);
      const o = opcoes(rng, e.rn, p.expo.map((x) => x.rn));
      return { ...base(`rn-expo:${e.sdk}`, 1, 'mobile'), enunciado: `Que versão do React Native acompanha o Expo SDK ${e.sdk}?`, ...o,
        explicacao: `O Expo SDK ${e.sdk} foi feito para o React Native ${e.rn}. Usar outra versão obriga a excluir o react-native da validação do expo install e parte módulos nativos. ${verificado(p, e.data)}`, fontes: [fonte(p, e.fonte)] };
    },
  },
  {
    id: 'react-expo', nivel: 2, competencia: 'mobile',
    gerar: (rng, p) => {
      const com = p.expo.filter((x) => x.react);
      const e = rng.escolher(com);
      const o = opcoes(rng, e.react!, [...com.map((x) => x.react!), '18.2.0', '19.2.0']);
      return { ...base(`react-expo:${e.sdk}`, 2, 'mobile'), enunciado: `Que versão do React usa o Expo SDK ${e.sdk}?`, ...o,
        explicacao: `O Expo SDK ${e.sdk} fixa o React ${e.react} com o React Native ${e.rn}. O React e o react-dom têm de ter exactamente a mesma versão. ${verificado(p, e.data)}`, fontes: [fonte(p, e.fonte)] };
    },
  },
  {
    id: 'node-min', nivel: 2, competencia: 'backend',
    gerar: (rng, p) => {
      const alvos = [
        ...p.expo.filter((x) => x.node).map((x) => ({ nome: `Expo SDK ${x.sdk}`, node: x.node!, fonte: x.fonte, data: x.data })),
        ...p.next.map((x) => ({ nome: `Next.js ${x.versao}`, node: x.node, fonte: x.fonte, data: x.data })),
      ];
      const a = rng.escolher(alvos);
      const todas = [...alvos.map((x) => curta(x.node)), '18.0', '20.0', '22.0', '24.3'];
      const o = opcoes(rng, curta(a.node), todas);
      return { ...base(`node-min:${a.nome}`, 2, 'backend'), enunciado: `Qual é a versão mínima do Node.js para o ${a.nome}?`, ...o,
        explicacao: `O ${a.nome} pede o Node.js ${curta(a.node)} ou superior. Com uma versão mais antiga, a instalação ou a compilação falham. ${verificado(p, a.data)}`, fontes: [fonte(p, a.fonte)] };
    },
  },
  {
    id: 'node-corre', nivel: 3, competencia: 'backend',
    gerar: (rng, p) => {
      const alvos = [
        ...p.expo.filter((x) => x.node).map((x) => ({ nome: `o Expo SDK ${x.sdk}`, node: x.node!, fonte: x.fonte })),
        ...p.next.map((x) => ({ nome: `o Next.js ${x.versao}`, node: x.node, fonte: x.fonte })),
        ...p.engines.map((x) => ({ nome: `o pacote ${x.pacote} ${x.versao}`, node: x.nodeMin, fonte: x.fonte })),
      ];
      const a = rng.escolher(alvos);
      const [M, m] = a.node.split('.').map(Number);
      // Uma versão logo abaixo do mínimo ou uma acima.
      const candidatas = [m > 0 ? `${M}.${m - 1}` : `${M - 2}.20`, `${M - 2}.${rng.inteiro(1, 18)}`, `${M}.${m + rng.inteiro(1, 6)}`, `${M + 2}.${rng.inteiro(0, 9)}`];
      const v = rng.escolher(candidatas);
      const corre = compararVersoes(v, a.node) >= 0;
      return { ...base(`node-corre:${a.nome}:${v}`, 3, 'backend'), enunciado: `Um projecto em Node.js ${v} consegue usar ${a.nome}?`, opcoes: ['Sim', 'Não'], certa: corre ? 0 : 1,
        explicacao: `${a.nome[0].toUpperCase()}${a.nome.slice(1)} pede o Node.js ${curta(a.node)} ou superior, por isso ${v} ${corre ? 'serve' : 'não serve'}. ${verificado(p)}`, fontes: [fonte(p, a.fonte)] };
    },
  },
  {
    id: 'node-fim', nivel: 2, competencia: 'cloud',
    gerar: (rng, p) => {
      const n = rng.escolher(p.node);
      const o = opcoes(rng, mesAno(n.fim), p.node.map((x) => mesAno(x.fim)));
      const hoje = p.verificado.slice(0, 7);
      const estado = n.fim <= hoje ? 'Já não recebe correcções de segurança: um servidor em produção deve mudar de versão.' : 'Até lá recebe correcções de segurança.';
      return { ...base(`node-fim:${n.versao}`, 2, 'cloud'), enunciado: `Até quando tem suporte o Node.js ${n.versao}?`, ...o,
        explicacao: `O Node.js ${n.versao} tem suporte até ${mesAno(n.fim)}. ${estado} ${verificado(p)}`, fontes: [fonte(p, n.fonte)] };
    },
  },
  {
    id: 'nova-arq-rn', nivel: 3, competencia: 'mobile',
    gerar: (rng, p) => {
      const c = p.novaArquitectura.rnSempreLigada;
      const o = opcoes(rng, c, ['0.76', '0.79', '0.81', '0.83', '0.86']);
      return { ...base('nova-arq-rn', 3, 'mobile'), enunciado: 'A partir de que versão do React Native deixa de ser possível desligar a Nova Arquitectura?', ...o,
        explicacao: `Desde o React Native ${c}, a Nova Arquitectura está sempre ligada; newArchEnabled a false deixa de ter efeito. ${verificado(p, p.novaArquitectura.data)}`, fontes: [fonte(p, p.novaArquitectura.fonte), fonte(p, 'expo-nova-arq')] };
    },
  },
  {
    id: 'nova-arq-expo', nivel: 3, competencia: 'mobile',
    gerar: (rng, p) => {
      const c = String(p.novaArquitectura.expoSemDesligar);
      const o = opcoes(rng, `SDK ${c}`, ['SDK 52', 'SDK 53', 'SDK 54', 'SDK 57']);
      return { ...base('nova-arq-expo', 3, 'mobile'), enunciado: 'Qual é o primeiro Expo SDK em que já não se pode desligar a Nova Arquitectura?', ...o,
        explicacao: `O SDK ${c} usa o React Native 0.83, que herda a Nova Arquitectura sempre ligada. Quem precisa da antiga fica no SDK 54 ou anterior e tem de migrar antes de subir. ${verificado(p)}`, fontes: [fonte(p, 'expo-nova-arq')] };
    },
  },
  {
    id: 'caminho', nivel: 4, competencia: 'mobile',
    gerar: (rng, p) => {
      const de = p.expo.find((x) => x.sdk === 54)!;
      const para = p.expo.find((x) => x.sdk === 58)!;
      const obrigatorios = [`Usar o Node.js ${curta(para.node!)} ou superior`, 'Ter a Nova Arquitectura ligada e a funcionar'];
      const certa = rng.escolher(obrigatorios);
      const o = opcoes(rng, certa, ['Voltar ao React 18', 'Desligar a Nova Arquitectura', 'Baixar o targetSdk para 33', 'Fixar o React Native 0.81 no package.json']);
      return { ...base(`caminho:54-58:${obrigatorios.indexOf(certa)}`, 4, 'mobile'), enunciado: `Qual destes passos é obrigatório para passar do Expo SDK ${de.sdk} para o ${para.sdk}?`, ...o,
        explicacao: `O SDK ${para.sdk} pede o Node.js ${curta(para.node!)} ou superior (o ${de.sdk} aceitava ${curta(de.node!)}) e, desde o SDK 55, a Nova Arquitectura não se desliga. As outras opções partem a actualização. ${verificado(p)}`, fontes: [fonte(p, para.fonte), fonte(p, 'expo-nova-arq')] };
    },
  },
  {
    id: 'ordem-actualizar', nivel: 4, competencia: 'mobile',
    gerar: (rng, p) => {
      const passos = [
        'Confirmar que a app corre com a Nova Arquitectura ligada',
        'Actualizar o Node.js para 22.13 ou superior',
        'Correr npx expo install expo@^58.0.0 --fix',
        'Correr npx expo-doctor e resolver os avisos',
        'Gerar de novo o projecto nativo e testar no telefone',
      ];
      const mostrados = rng.baralhar(passos);
      return { ...base('ordem-actualizar:54-58', 4, 'mobile'), tipo: 'ordem', enunciado: 'Ordene os passos para actualizar uma app do Expo SDK 54 para o 58.', opcoes: mostrados, certa: passos.map((s) => mostrados.indexOf(s)),
        explicacao: 'Primeiro o que o SDK novo exige (Nova Arquitectura e Node.js), depois o expo install com --fix, que alinha as dependências, o expo-doctor, que apanha o que ficou mal, e só no fim a compilação nativa. Assim cada erro aparece num passo só.', fontes: [fonte(p, 'expo-changelog-58'), fonte(p, 'expo-nova-arq')] };
    },
  },
  {
    id: 'android-regra', nivel: 2, competencia: 'mobile',
    gerar: (rng, p) => {
      const regras = p.android.filter((a) => a.api !== 36);
      const a = rng.escolher(regras);
      const o = opcoes(rng, `Android ${a.versao} (API ${a.api})`, p.android.map((x) => `Android ${x.versao} (API ${x.api})`));
      return { ...base(`android-regra:${a.api}`, 2, 'mobile'), enunciado: `Em que versão do Android entrou esta regra? ${a.facto}`, ...o,
        explicacao: `Regra do Android ${a.versao} (API ${a.api}). Vale para apps com targetSdk ${a.api} ou superior. ${verificado(p)}`, fontes: [fonte(p, a.fonte)] };
    },
  },
  {
    id: 'android-target', nivel: 3, competencia: 'mobile',
    gerar: (rng, p) => {
      const e = p.expo[0];
      const pergunta = rng.escolher(['targetSdk', 'compileSdk'] as const);
      const certa = String(pergunta === 'targetSdk' ? e.targetSdk : e.compileSdk);
      const o = opcoes(rng, certa, ['33', '34', '35', '36', '37']);
      return { ...base(`android-target:${e.sdk}:${pergunta}`, 3, 'mobile'), enunciado: `Que ${pergunta} usa o Expo SDK ${e.sdk}?`, ...o,
        explicacao: `O Expo SDK ${e.sdk} compila contra a API ${e.compileSdk} (compileSdk), aponta para a API ${e.targetSdk} (targetSdk) e corre a partir do Android ${e.androidMin}. ${verificado(p, e.data)}`, fontes: [fonte(p, e.fonte)] };
    },
  },
  {
    id: 'django-python', nivel: 3, competencia: 'backend',
    gerar: (rng, p) => {
      const d = rng.escolher(p.django);
      const todas = ['3.9', '3.10', '3.11', '3.12', '3.13', '3.14'];
      const fora = todas.filter((v) => !d.python.includes(v));
      const certa = rng.escolher(fora);
      const o = opcoes(rng, certa, d.python);
      return { ...base(`django-python:${d.versao}:${certa}`, 3, 'backend'), enunciado: `Qual destas versões do Python o Django ${d.versao} não suporta?`, ...o,
        explicacao: `O Django ${d.versao} suporta o Python ${d.python.join(', ')}. O ${certa} fica de fora. ${verificado(p)}`, fontes: [fonte(p, d.fonte)] };
    },
  },
  {
    id: 'next-ts', nivel: 3, competencia: 'frontend',
    gerar: (rng, p) => {
      const n = p.next.find((x) => x.typescript)!;
      const o = opcoes(rng, curta(n.typescript!), ['4.5', '4.9', '5.0', '5.5']);
      return { ...base(`next-ts:${n.versao}`, 3, 'frontend'), enunciado: `Que versão mínima do TypeScript pede o Next.js ${n.versao}?`, ...o,
        explicacao: `O Next.js ${n.versao} pede o TypeScript ${curta(n.typescript!)} ou superior e o Node.js ${curta(n.node)} ou superior; o Node.js 18 deixou de servir. ${verificado(p, n.data)}`, fontes: [fonte(p, n.fonte)] };
    },
  },
  {
    id: 'engine', nivel: 3, competencia: 'backend',
    gerar: (rng, p) => {
      const e = rng.escolher(p.engines);
      const o = opcoes(rng, curta(e.nodeMin), p.engines.map((x) => curta(x.nodeMin)).concat(['18.17', '20.19']));
      return { ...base(`engine:${e.pacote}`, 3, 'backend'), enunciado: `Que versão mínima do Node.js exige o ${e.pacote} ${e.versao}?`, ...o,
        explicacao: `O campo engines do ${e.pacote} ${e.versao} diz ${e.node}. ${verificado(p)}`, fontes: [fonte(p, e.fonte)] };
    },
  },
];

/** Perguntas de uma ronda: n perguntas à volta do nível pedido, sem repetir gerador enquanto houver outros. */
export function rondaCompat(rng: Rng, nivel: number, n = 8, p: PacoteCompat = COMPAT): Pergunta[] {
  const perto = GERADORES.filter((g) => Math.abs(g.nivel - nivel) <= 1);
  const lista = perto.length >= 4 ? perto : GERADORES;
  const out: Pergunta[] = [];
  const vistos = new Set<string>();
  let usados = rng.baralhar(lista);
  let tentativas = 0;
  while (out.length < n && tentativas++ < n * 12) {
    if (!usados.length) usados = rng.baralhar(lista);
    const g = usados.shift()!;
    const q = g.gerar(rng.ramo(`${g.id}:${tentativas}`), p);
    if (q && !vistos.has(q.id)) { vistos.add(q.id); out.push(q); }
  }
  return out;
}

/** Texto dos factos do pacote, para o Treinador responder só com o que está verificado. */
export function factosEmTexto(p: PacoteCompat = COMPAT): string[] {
  return [
    ...p.expo.map((e) => `Expo SDK ${e.sdk}: React Native ${e.rn}${e.react ? `, React ${e.react}` : ''}${e.node ? `, Node.js ${curta(e.node)} ou superior` : ''}.`),
    `React Native ${p.novaArquitectura.rnSempreLigada}: a Nova Arquitectura fica sempre ligada. Expo SDK ${p.novaArquitectura.expoSemDesligar} e seguintes não a deixam desligar.`,
    ...p.next.map((x) => `Next.js ${x.versao}: Node.js ${curta(x.node)} ou superior, React ${x.react}.`),
    ...p.node.map((x) => `Node.js ${x.versao}: suporte até ${mesAno(x.fim)}.`),
    ...p.django.map((x) => `Django ${x.versao}: Python ${x.python.join(', ')}.`),
    ...p.android.map((x) => `Android ${x.versao} (API ${x.api}): ${x.facto}`),
    ...p.engines.map((x) => `${x.pacote} ${x.versao}: Node.js ${x.node}.`),
  ];
}

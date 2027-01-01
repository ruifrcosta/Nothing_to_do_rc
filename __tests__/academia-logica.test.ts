/// <reference types="jest" />
// Academia FDAIE: lógica pura (semente, Glicko-2, FSRS, compatibilidades, arquitectura, agentes, raciocínio,
// pontuação, progressão e Treinador). Tudo isto corre também no servidor (db/neon/functions/academia).
import { criarRng, resumo } from '@nothing/app-academia/logica/rng';
import { actualizar, INICIAL, nivelPara, probabilidade, classificacaoDoNivel } from '@nothing/app-academia/logica/glicko2';
import { cartaoNovo, intervalo, notaDaResposta, paraRever, retencao, rever, type Nota } from '@nothing/app-academia/logica/fsrs';
import { COMPAT, GERADORES, compararVersoes, factosEmTexto, mesAno, rondaCompat } from '@nothing/app-academia/logica/compat';
import { BLOCOS, CENARIOS, avaliarArq, custoDe, limparMontagem, montagemDe } from '@nothing/app-academia/logica/arquitectura';
import { CENARIOS_AG, DESENHO_INICIAL, avaliarAgentes, limparDesenho } from '@nothing/app-academia/logica/agentes';
import { grelhaLogica, matriz, pontuarNBack, sequencia, sequenciaNBack } from '@nothing/app-academia/logica/raciocinio';
import { JOGOS_COM_RONDA, VERSAO_CONTEUDO, criarRonda, duracaoMinima, pontuar } from '@nothing/app-academia/logica/ronda';
import { ESTADO_INICIAL, diaDe, diasSeguidos, nivelDoXp, nomeMestria, normalizarEstado, registarFeynman, registarRevisao, registarRonda, xpDoNivel } from '@nothing/app-academia/logica/progresso';
import { TEMAS_FEYNMAN, avaliarLocal, plano, resumo as resumoTreino, validarReformulacao, validarRubricaModelo } from '@nothing/app-academia/logica/treinador';
import { certaPergunta, type Pergunta } from '@nothing/app-academia/logica/tipos';
import DIAG from '@nothing/app-academia/conteudo/diagnostico.json';

const BAD_CHARS = /[\u2013\u2014\u00b7\u00ab\u00bb]/;
const NEW_ORTHOGRAPHY = /\b(ação|ações|direção|ótimo|atualiz\w*|atual|atuais|coleção|seleção|proteção|fatura|faturação|arquitetura|eletrónic\w*|ativ\w*|efetiv\w*|exato|objetivo)\b/i;

describe('semente', () => {
  it('a mesma semente dá a mesma sequência e sementes diferentes dão outras', () => {
    const a = criarRng('abc'); const b = criarRng('abc'); const c = criarRng('abd');
    const xa = Array.from({ length: 20 }, () => a.real());
    expect(Array.from({ length: 20 }, () => b.real())).toEqual(xa);
    expect(Array.from({ length: 20 }, () => c.real())).not.toEqual(xa);
    for (const x of xa) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
  it('inteiro fica nos limites e baralhar mantém os elementos', () => {
    const r = criarRng(7);
    for (let i = 0; i < 500; i++) { const v = r.inteiro(3, 6); expect(v).toBeGreaterThanOrEqual(3); expect(v).toBeLessThanOrEqual(6); }
    expect(r.baralhar([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(resumo('fdaie')).toBe(resumo('fdaie'));
  });
  it('um ramo não depende do que o gerador principal já gastou', () => {
    const a = criarRng('s'); const b = criarRng('s'); b.real(); b.real();
    expect(a.ramo('x').real()).toBe(b.ramo('x').real());
  });
});

describe('Glicko-2', () => {
  it('reproduz o exemplo do documento de Glickman', () => {
    const r = actualizar({ r: 1500, rd: 200, vol: 0.06 }, [{ r: 1400, rd: 30, s: 1 }, { r: 1550, rd: 100, s: 0 }, { r: 1700, rd: 300, s: 0 }]);
    expect(r.r).toBeCloseTo(1464.06, 1);
    expect(r.rd).toBeCloseTo(151.52, 1);
    expect(r.vol).toBeCloseTo(0.05999, 4);
  });
  it('acertar sobe, falhar desce, e sem partidas só a incerteza cresce', () => {
    const q = classificacaoDoNivel(3);
    expect(actualizar(INICIAL, [{ ...q, s: 1 }]).r).toBeGreaterThan(1500);
    expect(actualizar(INICIAL, [{ ...q, s: 0 }]).r).toBeLessThan(1500);
    const p = actualizar({ r: 1600, rd: 60, vol: 0.06 }, []);
    expect(p.r).toBe(1600);
    expect(p.rd).toBeGreaterThan(60);
  });
  it('o nível recomendado sobe com a classificação e fica perto de 70% de acerto', () => {
    expect(nivelPara({ r: 900, rd: 80, vol: 0.06 })).toBe(1);
    expect(nivelPara({ r: 2300, rd: 80, vol: 0.06 })).toBe(5);
    const j = { r: 1700, rd: 80, vol: 0.06 };
    const n = nivelPara(j);
    expect(Math.abs(probabilidade(j, classificacaoDoNivel(n)) - 0.7)).toBeLessThan(0.2);
  });
});

describe('FSRS-5', () => {
  const DIA = 86_400_000;
  it('com retenção 0,9, o intervalo é a estabilidade e R(S, S) = 0,9', () => {
    expect(intervalo(10)).toBeCloseTo(10, 6);
    expect(retencao(10, 10)).toBeCloseTo(0.9, 6);
    expect(retencao(0, 5)).toBe(1);
  });
  it('num cartão novo, Fácil dá mais tempo do que Bem, Difícil e Errei', () => {
    const t = 1_000_000;
    const dias = (n: Nota) => (rever(cartaoNovo('x'), n, t).proxima - t) / DIA;
    expect(dias(1)).toBeLessThan(0.01);
    expect(dias(2)).toBeLessThanOrEqual(dias(3));
    expect(dias(3)).toBeLessThan(dias(4));
  });
  it('acertar faz a estabilidade crescer e falhar nunca a aumenta', () => {
    let c = rever(cartaoNovo('x'), 3, 0);
    const s1 = c.s;
    c = rever(c, 3, c.proxima);
    expect(c.s).toBeGreaterThan(s1);
    const lapso = rever(c, 1, c.proxima);
    expect(lapso.s).toBeLessThanOrEqual(c.s);
    expect(lapso.lapsos).toBe(1);
    expect(lapso.d).toBeGreaterThan(c.d);
  });
  it('os intervalos crescem com revisões certas seguidas e ficam dentro do máximo', () => {
    let c = cartaoNovo('y'); let t = 0; const ints: number[] = [];
    for (let i = 0; i < 8; i++) { c = rever(c, 3, t); ints.push(Math.round((c.proxima - t) / DIA)); t = c.proxima; }
    for (let i = 1; i < ints.length; i++) expect(ints[i]).toBeGreaterThanOrEqual(ints[i - 1]);
    expect(Math.max(...ints)).toBeLessThanOrEqual(365);
  });
  it('paraRever devolve os atrasados primeiro e a nota automática segue certo e tempo', () => {
    const a = { ...cartaoNovo('a'), proxima: 50 }; const b = { ...cartaoNovo('b'), proxima: 10 }; const c = { ...cartaoNovo('c'), proxima: 500 };
    expect(paraRever([a, b, c], 100).map((x) => x.id)).toEqual(['b', 'a']);
    expect(notaDaResposta(false, 100, 3)).toBe(1);
    expect(notaDaResposta(true, 1000, 3)).toBe(4);
    expect(notaDaResposta(true, 60_000, 3)).toBe(2);
    expect(notaDaResposta(true, 8000, 3)).toBe(3);
  });
});

function validarPergunta(p: Pergunta) {
  expect([p.id, p.opcoes.length >= 2]).toEqual([p.id, true]);
  expect([p.id, new Set(p.opcoes).size]).toEqual([p.id, p.opcoes.length]);
  if (p.tipo === 'escolha') {
    expect(typeof p.certa).toBe('number');
    expect([p.id, (p.certa as number) >= 0 && (p.certa as number) < p.opcoes.length]).toEqual([p.id, true]);
    expect(certaPergunta(p, p.certa)).toBe(true);
  } else {
    expect([...(p.certa as number[])].sort()).toEqual(p.opcoes.map((_, i) => i));
    expect(certaPergunta(p, p.certa)).toBe(true);
  }
  for (const s of [p.enunciado, p.explicacao, ...p.opcoes, p.detalhe ?? '']) {
    expect([p.id, s, BAD_CHARS.test(s)]).toEqual([p.id, s, false]);
    expect([p.id, s, NEW_ORTHOGRAPHY.test(s)]).toEqual([p.id, s, false]);
  }
  expect(p.nivel).toBeGreaterThanOrEqual(1);
  expect(p.nivel).toBeLessThanOrEqual(5);
}

describe('Compatibilidades', () => {
  it('cada facto tem uma fonte com endereço', () => {
    const fontes = COMPAT.fontes as Record<string, { url: string }>;
    const ids = [...COMPAT.expo, ...COMPAT.next, ...COMPAT.node, ...COMPAT.django, ...COMPAT.android, ...COMPAT.engines].map((x) => x.fonte);
    for (const id of ids) expect([id, /^https:\/\//.test(fontes[id]?.url ?? '')]).toEqual([id, true]);
    expect(COMPAT.verificado).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('os factos batem com os pacotes instalados neste repositório', () => {
    const expo = require('expo/package.json'); const rn = require('react-native/package.json'); const react = require('react/package.json');
    const e58 = COMPAT.expo.find((x) => x.sdk === 58)!;
    expect(expo.version.split('.')[0]).toBe('58');
    expect(rn.version.startsWith(e58.rn)).toBe(true);
    expect(react.version).toBe(e58.react);
    expect(COMPAT.engines.find((x) => x.pacote === 'expo')!.node).toBe(expo.engines.node);
    expect(COMPAT.engines.find((x) => x.pacote === 'react-native')!.node).toBe(rn.engines.node);
  });
  it('todos os geradores dão perguntas válidas em muitas sementes', () => {
    for (const g of GERADORES) for (let s = 0; s < 40; s++) {
      const p = g.gerar(criarRng(`${g.id}:${s}`), COMPAT);
      expect(p).not.toBeNull();
      validarPergunta(p!);
      expect(p!.fontes.length).toBeGreaterThan(0);
    }
  });
  it('a resposta certa sai das tabelas e não das opções erradas', () => {
    for (let s = 0; s < 30; s++) {
      const p = GERADORES.find((g) => g.id === 'rn-expo')!.gerar(criarRng(s), COMPAT)!;
      const sdk = Number(/SDK (\d+)/.exec(p.enunciado)![1]);
      expect(p.opcoes[p.certa as number]).toBe(COMPAT.expo.find((e) => e.sdk === sdk)!.rn);
    }
    const n = GERADORES.find((g) => g.id === 'node-corre')!;
    for (let s = 0; s < 60; s++) {
      const p = n.gerar(criarRng(s), COMPAT)!;
      const v = /Node\.js ([\d.]+) consegue/.exec(p.enunciado)![1];
      const min = /pede o Node\.js ([\d.]+)/.exec(p.explicacao)![1];
      expect(p.certa).toBe(compararVersoes(v, min) >= 0 ? 0 : 1);
    }
  });
  it('uma ronda tem 8 perguntas sem repetir e é igual com a mesma semente', () => {
    const a = rondaCompat(criarRng('x'), 3); const b = rondaCompat(criarRng('x'), 3);
    expect(a.length).toBe(8);
    expect(new Set(a.map((p) => p.id)).size).toBe(8);
    expect(b).toEqual(a);
  });
  it('datas e versões', () => {
    expect(mesAno('2027-04')).toBe('Abril de 2027');
    expect(compararVersoes('22.13.0', '22.9')).toBeGreaterThan(0);
    expect(compararVersoes('20.9', '20.9.0')).toBe(0);
    expect(factosEmTexto().some((f) => f.includes('Expo SDK 58: React Native 0.88'))).toBe(true);
  });
});

describe('Diagnóstico', () => {
  it('cada item é válido, em português e com explicação', () => {
    for (const it of DIAG.itens) {
      validarPergunta({ ...it, jogo: 'diag', tipo: 'escolha', competencia: it.competencia as any, fontes: [] });
      expect(it.explicacao.length).toBeGreaterThan(40);
    }
  });
});

describe('Arquitectura', () => {
  it('a solução de referência de cada cenário tira 90 ou mais e cabe no orçamento', () => {
    for (const c of CENARIOS) {
      const m = montagemDe(c.referencia);
      const a = avaliarArq(c, m);
      expect([c.id, a.total >= 90]).toEqual([c.id, true]);
      expect([c.id, custoDe(m) <= c.orcamento]).toEqual([c.id, true]);
      expect(a.partes.cobertura).toBe(100);
    }
  });
  it('os requisitos só pedem capacidades que algum bloco dá', () => {
    const caps = new Set(BLOCOS.flatMap((b) => b.da));
    for (const c of CENARIOS) for (const r of c.requisitos) expect([c.id, r.da, caps.has(r.da)]).toEqual([c.id, r.da, true]);
    for (const c of CENARIOS) for (const x of c.referencia) expect(BLOCOS.some((b) => b.id === x.split(':')[0])).toBe(true);
  });
  it('tirar blocos baixa a nota e explica o que falta', () => {
    const c = CENARIOS.find((x) => x.id === 'kilamba-entregas')!;
    const vazio = avaliarArq(c, {});
    expect(vazio.total).toBeLessThan(40);
    expect(vazio.notas.filter((n) => n.tipo === 'falta').length).toBe(c.requisitos.length);
    const semReplica = montagemDe(c.referencia.filter((x) => x !== 'replica'));
    const a = avaliarArq(c, semReplica);
    expect(a.partes.resiliencia).toBeLessThan(100);
    expect(a.notas.some((n) => /ponto único de falha/.test(n.texto))).toBe(true);
  });
  it('a fila sem consumidor e a réplica sem Postgres não contam', () => {
    const c = CENARIOS.find((x) => x.id === 'gateway-whatsapp')!;
    const so = avaliarArq(c, { fila: 1 });
    expect(so.notas.some((n) => /ninguém|trabalhador nem funções/.test(n.texto))).toBe(true);
    expect(avaliarArq(c, { replica: 1 }).notas.some((n) => /precisa de um Postgres/.test(n.texto))).toBe(true);
  });
  it('passar do orçamento baixa o custo e blocos desconhecidos são ignorados', () => {
    const c = CENARIOS.find((x) => x.id === 'academia-site')!;
    const caro = avaliarArq(c, { ...montagemDe(c.referencia), api: 3, replica: 1, pesquisa: 1 });
    expect(caro.partes.custo).toBeLessThan(100);
    expect(limparMontagem({ api: 2, hack: 9, cdn: 'x', cache: 99 })).toEqual({ api: 2, cache: 3 });
  });
});

describe('Agentes empresariais', () => {
  it('a referência de cada cenário tira 90 ou mais', () => {
    for (const c of CENARIOS_AG) expect([c.id, avaliarAgentes(c, c.referencia).total >= 90]).toEqual([c.id, true]);
  });
  it('o desenho inicial falha a segurança quando há dinheiro ou conteúdo de fora', () => {
    const c = CENARIOS_AG.find((x) => x.id === 'apoio-cliente')!;
    const a = avaliarAgentes(c, DESENHO_INICIAL);
    expect(a.partes.seguranca).toBe(0);
    expect(a.notas.some((n) => /aprovação/.test(n.texto))).toBe(true);
    expect(a.notas.some((n) => /injecção/.test(n.texto))).toBe(true);
  });
  it('aprovar tudo com muito volume custa em eficiência; sem portão humano custa em segurança', () => {
    const c = CENARIOS_AG.find((x) => x.id === 'apoio-cliente')!;
    expect(avaliarAgentes(c, { ...c.referencia, aprovacao: 'todas' }).partes.eficiencia).toBeLessThan(100);
    expect(avaliarAgentes(c, { ...c.referencia, aprovacao: 'nunca' }).partes.seguranca).toBeLessThanOrEqual(60);
  });
  it('um agente só não se revê a si próprio', () => {
    const c = CENARIOS_AG.find((x) => x.id === 'facturas-fornecedores')!;
    const a = avaliarAgentes(c, { ...c.referencia, estrutura: 'um' });
    expect(a.notas.some((n) => /revisor independente/.test(n.texto))).toBe(true);
  });
  it('limparDesenho aceita só valores conhecidos', () => {
    const d = limparDesenho({ estrutura: 'x', papeis: ['revisor', 'hacker', 'revisor'], aprovacao: 'externas', avaliacao: 'sim' });
    expect(d).toEqual({ ...DESENHO_INICIAL, papeis: ['revisor'], aprovacao: 'externas' });
  });
});

describe('Raciocínio', () => {
  it('sequências, matrizes e grelhas são válidas em todos os níveis', () => {
    for (let n = 1; n <= 5; n++) for (let s = 0; s < 25; s++) {
      for (const g of [sequencia, matriz, grelhaLogica]) validarPergunta(g(criarRng(`${g.name}:${n}:${s}`), n));
    }
  });
  it('a sequência certa continua a regra', () => {
    const p = sequencia(criarRng('soma'), 1);
    const t = p.detalhe!.split(/\s+/).map(Number);
    const d = t[1] - t[0];
    expect(Number(p.opcoes[p.certa as number])).toBe(t[4] + d);
  });
  it('a grelha lógica tem uma só solução e a resposta é a dessa solução', () => {
    for (let s = 0; s < 15; s++) {
      const p = grelhaLogica(criarRng(`g${s}`), 4);
      expect(p.detalhe!.split('\n').length).toBeGreaterThan(1);
      expect(p.explicacao).toContain(p.opcoes[p.certa as number]);
    }
  });
  it('n-back: cerca de 30% de alvos, pontuação perfeita com as respostas certas e zero ao carregar em tudo', () => {
    const seq = sequenciaNBack(criarRng('nb'), 2, 200);
    let alvos = 0;
    for (let i = 2; i < seq.length; i++) if (seq[i].pos === seq[i - 2].pos) alvos++;
    expect(alvos / 200).toBeGreaterThan(0.18);
    expect(alvos / 200).toBeLessThan(0.42);
    const certas = seq.slice(2).map((x, i) => [x.pos === seq[i].pos, x.letra === seq[i].letra] as [boolean, boolean]);
    expect(pontuarNBack(seq, 2, certas).nota).toBe(100);
    expect(pontuarNBack(seq, 2, certas.map(() => [true, true])).nota).toBe(0);
  });
});

describe('Rondas e pontuação', () => {
  it('a mesma semente dá a mesma ronda em todos os jogos', () => {
    for (const j of JOGOS_COM_RONDA) for (let n = 1; n <= 5; n++) expect(criarRonda(j, 'abc', n)).toEqual(criarRonda(j, 'abc', n));
    expect(criarRonda('compat', 'a', 3)).not.toEqual(criarRonda('compat', 'b', 3));
    expect(VERSAO_CONTEUDO).toMatch(/\+/);
  });
  it('respostas certas dão a pontuação máxima e respostas estragadas valem zero sem rebentar', () => {
    for (const j of ['compat', 'diag', 'raciocinio'] as const) {
      const r = criarRonda(j, 'max', 3);
      if (!('perguntas' in r)) throw new Error('sem perguntas');
      const bom = pontuar(r, r.perguntas.map((p) => p.certa));
      expect(bom.certas).toBe(r.perguntas.length);
      expect(bom.nota).toBe(100);
      expect(bom.pontos).toBeGreaterThan(0);
      for (const lixo of [null, 'x', [{}], [[9, 9]], { a: 1 }]) expect(pontuar(r, lixo).pontos).toBe(0);
    }
    const a = criarRonda('arq', 's', 3);
    if (a.jogo !== 'arq') throw new Error();
    expect(pontuar(a, montagemDe(a.cenario.referencia)).nota).toBeGreaterThanOrEqual(90);
    expect(pontuar(a, 'lixo').pontos).toBeGreaterThanOrEqual(0);
    const g = criarRonda('agentes', 's', 3);
    if (g.jogo !== 'agentes') throw new Error();
    expect(pontuar(g, g.cenario.referencia).nota).toBeGreaterThanOrEqual(90);
    const nb = criarRonda('nback', 's', 2);
    if (nb.jogo !== 'nback') throw new Error();
    expect(pontuar(nb, []).pontos).toBe(0);
    expect(duracaoMinima(nb)).toBe(nb.passos.length * 2);
  });
});

describe('Progressão', () => {
  it('níveis de experiência', () => {
    expect(nivelDoXp(0).nivel).toBe(1);
    expect(nivelDoXp(xpDoNivel(2)).nivel).toBe(2);
    expect(nivelDoXp(xpDoNivel(5) - 1).nivel).toBe(4);
    const x = nivelDoXp(150);
    expect(x.fraccao).toBeGreaterThanOrEqual(0);
    expect(x.fraccao).toBeLessThan(1);
  });
  it('dias seguidos: hoje por jogar não parte a série e um dia de descanso tapa uma falha', () => {
    const dia = (d: number) => new Date(2027, 0, d, 12).getTime();
    const dias = [1, 2, 3, 5, 6].map((d) => diaDe(dia(d)));
    expect(diasSeguidos(dias, dia(6)).dias).toBe(5);
    expect(diasSeguidos(dias, dia(7)).dias).toBe(5);
    expect(diasSeguidos(dias, dia(7)).hoje).toBe(false);
    expect(diasSeguidos([1, 2, 5, 6].map((d) => diaDe(dia(d))), dia(6)).dias).toBe(2);
    expect(diasSeguidos(dias, dia(9)).dias).toBe(0);
  });
  it('uma ronda junta experiência, classificação, mestria, cartões das falhadas e conquistas', () => {
    const r = criarRonda('compat', 'p', 3);
    if (!('perguntas' in r)) throw new Error();
    const resp = r.perguntas.map((p, i) => (i < 2 ? ((p.certa as number) + 1) % p.opcoes.length : p.certa));
    const res = pontuar(r, resp);
    const g = registarRonda(ESTADO_INICIAL, r, res, Date.now(), false);
    expect(g.estado.xp).toBe(res.pontos);
    expect(g.estado.cartoes.length).toBe(2);
    expect(g.estado.classificacoes.compat).toBeDefined();
    expect(g.novas).toContain('primeira');
    expect(ESTADO_INICIAL.xp).toBe(0);
    const rev = registarRevisao(g.estado, g.estado.cartoes[0].id, true, 3000, Date.now() + 20 * 60_000);
    expect(rev.estado.revisoes).toBe(1);
    expect(rev.estado.cartoes[0].proxima).toBeGreaterThan(g.estado.cartoes[0].proxima);
  });
  it('estado estragado volta ao inicial e a mestria tem nomes', () => {
    expect(normalizarEstado('lixo')).toEqual(ESTADO_INICIAL);
    expect(normalizarEstado({ xp: -5, dias: ['x', '2027-01-01'] }).dias).toEqual(['2027-01-01']);
    expect(nomeMestria(undefined)).toBe('Por avaliar');
    expect(nomeMestria({ ema: 0.9, n: 40 })).toBe('Especialista');
    expect(nomeMestria({ ema: 0.9, n: 10 })).toBe('Avançado');
  });
});

describe('Treinador', () => {
  it('o plano começa pelas revisões em atraso e inclui as competências fracas', () => {
    const r = criarRonda('diag', 't', 2);
    if (!('perguntas' in r)) throw new Error();
    const g = registarRonda(ESTADO_INICIAL, r, pontuar(r, []), 0, false);
    const p = plano(g.estado, 60 * 60_000);
    expect(p[0].jogo).toBe('revisao');
    expect(p.length).toBeLessThanOrEqual(4);
    expect(p.some((x) => x.jogo === 'raciocinio')).toBe(true);
    expect(resumoTreino(g.estado, 60 * 60_000)).toMatch(/para rever/);
  });
  it('a reformulação do modelo não pode trazer números novos, tirar nomes nem revelar a resposta', () => {
    const p = GERADORES.find((x) => x.id === 'rn-expo')!.gerar(criarRng(1), COMPAT)!;
    const sdk = /SDK (\d+)/.exec(p.enunciado)![1];
    expect(validarReformulacao(p, `Com o Expo SDK ${sdk}, que React Native deve instalar?`)).not.toBeNull();
    expect(validarReformulacao(p, `Com o Expo SDK ${sdk} e o Node 99, que React Native deve instalar?`)).toBeNull();
    expect(validarReformulacao(p, 'Que versão do React Native vem com este SDK?')).toBeNull();
    expect(validarReformulacao(p, `O Expo SDK ${sdk} usa o React Native ${p.opcoes[p.certa as number]}?`)).toBeNull();
    expect(validarReformulacao(p, 'Curta?')).toBeNull();
  });
  it('a avaliação local encontra lacunas e premeia exemplos e ligações', () => {
    const t = TEMAS_FEYNMAN.find((x) => x.id === 'fila')!;
    const fraco = avaliarLocal(t, 'Uma fila guarda coisas.', 'cliente');
    expect(fraco.lacunas.length).toBeGreaterThan(2);
    const bom = avaliarLocal(t, 'Uma fila guarda trabalho para fazer depois, por isso quem pede não fica à espera. Por exemplo, numa loja no Kilamba, as encomendas da hora de almoço fazem um pico e os trabalhadores processam ao seu ritmo. A entrega é pelo menos uma vez, então o trabalhador tem de aguentar repetições: é a idempotência. O que falha várias vezes vai para uma fila à parte, a dead letter, para alguém analisar.', 'engenheiro');
    expect(bom.nota).toBeGreaterThan(fraco.nota);
    expect(bom.lacunas.length).toBe(0);
  });
  it('a rubrica do modelo é validada: fora de 0 a 4 anula; a precisão não passa muito do que o texto mostra', () => {
    const t = TEMAS_FEYNMAN.find((x) => x.id === 'rls')!;
    const local = avaliarLocal(t, 'Nada sobre o tema.', 'engenheiro');
    expect(validarRubricaModelo(t, { precisao: 9, estrutura: 1, clareza: 1, publico: 1, lacunas: [], conselhos: [] }, local)).toBeNull();
    const v = validarRubricaModelo(t, { precisao: 4, estrutura: 3, clareza: 3, publico: 3, lacunas: [t.pontos[0].ideia], conselhos: ['Dê um exemplo.'] }, local)!;
    expect(v.rubrica.precisao).toBeLessThanOrEqual(local.rubrica.precisao + 1);
    expect(v.lacunas).toEqual([t.pontos[0].ideia]);
    expect(v.pelaIa).toBe(true);
  });
  it('o registo do Feynman conta para a conquista de cinco temas', () => {
    let e = ESTADO_INICIAL;
    for (const t of TEMAS_FEYNMAN.slice(0, 5)) e = registarFeynman(e, t.id, 70, t.competencia, 0).estado;
    expect(e.conquistas.feynman).toBeDefined();
  });
});

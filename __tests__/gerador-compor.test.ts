/// <reference types="jest" />
import { comporPorRegras, conceitosDe, disposicaoDe, quantidadeDe, tamanhoDe, EXEMPLOS } from '@nothing/services/gerador/compor';
import { catalogoDe } from '@nothing/services/gerador/catalogo';
import { folhas, usos, eContentor, type No } from '@nothing/services/gerador/espec';
import { validarEspec } from '@nothing/services/gerador/validar';
import { fold } from '@nothing/services/agente/texto';
import { catTeste, FERRAMENTAS, METRICAS } from './gerador-fixtures';

const cat = catTeste();
const compor = (p: string, modo?: 'widget' | 'painel') => comporPorRegras(p, cat, { modo });
const tipos = (n: No) => folhas(n).map((f) => f.t);

describe('compositor por regras: os pedidos de exemplo', () => {
  test('"jejum e água lado a lado": jejum à esquerda, água à direita, numa linha', () => {
    const r = compor('jejum e água lado a lado');
    expect(r.entendidos).toEqual(['Jejum', 'Água']);
    const raiz = r.espec!.raiz;
    expect(raiz.t).toBe('linha');
    expect(eContentor(raiz) && raiz.filhos.length).toBe(2);
    const u = usos(r.espec!);
    expect(u.leituras).toEqual(expect.arrayContaining(['saude.jejum.ver', 'saude.agua.ver']));
    expect(u.accoes).toEqual(expect.arrayContaining(['saude.agua.adicionar', 'saude.jejum.comecar', 'saude.jejum.terminar']));
    expect(r.espec!.titulo).toBe('Jejum e água');
    expect(r.espec!.tamanho.w).toBe(4);
  });

  test('"próximos 3 eventos e tarefas": duas listas de 3, em coluna', () => {
    const r = compor('próximos 3 eventos e tarefas');
    expect(r.entendidos).toEqual(['Agenda', 'Tarefas']);
    const listas = folhas(r.espec!.raiz).filter((f) => f.t === 'lista') as Extract<No, { t: 'lista' }>[];
    expect(listas.map((l) => l.max)).toEqual([3, 3]);
    expect(listas[0].fonte).toEqual({ k: 'ferramenta', nome: 'agenda.eventos.listar', args: { periodo: 'hoje' }, campo: 'eventos' });
    expect(r.espec!.raiz.t).toBe('coluna');
    expect(r.espec!.tamanho).toEqual({ w: 4, h: 4 });
  });

  test('"música e tempo": título da música, controlos e o tempo do dia', () => {
    const r = compor('música e tempo');
    expect(r.entendidos).toEqual(['Música', 'Tempo']);
    const u = usos(r.espec!);
    expect(u.leituras).toEqual(expect.arrayContaining(['musica.leitor.ver', 'fdaie.tempo']));
    expect(u.accoes).toEqual(expect.arrayContaining(['musica.leitor.retomar', 'musica.leitor.pausar']));
  });

  test('todos os exemplos sugeridos dão um widget válido neste catálogo', () => {
    for (const e of EXEMPLOS) {
      const r = compor(e);
      expect([e, !!r.espec]).toEqual([e, true]);
      expect(validarEspec(r.espec, cat).ok).toBe(true);
    }
  });
});

describe('compositor por regras: palavras do pedido', () => {
  test('quantidade das listas, em algarismos ou por extenso, entre 1 e 5', () => {
    expect(quantidadeDe(fold('próximos 3 eventos'))).toBe(3);
    expect(quantidadeDe(fold('as cinco tarefas'))).toBe(5);
    expect(quantidadeDe(fold('9 tarefas'))).toBe(5);
    expect(quantidadeDe(fold('tarefas de hoje'))).toBeNull();
  });
  test('disposição e tamanho', () => {
    expect(disposicaoDe('agua e passos em coluna')).toBe('coluna');
    expect(disposicaoDe('agua e passos lado a lado')).toBe('linha');
    expect(disposicaoDe('agua passos sono em grelha')).toBe('grelha');
    expect(disposicaoDe('agua e passos')).toBeNull();
    expect(tamanhoDe('um widget pequeno')).toEqual({ w: 2, h: 1, compacto: true });
    expect(tamanhoDe('grande')).toMatchObject({ w: 4, h: 3 });
  });
  test('ordem do pedido; macros expandem no sítio; horas de jejum não são o relógio', () => {
    expect(conceitosDe('agua e jejum').ids).toEqual(['agua', 'jejum']);
    expect(conceitosDe('jejum e agua').ids).toEqual(['jejum', 'agua']);
    expect(conceitosDe('mostra me o meu dia').ids).toEqual(['data', 'tempo', 'eventos', 'tarefas']);
    expect(conceitosDe('horas de jejum').ids).toEqual(['jejum']);
    expect(conceitosDe('que horas sao e jejum').ids).toEqual(['hora', 'jejum']);
    expect(conceitosDe('quanto tempo de jejum').ids).toEqual(['jejum']);
  });
  test('pequeno tira as peças secundárias', () => {
    const r = compor('jejum pequeno');
    expect(tipos(r.espec!.raiz)).toEqual(['anel']);
    expect(r.espec!.tamanho).toEqual({ w: 2, h: 1 });
  });
  test('temporizador com minutos e acção do Relógio', () => {
    const r = compor('pomodoro de 25 min');
    const t = folhas(r.espec!.raiz)[0] as Extract<No, { t: 'temporizador' }>;
    expect(t).toMatchObject({ t: 'temporizador', minutos: 25, rotulo: 'Pomodoro', accao: { ferramenta: 'relogio.temporizador.iniciar', args: { duracao: '25 minutos' } } });
  });
  test('métricas com histórico: barras e tendências', () => {
    const r = compor('passos e sono desta semana');
    expect(tipos(r.espec!.raiz)).toEqual(['numero', 'tendencia', 'barras']);
  });
  test('mais de quatro partes num widget: fica com as quatro primeiras e avisa', () => {
    const r = compor('agua jejum passos sono peso humor');
    expect(r.espec!.raiz.t).not.toBe('linha');
    expect(r.avisos.join(' ')).toMatch(/quatro primeiras/);
  });
});

describe('compositor por regras: o que não há neste telefone', () => {
  test('pedido sem nada conhecido: sem widget e com conselho', () => {
    const r = compor('quero ver golfinhos');
    expect(r.espec).toBeNull();
    expect(r.avisos[0]).toMatch(/exemplos/);
  });
  test('conceito percebido sem a app: avisa e compõe com o resto', () => {
    const r = compor('carteira e água');
    expect(r.faltam).toEqual(['Carteira']);
    expect(r.entendidos).toEqual(['Água']);
    expect(r.avisos.join(' ')).toMatch(/Carteira: a app/);
  });
  test('sem a ferramenta da água usa a métrica; sem a de adicionar, não há botão', () => {
    const pobre = catalogoDe(METRICAS, FERRAMENTAS.filter((t) => !t.name.startsWith('saude.agua')) as any);
    const r = comporPorRegras('agua', pobre);
    expect(r.espec!.raiz).toEqual({ t: 'numero', fonte: { k: 'metrica', id: 'saude.agua.ml', agg: 'hoje' }, rotulo: 'Água' });
  });
  test('nunca liga a ferramentas internas nem usa escrita como fonte', () => {
    for (const e of [...EXEMPLOS, 'agua jejum musica tarefas', 'o meu dia grande']) {
      const r = compor(e);
      if (!r.espec) continue;
      const u = usos(r.espec);
      for (const l of u.leituras) expect(FERRAMENTAS.find((t) => t.name === l)!.risk).toBe('read');
      for (const a of u.accoes) expect((FERRAMENTAS.find((t) => t.name === a) as any).internal).toBeFalsy();
    }
  });
});

describe('documentação', () => {
  test('o exemplo de docs/ecossistema/ECRA-POR-PEDIDO.md é o que o compositor dá', () => {
    const md = require('fs').readFileSync(require('path').join(__dirname, '..', 'docs/ecossistema/ECRA-POR-PEDIDO.md'), 'utf8') as string;
    const bloco = /```json\n([\s\S]+?)\n```/.exec(md)![1];
    expect(compor('jejum e água lado a lado').espec).toEqual(JSON.parse(bloco));
  });
});

describe('painel por pedido', () => {
  test('"mostra-me o meu dia" em coluna, com listas maiores', () => {
    const r = compor('mostra-me o meu dia', 'painel');
    expect(r.espec!.titulo).toBe('O meu dia');
    expect(r.espec!.raiz.t).toBe('coluna');
    const listas = folhas(r.espec!.raiz).filter((f) => f.t === 'lista') as Extract<No, { t: 'lista' }>[];
    expect(listas.every((l) => l.max === 5)).toBe(true);
  });
  test('no painel a água traz também o histórico da semana', () => {
    expect(tipos(compor('agua', 'painel').espec!.raiz)).toContain('barras');
  });
});

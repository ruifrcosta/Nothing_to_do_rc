/// <reference types="jest" />
import { validarEspec, ajustarTamanho, tamanhoMinimo, limparTexto } from '@nothing/services/gerador/validar';
import { contarPecas, folhas, noEm, trocarNo, usos, LIMITES, type No } from '@nothing/services/gerador/espec';
import { modoDaAccao } from '@nothing/services/gerador/accao';
import { argsValidos, deFora, ferramentaDe } from '@nothing/services/gerador/catalogo';
import { aplicar, metricasPossiveis, mudarMetrica, mudarTamanho, mudarTipo, tamanhosPossiveis, tiposPossiveis } from '@nothing/services/gerador/ajustar';
import { comporPorRegras } from '@nothing/services/gerador/compor';
import { catTeste } from './gerador-fixtures';

const cat = catTeste();
const ok = (v: unknown) => { const r = validarEspec(v, cat); if (!r.ok) throw new Error(r.erros.join(' ')); return r; };

describe('validação da especificação', () => {
  test('aceita uma especificação simples e ajusta o tamanho ao conteúdo', () => {
    const r = ok({ v: 1, titulo: 'Água', raiz: { t: 'numero', fonte: { k: 'metrica', id: 'saude.agua.ml' } } });
    expect(r.espec.tamanho).toEqual({ w: 2, h: 1 });
    expect(r.avisos).toEqual([]);
  });

  test('recusa o que não é objecto, versões futuras e especificações sem peças válidas', () => {
    expect(validarEspec(null, cat).ok).toBe(false);
    expect(validarEspec('x', cat).ok).toBe(false);
    expect(validarEspec({ v: 2, raiz: { t: 'texto', texto: 'a' } }, cat).ok).toBe(false);
    const r = validarEspec({ raiz: { t: 'numero', fonte: { k: 'metrica', id: 'nao.existe' } } }, cat);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erros.join(' ')).toMatch(/nao\.existe/);
  });

  test('peças desconhecidas são ignoradas com aviso, as outras ficam', () => {
    const r = ok({ raiz: { t: 'linha', filhos: [{ t: 'grafico3d', fonte: {} }, { t: 'texto', texto: 'Olá' }, { t: 'numero', fonte: { k: 'hora' } }] } });
    expect(r.espec.raiz.t).toBe('linha');
    expect(folhas(r.espec.raiz).map((f) => f.t)).toEqual(['texto', 'numero']);
    expect(r.avisos.join(' ')).toMatch(/desconhecida/);
  });

  test('métricas e ferramentas inexistentes saem; um contentor com uma só peça desaparece', () => {
    const r = ok({ raiz: { t: 'coluna', filhos: [{ t: 'numero', fonte: { k: 'metrica', id: 'x.y' } }, { t: 'lista', fonte: { k: 'ferramenta', nome: 'nada.aqui' } }, { t: 'texto', texto: 'fica' }] } });
    expect(r.espec.raiz).toEqual({ t: 'texto', texto: 'fica', tam: 'm' });
    expect(r.avisos.length).toBe(2);
  });

  test('fontes só de leitura: ferramentas que mudam dados ou externas nunca alimentam um widget', () => {
    const r = validarEspec({ raiz: { t: 'texto', fonte: { k: 'ferramenta', nome: 'saude.agua.adicionar' } } }, cat);
    expect(r.ok).toBe(false);
    const r2 = validarEspec({ raiz: { t: 'texto', fonte: { k: 'ferramenta', nome: 'conversas.mensagem.enviar', args: { para: 'a', texto: 'b' } } } }, cat);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.erros.join(' ')).toMatch(/só de leitura/);
  });

  test('acções internas são recusadas; externas ficam (abrem a confirmação no FDAIE)', () => {
    const r = ok({ raiz: { t: 'linha', filhos: [
      { t: 'botao', rotulo: 'Tarefa no telefone', accao: { ferramenta: 'telefone.phone_task', args: { query: 'x' } } },
      { t: 'botao', rotulo: 'Correio', accao: { ferramenta: 'correio.mensagem.enviar' } },
      { t: 'texto', texto: 'a' },
    ] } });
    expect(usos(r.espec).accoes).toEqual(['correio.mensagem.enviar']);
    expect(r.avisos.join(' ')).toMatch(/chat do FDAIE/);
  });

  test('argumentos validados pelos parâmetros: enum, obrigatórios, desconhecidos e tipos', () => {
    expect(validarEspec({ raiz: { t: 'lista', fonte: { k: 'ferramenta', nome: 'agenda.eventos.listar', args: { periodo: 'ano' } } } }, cat).ok).toBe(false);
    expect(validarEspec({ raiz: { t: 'botao', rotulo: 'x', accao: { ferramenta: 'tarefas.tarefa.criar' } } }, cat).ok).toBe(false);
    expect(validarEspec({ raiz: { t: 'botao', rotulo: 'x', accao: { ferramenta: 'saude.agua.adicionar', args: { litros: 1 } } } }, cat).ok).toBe(false);
    const r = ok({ raiz: { t: 'botao', rotulo: 'Copo', accao: { ferramenta: 'saude.agua.adicionar', args: { ml: '330' } } } });
    expect(r.espec.raiz).toEqual({ t: 'botao', rotulo: 'Copo', accao: { ferramenta: 'saude.agua.adicionar', args: { ml: 330 } } });
    const t = ferramentaDe(cat, 'agenda.eventos.listar')!;
    expect(argsValidos(t, { periodo: 'hoje' })).toEqual({ ok: true, args: { periodo: 'hoje' } });
  });

  test('textos limpos: sem travessões nem caracteres de controlo, cortados', () => {
    const r = ok({ titulo: `Água \u2014 hoje\u0007${'x'.repeat(80)}`, raiz: { t: 'texto', texto: 'linha\num \u00ab dois \u00bb' } });
    expect(r.espec.titulo).not.toMatch(/[\u2014\u0007]/);
    expect(r.espec.titulo.length).toBeLessThanOrEqual(LIMITES.titulo);
    expect((r.espec.raiz as any).texto).toBe('linha um dois');
    expect(limparTexto(42, 10)).toBe('');
  });

  test('anel sem meta passa a número; barras só com métricas; lista só com ferramentas', () => {
    const r = ok({ raiz: { t: 'anel', fonte: { k: 'metrica', id: 'saude.agua.ml' } } });
    expect(r.espec.raiz.t).toBe('numero');
    expect(validarEspec({ raiz: { t: 'barras', fonte: { k: 'hora' } } }, cat).ok).toBe(false);
    expect(validarEspec({ raiz: { t: 'lista', fonte: { k: 'metrica', id: 'saude.passos' } } }, cat).ok).toBe(false);
    const a = ok({ raiz: { t: 'anel', fonte: { k: 'ferramenta', nome: 'saude.agua.ver', campo: 'hoje' }, metaCampo: 'meta' } });
    expect(a.espec.raiz).toMatchObject({ t: 'anel', metaCampo: 'meta' });
  });

  test('limites: peças, filhos por contentor, profundidade e itens da lista', () => {
    const muitos = Array.from({ length: 9 }, (_, i) => ({ t: 'texto', texto: `t${i}` }));
    const r = ok({ raiz: { t: 'linha', filhos: muitos } });
    expect(contarPecas(r.espec.raiz)).toBe(LIMITES.filhosPorContentor);
    const fundo: any = { t: 'coluna', filhos: [{ t: 'linha', filhos: [{ t: 'coluna', filhos: [{ t: 'linha', filhos: [{ t: 'texto', texto: 'a' }, { t: 'texto', texto: 'b' }] }, { t: 'texto', texto: 'c' }] }, { t: 'texto', texto: 'd' }] }, { t: 'texto', texto: 'e' }] };
    const p = ok({ raiz: fundo });
    let prof = 0;
    const medir = (n: No, d: number) => { prof = Math.max(prof, d); if ('filhos' in n) n.filhos.forEach((f) => medir(f, d + 1)); };
    medir(p.espec.raiz, 0);
    expect(prof).toBeLessThanOrEqual(LIMITES.profundidade);
    expect(contarPecas(p.espec.raiz)).toBe(5);
    const l = ok({ raiz: { t: 'lista', fonte: { k: 'ferramenta', nome: 'tarefas.tarefa.listar' }, max: 40 } });
    expect((l.espec.raiz as any).max).toBe(LIMITES.itensLista);
    const doze = Array.from({ length: 3 }, () => ({ t: 'linha', filhos: Array.from({ length: 6 }, () => ({ t: 'texto', texto: 'x' })) }));
    expect(contarPecas(ok({ raiz: { t: 'coluna', filhos: doze } }).espec.raiz)).toBe(LIMITES.pecas);
  });

  test('temporizador entre 1 e 600 minutos', () => {
    expect((ok({ raiz: { t: 'temporizador', minutos: 9999 } }).espec.raiz as any).minutos).toBe(600);
    expect((ok({ raiz: { t: 'temporizador', minutos: -3 } }).espec.raiz as any).minutos).toBe(1);
    expect((ok({ raiz: { t: 'temporizador' } }).espec.raiz as any).minutos).toBe(10);
  });
});

describe('tamanhos na grelha do início', () => {
  const lista: No = { t: 'lista', fonte: { k: 'ferramenta', nome: 'tarefas.tarefa.listar' } };
  const num: No = { t: 'numero', fonte: { k: 'hora' } };
  test('mínimo do conteúdo: linhas somam larguras, colunas somam alturas', () => {
    expect(tamanhoMinimo(num)).toEqual({ w: 1, h: 1 });
    expect(tamanhoMinimo({ t: 'linha', filhos: [num, lista] })).toEqual({ w: 4, h: 2 });
    expect(tamanhoMinimo({ t: 'coluna', filhos: [num, lista] })).toEqual({ w: 2, h: 3 });
    expect(tamanhoMinimo({ t: 'grelha', colunas: 2, filhos: [num, num, num] })).toEqual({ w: 2, h: 2 });
  });
  test('nunca abaixo do mínimo nem acima de 4 x 4', () => {
    expect(ajustarTamanho({ w: 1, h: 1 }, lista)).toEqual({ w: 2, h: 2 });
    expect(ajustarTamanho(undefined, lista)).toEqual({ w: 4, h: 2 });
    expect(ajustarTamanho({ w: 9, h: 12 }, num)).toEqual({ w: 4, h: 4 });
    expect(ajustarTamanho(undefined, { t: 'coluna', filhos: [lista, lista, lista] })).toEqual({ w: 4, h: 4 });
    expect(ajustarTamanho({ w: Number.NaN, h: 2 }, num)).toEqual({ w: 2, h: 2 });
  });
});

describe('edição da árvore (Ajustar)', () => {
  const raiz: No = { t: 'linha', filhos: [{ t: 'texto', texto: 'a' }, { t: 'coluna', filhos: [{ t: 'texto', texto: 'b' }, { t: 'texto', texto: 'c' }] }] };
  test('encontra, troca e retira peças; contentores com uma peça achatam', () => {
    expect(noEm(raiz, [1, 0])).toEqual({ t: 'texto', texto: 'b' });
    expect(noEm(raiz, [5])).toBeNull();
    const sem = trocarNo(raiz, [1, 1], null)!;
    expect(sem).toEqual({ t: 'linha', filhos: [{ t: 'texto', texto: 'a' }, { t: 'texto', texto: 'b' }] });
    expect(trocarNo({ t: 'linha', filhos: [{ t: 'texto', texto: 'a' }] }, [0], null)).toBeNull();
    const troca = trocarNo(raiz, [0], { t: 'numero', fonte: { k: 'hora' } })!;
    expect(noEm(troca, [0])).toEqual({ t: 'numero', fonte: { k: 'hora' } });
  });
});

describe('acções a partir de um widget', () => {
  test('leitura e escrita correm; externas e escritas sem autorização vão ao FDAIE; internas e modo seguro recusam', () => {
    expect(modoDaAccao({ risk: 'read' }, { podeAgir: false, seguro: false }).modo).toBe('correr');
    expect(modoDaAccao({ risk: 'write' }, { podeAgir: true, seguro: false }).modo).toBe('correr');
    expect(modoDaAccao({ risk: 'write' }, { podeAgir: false, seguro: false }).modo).toBe('fdaie');
    expect(modoDaAccao({ risk: 'external' }, { podeAgir: true, seguro: false }).modo).toBe('fdaie');
    expect(modoDaAccao({ risk: 'external', internal: true }, { podeAgir: true, seguro: false }).modo).toBe('recusar');
    expect(modoDaAccao({ risk: 'write' }, { podeAgir: true, seguro: true }).modo).toBe('recusar');
    expect(modoDaAccao(undefined, { podeAgir: true, seguro: false }).modo).toBe('recusar');
  });
  test('conteúdo de fora segue a lista do agente', () => {
    expect(deFora({ app: 'news' })).toBe(true);
    expect(deFora({ app: 'wellbeing' })).toBe(false);
    expect(deFora({ app: 'wellbeing', untrusted: true })).toBe(true);
  });
});


describe('Ajustar por toque', () => {
  const espec = comporPorRegras('passos e água lado a lado', cat).espec!;
  test('tipos possíveis conforme a fonte', () => {
    expect(tiposPossiveis({ t: 'numero', fonte: { k: 'metrica', id: 'saude.passos' } })).toEqual(['numero', 'anel', 'barras', 'tendencia', 'texto']);
    expect(tiposPossiveis({ t: 'anel', fonte: { k: 'ferramenta', nome: 'saude.agua.ver', campo: 'hoje' }, metaCampo: 'meta' })).toEqual(['numero', 'anel', 'texto']);
    expect(tiposPossiveis({ t: 'lista', fonte: { k: 'ferramenta', nome: 'agenda.eventos.listar' } })).toEqual(['lista', 'texto']);
    expect(tiposPossiveis({ t: 'botao', rotulo: 'x', accao: { ferramenta: 'saude.agua.adicionar' } })).toEqual([]);
  });
  test('mudar tipo mantém a fonte e o rótulo; o resultado valida', () => {
    const n = mudarTipo({ t: 'numero', fonte: { k: 'metrica', id: 'saude.passos' }, rotulo: 'Passos' }, 'barras', cat)!;
    expect(n).toEqual({ t: 'barras', fonte: { k: 'metrica', id: 'saude.passos' }, dias: 7, rotulo: 'Passos' });
    expect(mudarTipo({ t: 'numero', fonte: { k: 'metrica', id: 'saude.agua.ml' } }, 'anel', cat)).toMatchObject({ t: 'anel', meta: 2000 });
    expect(mudarTipo({ t: 'anel', fonte: { k: 'ferramenta', nome: 'saude.agua.ver', campo: 'hoje' }, metaCampo: 'meta' }, 'barras', cat)).toBeNull();
    const r = aplicar(espec, [0, 0], n, cat);
    expect(r.ok).toBe(true);
  });
  test('trocar a métrica e retirar uma peça', () => {
    const no = { t: 'numero' as const, fonte: { k: 'metrica' as const, id: 'saude.passos' }, rotulo: 'Passos' };
    expect(metricasPossiveis(no, cat).map((m) => m.id)).not.toContain('saude.passos');
    expect(mudarMetrica(no, 'saude.peso', cat)).toEqual({ t: 'numero', fonte: { k: 'metrica', id: 'saude.peso', agg: 'ultimo' }, rotulo: 'Peso' });
    expect(mudarMetrica(no, 'nao.existe', cat)).toBeNull();
    const sem = aplicar(espec, [1], null, cat);
    expect(sem.ok && JSON.stringify(sem.espec)).not.toMatch(/agua/);
    expect(aplicar(espec, [9], null, cat).ok).toBe(false);
    expect(aplicar({ ...espec, raiz: { t: 'texto', texto: 'a' } }, [], null, cat).ok).toBe(false);
  });
  test('tamanhos possíveis respeitam o mínimo do conteúdo', () => {
    expect(tamanhosPossiveis({ t: 'lista', fonte: { k: 'ferramenta', nome: 'x' } })).toEqual([{ w: 2, h: 2 }, { w: 3, h: 2 }, { w: 4, h: 2 }, { w: 4, h: 3 }, { w: 4, h: 4 }]);
    const r = mudarTamanho(espec, { w: 4, h: 3 }, cat);
    expect(r.ok && r.espec.tamanho).toEqual({ w: 4, h: 3 });
  });
});

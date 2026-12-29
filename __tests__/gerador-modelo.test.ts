/// <reference types="jest" />
import { esquemaPlano, gerar, oferta, planoParaEspec, promptPlano, type ModeloEstruturado } from '@nothing/services/gerador/modelo';
import { validarEspec } from '@nothing/services/gerador/validar';
import { folhas, usos } from '@nothing/services/gerador/espec';
import { catTeste } from './gerador-fixtures';

const cat = catTeste();
const enumDe = (s: any, campo: string) => s.properties.partes.items.properties[campo].enum as string[];

describe('o que o modelo pode escolher', () => {
  test('fontes: hora, data, métricas e leituras sem parâmetros obrigatórios; nunca escrita nem internas', () => {
    const { fontes, accoes } = oferta(cat);
    expect(fontes.slice(0, 2)).toEqual(['hora', 'data']);
    expect(fontes).toEqual(expect.arrayContaining(['saude.agua.ml', 'saude.agua.ver', 'agenda.eventos.listar', 'fdaie.tempo']));
    expect(fontes).not.toContain('saude.agua.adicionar');
    expect(fontes).not.toContain('telefone.phone_task');
    expect(accoes).toEqual(expect.arrayContaining(['saude.agua.adicionar', 'musica.leitor.pausar', 'relogio.temporizador.iniciar']));
    expect(accoes).not.toContain('telefone.phone_task');
    // Parâmetros obrigatórios sem valor conhecido: a acção não é oferecida (o modelo não inventa destinatários).
    expect(accoes).not.toContain('conversas.mensagem.enviar');
    expect(accoes).not.toContain('tarefas.tarefa.criar');
  });

  test('esquema estrito com listas fechadas', () => {
    const s: any = esquemaPlano(cat);
    expect(s.additionalProperties).toBe(false);
    expect(s.properties.partes.maxItems).toBe(4);
    expect(enumDe(s, 'fonte')).toContain('nenhuma');
    expect(enumDe(s, 'accao')).toContain('nenhuma');
    expect(enumDe(s, 'tipo')).toEqual(['numero', 'anel', 'barras', 'tendencia', 'lista', 'texto', 'botao', 'interruptor', 'temporizador']);
  });

  test('prompt curto, em português, sem travessões, com o pedido cortado', () => {
    const m = promptPlano(`água ${'x'.repeat(600)}`, cat);
    expect(m).toHaveLength(2);
    expect(m[0].content.length).toBeLessThan(3000);
    expect(m[0].content).not.toMatch(/[\u2013\u2014\u00b7\u00ab\u00bb]/);
    expect(m[0].content).toMatch(/saude\.agua\.ml: Água \(ml/);
    expect(m[1].content.length).toBeLessThanOrEqual(300);
  });
});

describe('do plano do modelo à especificação', () => {
  test('anel da água usa a meta conhecida; botão junta os argumentos por omissão', () => {
    const e = planoParaEspec({ titulo: 'Água', disposicao: 'linha', partes: [{ tipo: 'anel', fonte: 'saude.agua.ver', accao: 'saude.agua.adicionar', rotulo: 'Água' }] }, cat);
    const v = validarEspec(e, cat);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(folhas(v.espec.raiz)).toEqual([
      { t: 'anel', fonte: { k: 'ferramenta', nome: 'saude.agua.ver', campo: 'hoje' }, metaCampo: 'meta', rotulo: 'Água', unidade: 'ml' },
      { t: 'botao', rotulo: 'Água', accao: { ferramenta: 'saude.agua.adicionar', args: { ml: 250 } } },
    ]);
  });

  test('lista com quantidade e campo; interruptor só com pares conhecidos', () => {
    const v = validarEspec(planoParaEspec({ titulo: 'x', disposicao: 'coluna', partes: [
      { tipo: 'lista', fonte: 'agenda.eventos.listar', quantidade: 2 },
      { tipo: 'interruptor', fonte: 'saude.jejum.ver', rotulo: 'Jejum' },
      { tipo: 'interruptor', fonte: 'fdaie.tempo' },
    ] }, cat), cat);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(folhas(v.espec.raiz).map((f) => f.t)).toEqual(['lista', 'interruptor']);
    expect(v.espec.raiz.t).toBe('coluna');
  });

  test('partes com fontes ou tipos fora da lista ficam de fora', () => {
    const e = planoParaEspec({ titulo: 'x', disposicao: 'grelha', partes: [{ tipo: 'video', fonte: 'hora' }, { tipo: 'numero', fonte: 'telefone.phone_task' }, { tipo: 'numero', fonte: 'hora' }] }, cat);
    const v = validarEspec(e, cat);
    expect(v.ok && folhas(v.espec.raiz)).toEqual([{ t: 'numero', fonte: { k: 'hora' } }]);
    expect(validarEspec(planoParaEspec(null, cat), cat).ok).toBe(false);
  });
});

describe('gerar: modelo com regras de reserva', () => {
  const plano = { titulo: 'Manhã', disposicao: 'linha', tamanho: 'medio', partes: [{ tipo: 'numero', fonte: 'hora' }, { tipo: 'texto', fonte: 'fdaie.tempo' }] };

  test('sem modelo: regras', async () => {
    const g = await gerar('água', cat);
    expect(g.origem).toBe('regras');
    expect(g.espec).not.toBeNull();
  });

  test('pedido claro para as regras não gasta o modelo, salvo se pedido', async () => {
    const modelo = jest.fn<ReturnType<ModeloEstruturado>, Parameters<ModeloEstruturado>>(async () => plano);
    expect((await gerar('jejum e água', cat, { modelo })).origem).toBe('regras');
    expect(modelo).not.toHaveBeenCalled();
    const g = await gerar('jejum e água', cat, { modelo, preferirModelo: true });
    expect(g.origem).toBe('modelo');
    expect(modelo).toHaveBeenCalledTimes(1);
    expect(modelo.mock.calls[0][2]).toBe(220);
  });

  test('pedido que as regras não percebem vai ao modelo', async () => {
    const modelo: ModeloEstruturado = async () => plano;
    const g = await gerar('algo calmo para começar', cat, { modelo });
    expect(g.origem).toBe('modelo');
    expect(g.espec!.titulo).toBe('Manhã');
    expect(usos(g.espec!).leituras).toEqual(['fdaie.tempo']);
  });

  test('resposta em texto JSON também serve', async () => {
    const g = await gerar('coisas para ver logo cedo', cat, { modelo: async () => JSON.stringify(plano) });
    expect(g.origem).toBe('modelo');
  });

  test('modelo falha, responde lixo, nada válido ou demora: ficam as regras', async () => {
    const pedido = 'quero ver golfinhos e água';
    for (const modelo of [
      async () => { throw new Error('sem memória'); },
      async () => 'isto não é json',
      async () => ({ partes: [{ tipo: 'numero', fonte: 'inventada' }] }),
      () => new Promise(() => {}),
    ] as ModeloEstruturado[]) {
      const g = await gerar(pedido, cat, { modelo, tempoMs: 30 });
      expect(g.origem).toBe('regras');
      expect(usos(g.espec!).leituras).toContain('saude.agua.ver');
    }
  });
});

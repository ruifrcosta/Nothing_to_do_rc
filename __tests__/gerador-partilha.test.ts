/// <reference types="jest" />
import { base64url, codigoDe, deBase64url, lerCodigo, verificacao, MAX_CODIGO } from '@nothing/services/gerador/partilha';
import { comporPorRegras, EXEMPLOS } from '@nothing/services/gerador/compor';
import { catalogoDe } from '@nothing/services/gerador/catalogo';
import { folhas } from '@nothing/services/gerador/espec';
import { catTeste, FERRAMENTAS, METRICAS } from './gerador-fixtures';

const cat = catTeste();

describe('código curto de um widget', () => {
  test('ida e volta dá a mesma especificação, para todos os exemplos', () => {
    for (const e of EXEMPLOS) {
      const espec = comporPorRegras(e, cat).espec!;
      const c = codigoDe(espec);
      expect(c).toMatch(/^FDAIE1\.[A-Za-z0-9_-]+\.[0-9a-z]{4}$/);
      expect(c.length).toBeLessThan(MAX_CODIGO);
      const r = lerCodigo(c, cat);
      expect([e, r.ok]).toEqual([e, true]);
      // O código lido fica marcado como vindo de outra pessoa (apagar e enviar pedem confirmação).
      if (r.ok) expect(r.espec).toEqual({ ...espec, origem: 'partilha' });
    }
  });

  test('leva só a especificação: nem o pedido, nem valores', () => {
    const espec = comporPorRegras('jejum e água lado a lado', cat).espec!;
    const json = deBase64url(codigoDe(espec).split('.')[1])!;
    expect(json).not.toMatch(/pedido|lado a lado|750|hoje"?:\s*\d/);
    expect(JSON.parse(json)).toHaveProperty('R');
  });

  test('chaves dentro dos argumentos ficam como estão', () => {
    const espec = comporPorRegras('próximos 3 eventos', cat).espec!;
    const r = lerCodigo(codigoDe(espec), cat);
    expect(r.ok && (folhas(r.espec.raiz)[0] as any).fonte.args).toEqual({ periodo: 'hoje' });
  });

  test('aceita espaços e quebras de linha; recusa códigos alterados, cortados, longos ou de outra coisa', () => {
    const c = codigoDe(comporPorRegras('água', cat).espec!);
    expect(lerCodigo(`  ${c.slice(0, 10)}\n${c.slice(10)} `, cat).ok).toBe(true);
    const corpo = c.split('.')[1];
    const trocado = `FDAIE1.${corpo.slice(0, -2)}${corpo.slice(-2) === 'AA' ? 'BB' : 'AA'}.${c.split('.')[2]}`;
    expect(lerCodigo(trocado, cat)).toMatchObject({ ok: false });
    expect(lerCodigo(c.slice(0, -1), cat).ok).toBe(false);
    expect(lerCodigo('olá', cat).ok).toBe(false);
    expect(lerCodigo(`FDAIE1.${'A'.repeat(3000)}.aaaa`, cat).ok).toBe(false);
    const lixo = base64url('{nao json');
    expect(lerCodigo(`FDAIE1.${lixo}.${verificacao(lixo)}`, cat)).toMatchObject({ ok: false });
  });

  test('quem recebe valida no próprio telefone: o que lá não existe fica de fora', () => {
    const c = codigoDe(comporPorRegras('jejum e água lado a lado', cat).espec!);
    const semJejum = catalogoDe(METRICAS, FERRAMENTAS.filter((t) => !t.name.startsWith('saude.jejum')) as any);
    const r = lerCodigo(c, semJejum);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(JSON.stringify(r.espec)).not.toMatch(/jejum/);
      expect(r.avisos.join(' ')).toMatch(/saude\.jejum/);
    }
    const vazio = catalogoDe([], []);
    expect(lerCodigo(c, vazio).ok).toBe(false);
  });

  test('um código que tente ligar escrita como fonte é recusado ao validar', () => {
    const bruto = JSON.stringify({ T: 'x', R: { t: 'texto', S: { k: 'ferramenta', N: 'saude.agua.adicionar' } } });
    const corpo = base64url(bruto);
    expect(lerCodigo(`FDAIE1.${corpo}.${verificacao(corpo)}`, cat).ok).toBe(false);
  });

  test('base64url com acentos e caracteres fora do plano básico', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'Água às 7h', 'Acção 🌊 ñ']) expect(deBase64url(base64url(s))).toBe(s);
    expect(deBase64url('a')).toBeNull();
    expect(deBase64url('a+b/')).toBeNull();
  });
});

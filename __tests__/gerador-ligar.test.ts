/// <reference types="jest" />
import fs from 'fs';
import path from 'path';
import { getTool, runTool } from '@nothing/services/agente/tools';
import { pedidoDePainel, pedidoDeWidget, registarFerramentasGerador } from '../launcher/gerador/ferramentas';

/*
 * O Ecrã por pedido ligado ao resto do NOTHING: ferramentas do agente (barra FDAIE e chat), registo de widgets do
 * ecrã inicial e textos em português de Portugal e Angola.
 */

const ROOT = path.resolve(__dirname, '..');

describe('ferramentas do agente', () => {
  beforeAll(() => registarFerramentasGerador());

  test('"mostra-me o meu dia" pede um painel; frases de um só assunto ficam para as outras ferramentas', () => {
    expect(pedidoDePainel('Mostra-me o meu dia')).toBe('o meu dia');
    expect(pedidoDePainel('painel da saúde')).toBe('saúde');
    expect(pedidoDePainel('monta um painel com água e jejum')).toBe('água e jejum');
    expect(pedidoDePainel('Mostra-me Água e jejum?')).toBe('Água e jejum');
    expect(pedidoDePainel('mostra-me a bateria')).toBeNull();
    expect(pedidoDePainel('mostra-me golfinhos')).toBeNull();
    expect(pedidoDePainel('abre a rádio')).toBeNull();
  });

  test('"cria um widget com..." abre a criação com o pedido', () => {
    expect(pedidoDeWidget('Cria um widget com jejum e água')).toBe('jejum e água');
    expect(pedidoDeWidget('quero um widget')).toBe('');
    expect(pedidoDeWidget('cria uma nota')).toBeNull();
  });

  test('as duas ferramentas só lêem e só abrem ecrãs', async () => {
    for (const n of ['gerador.painel.mostrar', 'gerador.widget.criar']) {
      const t = getTool(n)!;
      expect(t.risk).toBe('read');
      expect(t.internal).toBeFalsy();
      expect(t.final).toBe(true);
    }
    expect(getTool('gerador.painel.mostrar')!.match!('mostra-me o meu dia')).toEqual({ pedido: 'o meu dia' });
    const r = await runTool('gerador.painel.mostrar', { pedido: 'o meu dia' }, { origin: 'agent' });
    expect(r.ok).toBe(true);
    expect((r.data as any).open).toEqual({ module: 'gerador', screen: 'painel', params: { pedido: 'o meu dia' } });
    const w = await runTool('gerador.widget.criar', {}, { origin: 'agent' });
    expect((w.data as any).open).toEqual({ module: 'gerador', screen: 'index', params: { criar: true } });
  });
});

describe('textos e arquitectura', () => {
  const ficheiros = [
    ...fs.readdirSync(path.join(ROOT, 'packages/services/gerador')).map((f) => path.join(ROOT, 'packages/services/gerador', f)),
    ...fs.readdirSync(path.join(ROOT, 'launcher/gerador')).map((f) => path.join(ROOT, 'launcher/gerador', f)),
    ...fs.readdirSync(path.join(ROOT, 'docs/ecossistema')).map((f) => path.join(ROOT, 'docs/ecossistema', f)),
  ];

  test('sem travessões, ponto médio, aspas angulares nem palavras do acordo de 1990', () => {
    for (const f of ficheiros) {
      const src = fs.readFileSync(f, 'utf8');
      expect([path.basename(f), /[\u2013\u2014\u00b7\u00ab\u00bb]/.test(src)]).toEqual([path.basename(f), false]);
      expect([path.basename(f), src.match(/\b(ação|ações|direção|ótimo|atualiz\w*|atual|atuais|coleção|seleção|proteção|fatura)\b/i)?.[0] ?? null]).toEqual([path.basename(f), null]);
    }
  });

  test('a lógica partilhada não importa o launcher nem apps', () => {
    for (const f of ficheiros.filter((x) => x.includes(`${path.sep}packages${path.sep}`))) {
      const src = fs.readFileSync(f, 'utf8');
      expect([path.basename(f), /from '(\.\.\/){2,}|from '@nothing\/app-|launcher\//.test(src)]).toEqual([path.basename(f), false]);
    }
  });

  test('textos visíveis sem inglês comum', () => {
    const visiveis = ficheiros.filter((f) => f.endsWith('.tsx')).map((f) => fs.readFileSync(f, 'utf8'))
      .flatMap((s) => [...s.matchAll(/(?:label|title|placeholder|hint|helper|accessibilityLabel)=["{]`?'?([^'"`}]+)/g)].map((m) => m[1]));
    for (const t of visiveis) expect([t, /\b(the|and|save|share|delete|edit|done|cancel|widget builder|loading)\b/i.test(t)]).toEqual([t, false]);
  });
});

describe('registo de widgets do ecrã inicial', () => {
  test('tipo "gerado" registado, com o pedido nas definições; especificação por instância validada', async () => {
    const { registarWidgetsGerados, especDeOpcoes, TIPO, porNoInicio, definirJuntarAoInicio } = require('../launcher/gerador/inicio');
    const { getWidgetDef } = require('../launcher/home/widgetRegistry');
    registarWidgetsGerados();
    const d = getWidgetDef(TIPO);
    expect(d).toMatchObject({ type: 'gerado', family: 'fdaie', label: 'Widget por pedido' });
    expect(d.settings[0]).toMatchObject({ key: 'pedido', kind: 'texto' });
    // Sem métricas nem ferramentas registadas neste teste: só hora e data servem.
    expect(especDeOpcoes({ espec: { raiz: { t: 'numero', fonte: { k: 'hora' } } } }, [])).toMatchObject({ raiz: { t: 'numero' } });
    expect(especDeOpcoes({ espec: { raiz: { t: 'numero', fonte: { k: 'metrica', id: 'x' } } } }, [])).toBeNull();
    expect(especDeOpcoes({ pedido: 'hora e data' }, [])).toMatchObject({ titulo: 'Hora e data' });
    expect(especDeOpcoes({}, [])).toBeNull();
    const espec = especDeOpcoes({ pedido: 'hora' }, []);
    expect(await porNoInicio(espec)).toBe(false);
    const juntar = jest.fn(async () => true);
    definirJuntarAoInicio(juntar);
    expect(await porNoInicio(espec, { guardado: 'g1', pedido: 'hora' })).toBe(true);
    expect(juntar).toHaveBeenCalledWith('gerado', { espec, guardado: 'g1', pedido: 'hora' }, espec.tamanho);
    definirJuntarAoInicio(null);
  });
});

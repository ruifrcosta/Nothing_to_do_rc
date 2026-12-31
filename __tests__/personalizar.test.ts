import fs from 'fs';
import path from 'path';
import {
  RASCUNHO_BASE, ESTILOS_INICIO, ESTILOS_BLOQUEIO, POSICOES_BARRA, POSICOES_DOCA, POSICOES_RELOGIO, FORMAS_ICONE, ESTILOS_ICONE,
  ajustar, aplicarConjunto, avaliarContraste, base64url, conjuntoDoRascunho, criarHistorico, deBase64url, desfazer, destaquesDoFundo, diferencas,
  executarPlano, exportarEstilo, importarEstilo, mudar, normalizarRascunho, planoAplicar, podeDesfazer, podeRefazer, refazer, resumoMudancas,
  type Rascunho, type Seccao,
} from '../packages/core/personalizar';
import { LETRA_BASE, PARES_LETRA, comLetra, normalizarLetra, paresDisponiveis, parDoTema } from '../packages/core/temas/letra';
import { TEMAS, temaPorId } from '../packages/core/temas/catalogo';
import { exportarCodigo } from '../packages/core/temas/personalizado';
import { comAjustes, normalizarAjustes } from '../packages/core/temas/personalizado';
import { FONTES, tokensDe } from '../packages/core/temas/tokens';
import { LAYOUTS, PRESETS, CLOCK_POSITIONS, BAR_POSITIONS, DOCK_POSITIONS } from '../launcher/home/ecra/disposicoes';
import { ICON_SHAPES, ICON_STYLES } from '../packages/ui/themedIcons';

const R = (patch: Partial<Rascunho> = {}): Rascunho => ({ ...RASCUNHO_BASE, ...patch });

describe('histórico do Personalizar', () => {
  test('mudar, desfazer e refazer', () => {
    let h = criarHistorico(1);
    h = mudar(h, 2); h = mudar(h, 3);
    expect(h.presente).toBe(3);
    h = desfazer(h); expect(h.presente).toBe(2);
    h = desfazer(h); expect(h.presente).toBe(1);
    expect(podeDesfazer(h)).toBe(false);
    h = refazer(h); expect(h.presente).toBe(2);
    expect(podeRefazer(h)).toBe(true);
    h = mudar(h, 9);
    expect(podeRefazer(h)).toBe(false);
  });
  test('valor igual não cria entrada; a mesma chave em pouco tempo junta-se', () => {
    let h = criarHistorico({ a: 1 });
    h = mudar(h, { a: 1 });
    expect(h.passado).toHaveLength(0);
    h = mudar(h, { a: 2 }, { chave: 'escala', agora: 1000 });
    h = mudar(h, { a: 3 }, { chave: 'escala', agora: 1300 });
    h = mudar(h, { a: 4 }, { chave: 'escala', agora: 1500 });
    expect(h.passado).toEqual([{ a: 1 }]);
    h = mudar(h, { a: 5 }, { chave: 'escala', agora: 5000 });
    expect(h.passado).toHaveLength(2);
    expect(desfazer(desfazer(h)).presente).toEqual({ a: 1 });
  });
  test('limite de entradas', () => {
    let h = criarHistorico(0);
    for (let i = 1; i <= 200; i++) h = mudar(h, i);
    expect(h.passado.length).toBeLessThanOrEqual(60);
  });
});

describe('rascunho', () => {
  test('as listas batem com as do launcher', () => {
    expect([...ESTILOS_INICIO].sort()).toEqual(LAYOUTS.map((l) => l.id).sort());
    expect([...POSICOES_RELOGIO].sort()).toEqual(CLOCK_POSITIONS.map((x) => x.id).sort());
    expect([...POSICOES_BARRA].sort()).toEqual(BAR_POSITIONS.map((x) => x.id).sort());
    expect([...POSICOES_DOCA].sort()).toEqual(DOCK_POSITIONS.map((x) => x.id).sort());
    expect([...FORMAS_ICONE].sort()).toEqual(ICON_SHAPES.map((x) => x.id).sort());
    expect([...ESTILOS_ICONE].sort()).toEqual(ICON_STYLES.map((x) => x.id).sort());
    const sys = fs.readFileSync(path.join(__dirname, '..', 'launcher', 'system.ts'), 'utf8');
    for (const b of ESTILOS_BLOQUEIO) expect(sys).toContain(`id: '${b}'`);
  });
  test('normalizar repõe o que não se conhece', () => {
    const r = normalizarRascunho({ tema: 'X Y', destaque: 'azul', modo: 'sepia', inicio: { style: 'zzz', dockCount: 99, margin: -3 }, icones: { forma: 'estrela' }, fundo: { tipo: 'video' }, letra: { escala: 9, par: 'comic' } });
    expect(r.tema).toBe('fdaie');
    expect(r.destaque).toBeNull();
    expect(r.modo).toBe('system');
    expect(r.inicio.style).toBe('widgets');
    expect(r.inicio.dockCount).toBe(6);
    expect(r.inicio.margin).toBe(8);
    expect(r.icones.forma).toBe('circulo');
    expect(r.fundo.tipo).toBe('tema');
    expect(r.letra.par).toBeNull();
    expect(r.letra.escala).toBe(1.3);
    expect(normalizarRascunho(RASCUNHO_BASE)).toEqual(RASCUNHO_BASE);
  });
  test('diferenças e resumo', () => {
    const b = R({ destaque: '#2F6BEA', letra: { ...LETRA_BASE, escala: 1.1 } });
    expect(diferencas(RASCUNHO_BASE, b)).toEqual(['destaque', 'letra']);
    expect(resumoMudancas(['destaque', 'letra'])).toBe('Muda cor de destaque e letra');
    expect(resumoMudancas([])).toBe('Sem mudanças');
    expect(resumoMudancas(['tema', 'letra', 'inicio', 'fundo', 'icones'])).toBe('5 mudanças');
  });
  test('ajustar guarda só o que difere do tema de base', () => {
    const base = temaPorId('fdaie')!;
    let a = ajustar({}, base, 'raio', 'recto');
    expect(a).toEqual({ raio: 'recto' });
    a = ajustar(a, base, 'raio', base.raio);
    expect(a).toEqual({});
    expect(ajustar({}, base, 'raio', 'triangular')).toEqual({});
  });
});

describe('plano de aplicar', () => {
  test('o tema vem primeiro e arrasta cor, ajustes e modo; o fundo vem no fim', () => {
    const depois = R({ tema: 'matriz', destaque: '#2F6BEA', ajustes: { raio: 'recto' }, fundo: { ...RASCUNHO_BASE.fundo, tipo: 'gerado' }, inicio: { ...RASCUNHO_BASE.inicio, style: 'lista' } });
    const p = planoAplicar(RASCUNHO_BASE, depois);
    expect(p[0]).toBe('tema');
    expect(p).toEqual(['tema', 'ajustes', 'destaque', 'modo', 'inicio', 'fundo']);
    expect(planoAplicar(RASCUNHO_BASE, RASCUNHO_BASE)).toEqual([]);
  });
  test('sem falhas corre todos os passos e junta os avisos', async () => {
    const feitos: Seccao[] = [];
    const r = await executarPlano(['tema', 'fundo'], async (s) => { feitos.push(s); return s === 'fundo' ? 'Desenhado só no FDAIE.' : undefined; }, async () => {});
    expect(r.ok).toBe(true);
    expect(feitos).toEqual(['tema', 'fundo']);
    expect(r.avisos).toEqual(['Desenhado só no FDAIE.']);
  });
  test('um passo que falha repõe o que falhou e os anteriores, pela ordem inversa', async () => {
    const repostos: Seccao[] = [];
    const r = await executarPlano(['tema', 'letra', 'fundo', 'bloqueio'],
      async (s) => { if (s === 'fundo') throw new Error('recusado'); },
      async (s) => { if (s === 'letra') throw new Error('também falha'); repostos.push(s); });
    expect(r.ok).toBe(false);
    expect(r.falhou).toBe('fundo');
    expect(r.feitos).toEqual(['tema', 'letra']);
    expect(repostos).toEqual(['fundo', 'tema']);
  });
});

describe('estilos completos', () => {
  test('aplicar um estilo muda tema, disposição e widgets e repõe a cor livre', () => {
    const lista = PRESETS.find((p) => p.id === 'lista')!;
    const r = aplicarConjunto(R({ destaque: '#123456', ajustes: { raio: 'recto' } }), lista, 't');
    expect(r.tema).toBe('lista');
    expect(r.destaque).toBeNull();
    expect(r.ajustes).toEqual({});
    expect(r.inicio.style).toBe('lista');
    expect(r.inicio.dockPos).toBe('escondida');
    expect(r.paginas[0][0]).toMatchObject({ type: 'agenda-contagem', w: 4, h: 1, size: 'm' });
    expect(conjuntoDoRascunho(r, PRESETS)).toBe('lista');
  });
  test('todas as predefinições dão rascunhos válidos', () => {
    for (const p of PRESETS) {
      const r = aplicarConjunto(RASCUNHO_BASE, p, 'x');
      expect(normalizarRascunho(r)).toEqual(r);
      if (p.theme) expect(temaPorId(p.theme.estilo)).toBeTruthy();
    }
  });
});

describe('código de partilha FD1', () => {
  test('base64url ida e volta, com acentos', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'Ecrã inicial, ação', '{"x":[1,2]}']) expect(deBase64url(base64url(s))).toBe(s);
    expect(deBase64url('***')).toBeNull();
  });
  test('exportar e importar devolve o mesmo estilo, sem a imagem nem dados dos widgets', () => {
    const r = R({
      tema: 'matriz', destaque: '#2F6BEA', modo: 'dark', ajustes: { raio: 'recto' }, letra: { par: 'tecnica', escala: 1.1, peso: 'leve', pontos: true },
      inicio: { ...RASCUNHO_BASE.inicio, style: 'mosaico', dockCount: 4 },
      paginas: [[{ id: 'a', type: 'nota-fixada', size: 'l', w: 2, h: 2, opts: { texto: 'segredo' } }, { id: 'b', type: 'pilha', size: 'l', w: 4, h: 4, opts: { stack: ['jejum'] } }]],
      fundo: { ...RASCUNHO_BASE.fundo, tipo: 'imagem', imagem: { uri: 'file:///foto.jpg', escurecer: 0.2, desfocar: true } },
    });
    const code = exportarEstilo(r);
    expect(code).toMatch(/^FD1-[A-Za-z0-9_-]+-[0-9A-Z]{2}$/);
    expect(code).not.toContain('segredo');
    const dentro = deBase64url(code.split('-').slice(1, -1).join('-'))!;
    expect(dentro).not.toContain('foto.jpg');
    expect(dentro).not.toContain('segredo');
    const meu = R({ fundo: { ...RASCUNHO_BASE.fundo, imagem: { uri: 'file:///minha.jpg', escurecer: 0, desfocar: false } } });
    const res = importarEstilo(`  ${code}  `, meu);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.tipo).toBe('estilo');
    expect(res.rascunho.tema).toBe('matriz');
    expect(res.rascunho.letra).toEqual(r.letra);
    expect(res.rascunho.inicio.style).toBe('mosaico');
    expect(res.rascunho.fundo.tipo).toBe('tema');
    expect(res.rascunho.fundo.imagem.uri).toBe('file:///minha.jpg');
    expect(res.rascunho.paginas[0][1].opts).toEqual({ stack: ['jejum'] });
    expect(res.rascunho.paginas[0][0].opts).toBeUndefined();
  });
  test('tema próprio viaja com o código', () => {
    const espec = { base: 'g', destaque: '#FF8800', neutros: { matiz: 200, croma: 0.1, luzClaro: 0.95, luzEscuro: 0.05 } };
    const res = importarEstilo(exportarEstilo(R({ tema: 'meu-abc' }), espec), RASCUNHO_BASE);
    expect(res.ok && res.especTema).toEqual(espec);
  });
  test('códigos estragados e códigos NT1', () => {
    const code = exportarEstilo(RASCUNHO_BASE);
    expect(importarEstilo(code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A'), RASCUNHO_BASE).ok).toBe(false);
    expect(importarEstilo('olá', RASCUNHO_BASE)).toEqual({ ok: false, motivo: 'Este texto não é um código de estilo do FDAIE.' });
    const nothing = temaPorId('nothing')!;
    const nt = exportarCodigo({ base: 'nothing', destaque: '#2F6BEA', modo: 'escuro' }, nothing);
    const r = importarEstilo(nt, R({ inicio: { ...RASCUNHO_BASE.inicio, style: 'lista' } }));
    expect(r.ok && r.tipo).toBe('tema');
    if (r.ok) { expect(r.rascunho.tema).toBe('nothing'); expect(r.rascunho.modo).toBe('dark'); expect(r.rascunho.inicio.style).toBe('lista'); }
  });
});

describe('contraste e cores do fundo', () => {
  test('todos os temas do catálogo cumprem nos dois modos', () => {
    for (const t of TEMAS) for (const p of [t.claro, t.escuro]) expect(avaliarContraste(p).nivel).not.toBe('fraco');
  });
  test('uma paleta com destaque apagado é fraca', () => {
    const p = { ...temaPorId('fdaie')!.claro, accent: '#EEEEEE' };
    const a = avaliarContraste(p);
    expect(a.nivel).toBe('fraco');
    expect(a.frase).toMatch(/^Contraste fraco/);
  });
  test('cores do fundo: sem cinzentos, sem repetidas, ajustadas a 3 para 1', () => {
    const c = destaquesDoFundo({ vivid: '#FF3300', secondary: '#FF3A08', dominant: '#808080' }, ['#FFFFFF']);
    expect(c).toHaveLength(1);
    expect(destaquesDoFundo(null, ['#FFFFFF'])).toEqual([]);
  });
});

describe('letra', () => {
  test('pares mudam as letras do tema; pontos põe os títulos em pontos', () => {
    const t = temaPorId('fdaie')!;
    expect(comLetra(t, LETRA_BASE)).toBe(t);
    const g = comLetra(t, { ...LETRA_BASE, par: 'geometrica' });
    expect([g.fonte, g.titulos, g.etiquetas]).toEqual(['outfit', 'corpo', 'texto']);
    expect(comLetra(t, { ...LETRA_BASE, pontos: true }).titulos).toBe('pontos');
    expect(parDoTema(t)).toBe('propria');
    expect(parDoTema(temaPorId('fdaie-papel')!)).toBe('fdaie');
  });
  test('sem ficheiros, a letra própria não aparece e é ignorada', () => {
    expect(paresDisponiveis(false).some((p) => p.id === 'propria')).toBe(false);
    expect(paresDisponiveis(true).some((p) => p.id === 'propria')).toBe(true);
    const t = temaPorId('fdaie-papel')!;
    expect(comLetra(t, { ...LETRA_BASE, par: 'propria' }, false)).toBe(t);
    expect(comLetra(t, { ...LETRA_BASE, par: 'propria' }, true).fonte).toBe('propria');
  });
  test('com os ficheiros, o par FDAIE é o primeiro e tem o nome da letra', () => {
    const pares = paresDisponiveis(true);
    expect(pares[0]).toMatchObject({ id: 'propria', nome: 'FDAIE' });
    expect(pares.find((p) => p.id === 'fdaie')?.nome).toBe('Clássica');
    expect(FONTES.propria).toMatchObject({ nome: 'FDAIE', regular: 'Propria-Regular', negrito: 'Propria-Bold', medio: 'Propria-Medium' });
  });
  test('tokens: escala, peso leve e mono', () => {
    const t = comLetra(temaPorId('fdaie')!, LETRA_BASE);
    const forte = tokensDe(t, 0.5, LETRA_BASE);
    const leve = tokensDe(t, 0.5, { ...LETRA_BASE, peso: 'leve', escala: 1.25 });
    expect(forte.dot).toBe('Propria-Display');
    expect(forte.displayItalic).toBe('Propria-Italic');
    expect(forte.numeral).toBe('Propria-Display');
    expect(leve.dot).toBe('Propria-Bold');
    expect(leve.display).toBe(leve.dot);
    expect(leve.fontScale).toBe(1.25);
    expect(forte.mono).toBe('Propria-Mono');
    const classica = tokensDe(comLetra(t, { ...LETRA_BASE, par: 'fdaie' }), 0.5, { ...LETRA_BASE, peso: 'leve' });
    expect(classica.dot).toBe('SpaceGrotesk');
    expect(classica.displayItalic).toBe('SpaceGrotesk');
    expect(classica.mono).toBe('JetBrainsMono');
    expect(tokensDe(comLetra(t, { ...LETRA_BASE, pontos: true, peso: 'leve' }), 0.5).dot).toBe('DotoRedondo');
  });
  test('normalizar a letra', () => {
    expect(normalizarLetra(null)).toEqual(LETRA_BASE);
    expect(normalizarLetra({ par: 'tecnica', escala: 0.5, peso: 'leve', pontos: 1 })).toEqual({ par: 'tecnica', escala: 0.85, peso: 'leve', pontos: false });
    expect(PARES_LETRA.map((p) => p.id)).toContain('propria');
  });
  test('ajustes ao tema', () => {
    const t = temaPorId('fdaie')!;
    expect(comAjustes(t, {})).toBe(t);
    expect(comAjustes(t, { raio: 'recto' }).raio).toBe('recto');
    expect(normalizarAjustes({ raio: 'oval', densidade: 'compacta', x: 1 })).toEqual({ densidade: 'compacta' });
  });
});

describe('letra própria', () => {
  test('o guião diz que os ficheiros gerados estão em dia e App.tsx regista-os', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'App.tsx'), 'utf8');
    expect(app).toContain('...FICHEIROS_LETRA_PROPRIA');
    const { execFileSync } = require('child_process');
    expect(() => execFileSync('node', [path.join(__dirname, '..', 'scripts', 'letra-propria.mjs'), '--verificar'], { stdio: 'pipe' })).not.toThrow();
  });
});

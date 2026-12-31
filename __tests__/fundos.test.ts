import { contrast, luminance } from '@nothing/core/temas/cor';
import { temaPorId } from '@nothing/core/temas/catalogo';
import {
  TIPOS_FUNDO, analiseDaReceita, coresDoTema, destaqueDoFundo, ligacaoDe, mensagemResultado, mesmaReceita, normalizarReceita,
  outraVariacao, receitaDoTema, seguirTema, tamanhoDeEcra, tamanhoFundo,
} from '@nothing/core/fundos/modelo';
import { INCLINACAO_BARRA, LARGURA_PLANO, contarPontos, planoFundo, planoJson, tresBarras } from '@nothing/core/fundos/plano';
import { FUNDO_BASE } from '@nothing/core/personalizar/rascunho';
import { svgDoPlano, uriDoPlano } from '@nothing/core/fundos/svg';

const t = temaPorId('nothing')!;

describe('Fundos: tamanho real do bitmap', () => {
  it('usa o ecrã inteiro na vertical, mesmo que venha na horizontal', () => {
    expect(tamanhoFundo(1080, 2340)).toEqual({ w: 1080, h: 2340 });
    expect(tamanhoFundo(2340, 1080)).toEqual({ w: 1080, h: 2340 });
  });
  it('S24 Ultra (1440 x 3120) cabe inteiro; ecrãs maiores reduzem sem deformar', () => {
    expect(tamanhoFundo(1440, 3120)).toEqual({ w: 1440, h: 3120 });
    const r = tamanhoFundo(2160, 4680);
    expect(r.h).toBeLessThanOrEqual(3600);
    expect(r.w / r.h).toBeCloseTo(2160 / 4680, 2);
  });
  it('pontos e densidade do React Native dão os píxeis reais (412 x 915 a 2,625)', () => {
    expect(tamanhoDeEcra(412, 915, 2.625)).toEqual({ w: 1082, h: 2402 });
  });
  it('nunca fica abaixo de 360 x 640 nem aceita valores estranhos', () => {
    expect(tamanhoFundo(100, 100)).toEqual({ w: 360, h: 640 });
    expect(tamanhoFundo(NaN, 0)).toEqual({ w: 1080, h: 2340 });
  });
});

describe('Fundos: receitas e cores', () => {
  it('normaliza receitas antigas ou estragadas', () => {
    const r = normalizarReceita({ tipo: 'nada' as any, fundo: 'azul', densidade: 9, semente: -5.7 });
    expect(r.tipo).toBe('cursor');
    expect(r.fundo).toMatch(/^#[0-9A-F]{6}$/i);
    expect(r.densidade).toBe(1);
    expect(r.semente).toBe(5);
  });
  it('as cores vêm do tema: fundo do tema, destaque do tema, padrão discreto', () => {
    const c = coresDoTema(t.escuro, 'dark', 'cursor');
    expect(c.fundo).toBe(t.escuro.bg);
    expect(c.destaque).toBe(t.escuro.accent);
    // O padrão fica perto do fundo (não compete com os widgets).
    expect(contrast(c.tinta, c.fundo)).toBeLessThan(2);
  });
  it('o preto AMOLED é preto puro em qualquer tema', () => {
    const r = receitaDoTema(t.claro, 'light', 'amoled');
    expect([r.fundo, r.fundo2, r.tinta]).toEqual(['#000000', '#000000', '#000000']);
    expect(planoFundo(r).formas).toHaveLength(0);
    expect(planoFundo(r).fundo).toBe('#000000');
  });
  it('seguir o tema troca só as cores', () => {
    const r = receitaDoTema(t.escuro, 'dark', 'pontos', { semente: 42, densidade: 0.8 });
    const outro = temaPorId('tonal-azul')!;
    const s = seguirTema(r, outro.claro, 'light');
    expect(s.semente).toBe(42);
    expect(s.densidade).toBe(0.8);
    expect(s.fundo).toBe(outro.claro.bg);
    expect(mesmaReceita(r, s)).toBe(false);
    expect(mesmaReceita(r, { ...r })).toBe(true);
  });
  it('outra variação muda a semente de forma determinista', () => {
    const r = receitaDoTema(t.escuro, 'dark', 'cursor');
    expect(outraVariacao(r).semente).not.toBe(r.semente);
    expect(outraVariacao(r).semente).toBe(outraVariacao(r).semente);
  });
});

describe('Fundos: plano determinista', () => {
  it('a mesma semente dá o mesmo plano; outra semente dá outro', () => {
    for (const { id } of TIPOS_FUNDO) {
      const r = receitaDoTema(t.escuro, 'dark', id, { semente: 11 });
      expect(planoJson(planoFundo(r, 2.1667))).toBe(planoJson(planoFundo(r, 2.1667)));
    }
    const a = receitaDoTema(t.escuro, 'dark', 'cursor', { semente: 1 });
    expect(planoJson(planoFundo(a))).not.toBe(planoJson(planoFundo({ ...a, semente: 2 })));
  });
  it('usa unidades de largura 1000 e a proporção do ecrã', () => {
    const p = planoFundo(receitaDoTema(t.escuro, 'dark', 'linhas'), 2.1667);
    expect(p.w).toBe(LARGURA_PLANO);
    expect(p.h).toBe(2167);
    expect(planoFundo(receitaDoTema(t.escuro, 'dark', 'linhas'), 9).h).toBe(3000);
  });
  it('todas as formas ficam dentro do ecrã e com opacidade válida', () => {
    for (const { id } of TIPOS_FUNDO) {
      for (const d of [0, 0.5, 1]) {
        const p = planoFundo(receitaDoTema(t.claro, 'light', id, { densidade: d, semente: 3 }));
        for (const f of p.formas) {
          if (f.k === 'grelha') { expect(f.passo).toBeGreaterThan(10); continue; }
          if (f.k === 'c' || f.k === 'r') { expect(f.a).toBeGreaterThanOrEqual(0); expect(f.a).toBeLessThanOrEqual(1); }
          if (f.k === 'r') { expect(f.x).toBeGreaterThanOrEqual(0); expect(f.x + f.w).toBeLessThanOrEqual(p.w + 1); expect(f.y).toBeGreaterThanOrEqual(0); expect(f.y + f.h).toBeLessThanOrEqual(p.h); }
        }
      }
    }
  });
  it('a densidade aumenta o número de traços e pontos sem passar de um limite razoável', () => {
    const leve = contarPontos(planoFundo(receitaDoTema(t.escuro, 'dark', 'pontos', { densidade: 0 })));
    const densa = contarPontos(planoFundo(receitaDoTema(t.escuro, 'dark', 'pontos', { densidade: 1 })));
    expect(densa).toBeGreaterThan(leve);
    expect(densa).toBeLessThan(5000);
  });
  it('o cursor (assinatura) é o último traço, na cor de destaque', () => {
    const r = receitaDoTema(t.escuro, 'dark', 'cursor');
    const p = planoFundo(r);
    const destaque = p.formas.filter((f) => (f.k === 'r' || f.k === 'c') && f.cor === r.destaque);
    expect(destaque).toHaveLength(1);
  });
  it('o grão só aparece quando pedido', () => {
    expect(planoFundo(receitaDoTema(t.escuro, 'dark', 'gradiente', { grao: 1 })).grao?.alfa).toBeGreaterThan(0.1);
    expect(planoFundo(receitaDoTema(t.escuro, 'dark', 'pontos', { grao: 0 })).grao).toBeNull();
  });
});

describe('Fundos: SVG para a web', () => {
  it('gera SVG válido e um endereço data:', () => {
    const p = planoFundo(receitaDoTema(t.escuro, 'dark', 'pontos'));
    const s = svgDoPlano(p);
    expect(s.startsWith('<svg')).toBe(true);
    expect(s).toContain('<pattern');
    expect(s).toContain('viewBox="0 0 1000 2167"');
    expect(uriDoPlano(p).startsWith('data:image/svg+xml;utf8,')).toBe(true);
  });
  it('não deixa passar texto estranho nas cores', () => {
    const p = planoFundo(receitaDoTema(t.escuro, 'dark', 'cursor'));
    p.fundo = '#000"/><script>';
    expect(svgDoPlano(p)).not.toContain('<script>');
  });
});

describe('Fundos: análise e ligação ao tema', () => {
  it('análise sem ler píxeis: cores da receita, luz e cinco faixas', () => {
    const r = receitaDoTema(t.claro, 'light', 'pontos');
    const a = analiseDaReceita(r);
    expect(a.dominant).toBe(r.fundo);
    expect(a.vivid).toBe(r.destaque);
    expect(a.bands).toHaveLength(5);
    expect(a.darkText).toBe(luminance(r.fundo) > 0.5);
    // Os pontos apagam-se para baixo: menos detalhe em baixo, os widgets vão para lá se for preciso.
    expect(a.bands[4].busy).toBeLessThan(a.bands[0].busy);
  });
  it('destaque do fundo: cor viva legível sobre o fundo do tema, ou nada', () => {
    const c = destaqueDoFundo({ vivid: '#2F6BEA' }, '#0A0A0A');
    expect(c).not.toBeNull();
    expect(contrast(c!, '#0A0A0A')).toBeGreaterThanOrEqual(3);
    expect(destaqueDoFundo({ vivid: '#808080', dominant: '#111111' }, '#0A0A0A')).toBeNull();
    const claro = destaqueDoFundo({ vivid: '#FFD54A' }, '#FFFFFF');
    expect(claro && contrast(claro, '#FFFFFF')).toBeGreaterThanOrEqual(3);
  });
  it('as duas ligações nunca ficam activas ao mesmo tempo', () => {
    expect(ligacaoDe(true, true)).toBe('tema-segue-fundo');
    expect(ligacaoDe(true, false)).toBe('fundo-segue-tema');
    expect(ligacaoDe(false, false)).toBe('independentes');
  });
});

describe('Fundos: mensagens de resultado', () => {
  it('sucesso completo, parcial e falhas com motivo', () => {
    expect(mensagemResultado({ ok: true, home: true, lock: true, reason: null }, 'both')).toEqual({ ok: true, texto: 'Fundo aplicado ao início e ao bloqueio.' });
    expect(mensagemResultado({ ok: true, home: true, lock: false, reason: null }, 'both').texto).toContain('O bloqueio não aceitou');
    expect(mensagemResultado({ ok: false, home: false, lock: null, reason: 'permissao' }, 'home').texto).toContain('autorização');
    expect(mensagemResultado({ ok: false, home: null, lock: null, reason: 'bloqueado' }, 'home').texto).toContain('política');
    expect(mensagemResultado(null, 'home').ok).toBe(false);
  });
  it('avisa da Huawei e da Samsung quando o bloqueio é pedido', () => {
    expect(mensagemResultado({ ok: true, home: true, lock: true, reason: null, manufacturer: 'HUAWEI' }, 'both').texto).toContain('Desbloqueio com revista');
    expect(mensagemResultado({ ok: true, home: true, lock: true, reason: null, manufacturer: 'samsung' }, 'lock').texto).toContain('bloqueio dinâmico');
    expect(mensagemResultado({ ok: true, home: true, lock: null, reason: null, manufacturer: 'HUAWEI' }, 'home').texto).not.toContain('revista');
  });
  it('o texto segue as regras de escrita (sem travessões)', () => {
    for (const reason of ['permissao', 'memoria', 'nao-suportado', 'bloqueado', 'imagem', 'falha'] as const) {
      expect(mensagemResultado({ ok: false, home: null, lock: null, reason }, 'both').texto).not.toMatch(/[\u2013\u2014\u00b7]/);
    }
  });
});

describe('Fundos da marca FDE/AI', () => {
  const marca = ['grelha', 'faixa', 'desenho', 'barras'] as const;
  const cor = (p: ReturnType<typeof planoFundo>, c: string) => p.formas.filter((f) => 'cor' in f && f.cor === c);
  it('aparecem primeiro na lista e são os gerados de origem do Personalizar', () => {
    expect(TIPOS_FUNDO.slice(0, 4).map((x) => x.id)).toEqual([...marca]);
    expect(FUNDO_BASE.gerado.tipo).toBe('grelha');
  });
  it('grelha: linhas finas, círculo e mira na cor de destaque, anel tracejado e matriz de pontos', () => {
    const r = receitaDoTema(t.escuro, 'dark', 'grelha');
    const p = planoFundo(r);
    expect(p.formas.filter((f) => f.k === 'linha').length).toBeGreaterThan(20);
    expect(p.formas.some((f) => f.k === 'c' && f.cor === r.destaque && f.r > 150)).toBe(true);
    expect(p.formas.some((f) => f.k === 'arco' && f.tracejado > 0)).toBe(true);
    expect(p.formas.some((f) => f.k === 'matriz')).toBe(true);
    expect(cor(p, r.destaque).filter((f) => f.k === 'linha')).toHaveLength(2);
  });
  it('faixa: uma faixa horizontal na cor de destaque até à beira direita, cantos e três barras', () => {
    const r = receitaDoTema(t.claro, 'light', 'faixa');
    const p = planoFundo(r);
    const faixa = p.formas.find((f) => f.k === 'r' && f.cor === r.destaque && f.a === 1);
    expect(faixa && faixa.k === 'r' && faixa.x + faixa.w).toBeCloseTo(p.w, 0);
    expect(cor(p, r.destaque).filter((f) => f.k === 'poli')).toHaveLength(3);
    expect(cor(p, r.destaque).filter((f) => f.k === 'linha')).toHaveLength(4);
  });
  it('desenho: arcos, linhas de construção, matriz e um ponto de destaque', () => {
    const p = planoFundo(receitaDoTema(t.claro, 'light', 'desenho', { densidade: 1 }));
    expect(p.formas.filter((f) => f.k === 'arco').length).toBeGreaterThanOrEqual(6);
    expect(p.formas.some((f) => f.k === 'matriz' && f.cols * f.rows >= 40)).toBe(true);
  });
  it('barras: o padrão /// com um só grupo de três na cor de destaque, inclinado 22 graus', () => {
    const r = receitaDoTema(t.escuro, 'dark', 'barras');
    const p = planoFundo(r);
    const vermelhas = cor(p, r.destaque).filter((f) => f.k === 'poli');
    expect(vermelhas).toHaveLength(3);
    const b = vermelhas[0];
    if (b.k !== 'poli') throw new Error('não é polígono');
    const altura = b.pts[1] - b.pts[7], desvio = b.pts[6] - b.pts[0];
    expect(desvio / altura).toBeCloseTo(INCLINACAO_BARRA, 1);
    expect(tresBarras(0, 100, 50, '#000000', 1).formas).toHaveLength(3);
  });
  it('desenho limitado, opacidades válidas e SVG com linhas, arcos e polígonos', () => {
    for (const id of marca) for (const d of [0, 1]) {
      const r = receitaDoTema(t.escuro, 'dark', id, { densidade: d });
      const p = planoFundo(r, 2.4);
      expect(contarPontos(p)).toBeLessThan(2500);
      for (const f of p.formas) if ('a' in f) { expect(f.a).toBeGreaterThanOrEqual(0); expect(f.a).toBeLessThanOrEqual(1); }
      const s = svgDoPlano(p);
      expect(s.startsWith('<svg')).toBe(true);
      expect(s).not.toContain('NaN');
    }
    expect(svgDoPlano(planoFundo(receitaDoTema(t.escuro, 'dark', 'barras')))).toContain('<polygon');
    expect(svgDoPlano(planoFundo(receitaDoTema(t.escuro, 'dark', 'desenho')))).toContain(' A');
    expect(svgDoPlano(planoFundo(receitaDoTema(t.escuro, 'dark', 'faixa')))).toContain('<line');
  });
  it('a análise da receita conhece os quatro desenhos', () => {
    for (const id of marca) expect(analiseDaReceita(receitaDoTema(t.escuro, 'dark', id)).bands).toHaveLength(5);
  });
});

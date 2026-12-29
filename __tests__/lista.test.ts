import {
  LETRAS, compararNomes, favoritasIniciais, favoritasValidas, gestoLinha, juntarFavorita, letraDe, letraNaPosicao, letrasComApps, moverFavorita,
  onda, pacoteDe, reporFavorita, resumoNotificacoes, seccaoMaisProxima, seccoes, tirarFavorita, MAX_FAVORITAS,
} from '../launcher/home/ecra/lista';
import { GRUPOS, GRUPO_DA_DISPOSICAO, LAYOUTS, PRESETS, grupoDe, presetsPorGrupo } from '../launcher/home/ecra/disposicoes';

describe('Lista: letras e índice', () => {
  it('letra sem acentos; números e símbolos vão para #', () => {
    expect(letraDe('Árvore')).toBe('A');
    expect(letraDe('ébano')).toBe('E');
    expect(letraDe('Çedilha')).toBe('C');
    expect(letraDe('9GAG')).toBe('#');
    expect(letraDe('  notas')).toBe('N');
    expect(letraDe('')).toBe('#');
    expect(LETRAS).toHaveLength(27);
  });
  it('ordena como se lê em português, com # no fim', () => {
    const nomes = ['Zoom', 'água', 'Banco', '7 Minutos', 'Ábaco', 'agenda'];
    expect([...nomes].sort(compararNomes)).toEqual(['Ábaco', 'agenda', 'água', 'Banco', 'Zoom', '7 Minutos']);
  });
  it('agrupa em secções por letra', () => {
    const s = seccoes(['Mapas', 'Música', 'Agenda', 'Notas', '2FA'], (x) => x);
    expect(s.map((x) => x.letra)).toEqual(['A', 'M', 'N', '#']);
    expect(s[1].itens).toEqual(['Mapas', 'Música']);
    expect(letrasComApps(['Mapas', 'Agenda'], (x) => x)).toEqual(new Set(['M', 'A']));
  });
  it('letra sob o dedo, com limites', () => {
    expect(letraNaPosicao(0, 270)).toEqual({ indice: 0, letra: 'A' });
    expect(letraNaPosicao(269, 270)).toEqual({ indice: 26, letra: '#' });
    expect(letraNaPosicao(-50, 270).letra).toBe('A');
    expect(letraNaPosicao(9999, 270).letra).toBe('#');
    expect(letraNaPosicao(135, 270).letra).toBe('N');
    expect(letraNaPosicao(10, 0).letra).toBe('A');
  });
  it('uma letra sem apps salta para a secção seguinte que tenha', () => {
    const s = seccoes(['Agenda', 'Mapas', 'Zoom'], (x) => x);
    expect(seccaoMaisProxima(s, 'B')).toBe(1);
    expect(seccaoMaisProxima(s, 'M')).toBe(1);
    expect(seccaoMaisProxima(s, '#')).toBe(2);
    expect(seccaoMaisProxima([], 'A')).toBe(-1);
  });
  it('efeito de onda: cresce na letra activa e apaga-se até ao raio', () => {
    expect(onda(5, null)).toEqual({ escala: 1, desvio: 0 });
    const a = onda(5, 5), b = onda(6, 5), c = onda(8, 5);
    expect(a.escala).toBeCloseTo(2.1);
    expect(b.escala).toBeGreaterThan(1);
    expect(b.escala).toBeLessThan(a.escala);
    expect(c).toEqual({ escala: 1, desvio: 0 });
    expect(onda(4, 5).escala).toBeCloseTo(b.escala);
  });
});

describe('Lista: favoritas com Desfazer', () => {
  it('iniciais: sugeridas e depois mais usadas, sem repetir', () => {
    expect(favoritasIniciais(['a', 'b'], ['b', 'c', 'd'], 3)).toEqual(['a', 'b', 'c']);
    expect(favoritasValidas(['a', 'x', 'b'], new Set(['a', 'b']))).toEqual(['a', 'b']);
  });
  it('tirar e repor no mesmo lugar', () => {
    const { favs, desfazer } = tirarFavorita(['a', 'b', 'c'], 'b');
    expect(favs).toEqual(['a', 'c']);
    expect(reporFavorita(favs, desfazer)).toEqual(['a', 'b', 'c']);
    expect(tirarFavorita(['a'], 'z').desfazer).toBeNull();
    expect(reporFavorita(['a', 'b'], { key: 'b', pos: 0 })).toEqual(['a', 'b']);
  });
  it('juntar não repete e respeita o máximo', () => {
    expect(juntarFavorita(['a'], 'a')).toEqual(['a']);
    const muitas = Array.from({ length: MAX_FAVORITAS }, (_, i) => `k${i}`);
    expect(juntarFavorita(muitas, 'novo')).toHaveLength(MAX_FAVORITAS);
    expect(moverFavorita(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moverFavorita(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });
});

describe('Lista: gestos e notificações', () => {
  it('deslizar: direita atalhos, esquerda tirar, vertical nada', () => {
    expect(gestoLinha(120, 4, 412)).toBe('atalhos');
    expect(gestoLinha(-120, 4, 412)).toBe('tirar');
    expect(gestoLinha(40, 2, 412)).toBeNull();
    expect(gestoLinha(120, 90, 412)).toBeNull();
  });
  it('resumo por app: contagem e a mais recente, sem contínuas nem música', () => {
    const r = resumoNotificacoes([
      { package: 'p.chat', title: 'Ana', text: 'Olá', time: 1 },
      { package: 'p.chat', title: 'Rui', text: 'Até já', time: 5 },
      { package: 'p.musica', title: 'A tocar', media: true },
      { package: 'p.vpn', title: 'Ligada', ongoing: true },
    ]);
    expect(r['p.chat']).toEqual({ n: 2, texto: 'Rui: Até já' });
    expect(r['p.musica']).toBeUndefined();
    expect(r['p.vpn']).toBeUndefined();
    expect(resumoNotificacoes(null)).toEqual({});
  });
  it('pacote de uma chave da lista', () => {
    expect(pacoteDe('a:com.whatsapp:com.whatsapp.Main')).toBe('com.whatsapp');
    expect(pacoteDe('m:notes')).toBeNull();
  });
});

describe('Galeria: grupos', () => {
  it('cada disposição tem grupo e cada grupo tem pelo menos uma disposição', () => {
    for (const l of LAYOUTS) expect(GRUPOS.some((g) => g.id === GRUPO_DA_DISPOSICAO[l.id])).toBe(true);
    for (const g of GRUPOS) expect(LAYOUTS.some((l) => GRUPO_DA_DISPOSICAO[l.id] === g.id)).toBe(true);
  });
  it('predefinições agrupadas pela ordem dos grupos, sem perder nenhuma', () => {
    const grupos = presetsPorGrupo();
    expect(grupos.map((g) => g.grupo.id)).toEqual(GRUPOS.map((g) => g.id).filter((id) => PRESETS.some((p) => grupoDe(p) === id)));
    expect(grupos.flatMap((g) => g.presets).length).toBe(PRESETS.length);
    expect(grupoDe(PRESETS.find((p) => p.id === 'lista')!)).toBe('lista');
  });
});

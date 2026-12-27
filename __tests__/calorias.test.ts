/// <reference types="jest" />
import { FOODS, FOOD_BY_ID, recipe } from '@nothing/app-saude/calorias/foods';
import {
  FOOD_SCHEMA, clampReference, confidenceLabel, dayKeyOf, dayTotals, fmtG, fmtKcal, frequentFoods, groupByDay, itemFromFood, itemFromOff,
  itemsFromDetected, keyOf, lastDays, levenshtein, matchFood, mealKindAt, mealTotals, missingValues, nameScore, normalize, parseGrams,
  parseOffProduct, parseOffSearch, parseVisionOutput, referenceFraction, roundNutrients, scale, searchFoods, singular, sumNutrients,
  validBarcode, validateMeal, offProductUrl, offSearchUrl, OFF_AGENT, type Meal, type MealItem,
} from '@nothing/app-saude/calorias/logic';

const D = 86400000;
const base = new Date(2026, 11, 27, 13, 0, 0).getTime();

describe('tabela de alimentos', () => {
  test('ids únicos e valores plausíveis', () => {
    const ids = new Set(FOODS.map((f) => f.id));
    expect(ids.size).toBe(FOODS.length);
    for (const f of FOODS) {
      const p = f.per100;
      expect(p.kcal).toBeGreaterThanOrEqual(0);
      expect(p.kcal).toBeLessThanOrEqual(900);
      expect(p.protein + p.carbs + p.fat).toBeLessThanOrEqual(101);
      expect(f.portion).toBeGreaterThan(0);
      expect(f.source.length).toBeGreaterThan(5);
      // Energia coerente com os macronutrientes (factores de Atwater 4, 4, 9, com margem para fibra e arredondamentos).
      const atwater = p.protein * 4 + p.carbs * 4 + p.fat * 9;
      if (p.kcal > 30) expect(Math.abs(atwater - p.kcal) / p.kcal).toBeLessThan(0.2);
    }
  });

  test('inclui os pratos do dia a dia de Angola e Portugal', () => {
    for (const id of ['funge-bombo', 'funge-milho', 'muamba', 'calulu', 'mufete', 'kizaca', 'feijao-palma', 'arroz', 'batata', 'batata-doce', 'mandioca', 'banana-pao', 'frango-grelhado', 'peixe-grelhado', 'carne-vaca', 'ovo-cozido', 'pao', 'salada', 'banana', 'sopa']) {
      expect(FOOD_BY_ID[id]).toBeDefined();
    }
  });

  test('pratos calculados por receita estão marcados como estimativa', () => {
    for (const id of ['funge-bombo', 'muamba', 'calulu', 'mufete', 'kizaca', 'feijao-palma']) expect(FOOD_BY_ID[id].estimated).toBe(true);
    expect(FOOD_BY_ID.arroz.estimated).toBeFalsy();
  });

  test('valores USDA de referência', () => {
    expect(FOOD_BY_ID.arroz.per100).toEqual({ kcal: 130, protein: 2.69, carbs: 28.17, fat: 0.28, fibre: 0.4 });
    expect(FOOD_BY_ID['frango-grelhado'].per100.kcal).toBe(165);
    expect(FOOD_BY_ID['ovo-cozido'].per100.kcal).toBe(155);
  });

  test('receita: média pesada pelos gramas', () => {
    const a = { kcal: 100, protein: 10, carbs: 0, fat: 0, fibre: 0 };
    const w = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
    expect(recipe([[a, 50], [w, 50]])).toEqual({ kcal: 50, protein: 5, carbs: 0, fat: 0, fibre: 0 });
    expect(recipe([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 });
  });

  test('funge e feijão de óleo de palma em valores razoáveis', () => {
    expect(FOOD_BY_ID['funge-bombo'].per100.kcal).toBeGreaterThan(90);
    expect(FOOD_BY_ID['funge-bombo'].per100.kcal).toBeLessThan(150);
    expect(FOOD_BY_ID['funge-milho'].per100.kcal).toBeGreaterThan(90);
    expect(FOOD_BY_ID['funge-milho'].per100.kcal).toBeLessThan(140);
    // O óleo de palma acrescenta gordura ao feijão simples.
    expect(FOOD_BY_ID['feijao-palma'].per100.fat).toBeGreaterThan(FOOD_BY_ID.feijao.per100.fat + 4);
  });
});

describe('nomes', () => {
  test('normaliza acentos, maiúsculas e pontuação', () => {
    expect(normalize('  Feijão-de-Óleo, PALMA! ')).toBe('feijao de oleo palma');
    expect(normalize('Maçã')).toBe('maca');
  });
  test('singular português', () => {
    expect(singular('feijoes')).toBe('feijao');
    expect(singular('paes')).toBe('pao');
    expect(singular('batatas')).toBe('batata');
    expect(singular('legumes')).toBe('legume');
    expect(singular('arroz')).toBe('arroz');
    expect(singular('ovos')).toBe('ovo');
    expect(singular('oes')).toBe('oes');
  });
  test('palavras vazias saem da chave', () => {
    expect(keyOf('Arroz com frango')).toBe('arroz frango');
    expect(keyOf('Batatas fritas')).toBe('batata frita');
  });
  test('distância de edição', () => {
    expect(levenshtein('funje', 'funge')).toBe(1);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('igual', 'igual')).toBe(0);
  });
  test('pontuação de semelhança', () => {
    expect(nameScore('Arroz', 'arroz')).toBe(1);
    expect(nameScore('arroz branco cozido com molho', 'arroz branco')).toBeGreaterThan(0.75);
    expect(nameScore('galinha', 'galinha grelhada')).toBeGreaterThan(0.6);
    expect(nameScore('pizza', 'arroz')).toBe(0);
  });
});

describe('correspondência com a tabela', () => {
  const id = (s: string) => matchFood(s)?.food.id;
  test('nomes exactos, acentos e plurais', () => {
    expect(id('Funge de bombó')).toBe('funge-bombo');
    expect(id('feijão de óleo de palma')).toBe('feijao-palma');
    expect(id('Batatas fritas')).toBe('batata-frita');
    expect(id('ovos cozidos')).toBe('ovo-cozido');
    expect(id('Bananas')).toBe('banana');
  });
  test('sinónimos e nomes em inglês do modelo', () => {
    expect(id('rice')).toBe('arroz');
    expect(id('White rice')).toBe('arroz');
    expect(id('french fries')).toBe('batata-frita');
    expect(id('grilled chicken')).toBe('frango-grelhado');
    expect(id('fried plantain')).toBe('banana-pao-frita');
    expect(id('cacusso')).toBe('peixe-grelhado');
    expect(id('moamba')).toBe('muamba');
    expect(id('cassava leaves')).toBe('kizaca');
  });
  test('erros de escrita', () => {
    expect(id('funje')).toBe('funge-bombo');
    expect(id('muanba de galinha')).toBe('muamba');
  });
  test('o nome mais específico ganha', () => {
    expect(id('arroz branco cozido')).toBe('arroz');
    expect(id('funge de milho')).toBe('funge-milho');
    expect(id('batata doce')).toBe('batata-doce');
    expect(id('banana-pão')).toBe('banana-pao');
  });
  test('sem correspondência', () => {
    expect(matchFood('pizza de pepperoni')).toBeNull();
    expect(matchFood('')).toBeNull();
    expect(matchFood('   ')).toBeNull();
  });
  test('pesquisa enquanto se escreve', () => {
    expect(searchFoods('arr').map((f) => f.id)).toContain('arroz');
    expect(searchFoods('fun').map((f) => f.id).slice(0, 2).sort()).toEqual(['funge-bombo', 'funge-milho']);
    expect(searchFoods('')).toEqual([]);
    expect(searchFoods('xyzxyz')).toEqual([]);
    expect(searchFoods('ba', FOODS, 3)).toHaveLength(3);
  });
});

describe('contas', () => {
  const arroz = FOOD_BY_ID.arroz;
  test('porção a partir dos valores por 100 g', () => {
    const r = scale(arroz.per100, 150);
    expect(r.kcal).toBeCloseTo(195);
    expect(r.carbs).toBeCloseTo(42.255);
    expect(scale(arroz.per100, -5).kcal).toBe(0);
    expect(scale(arroz.per100, NaN).kcal).toBe(0);
  });
  test('somas e arredondamentos', () => {
    const s = sumNutrients([scale(arroz.per100, 100), scale(FOOD_BY_ID['frango-grelhado'].per100, 100)]);
    expect(s.kcal).toBeCloseTo(295);
    expect(roundNutrients({ kcal: 294.6, protein: 33.712, carbs: 28.17, fat: 3.85, fibre: 0.44 })).toEqual({ kcal: 295, protein: 33.7, carbs: 28.2, fat: 3.9, fibre: 0.4 });
  });
  test('totais de uma refeição ignoram itens sem valores', () => {
    const items: MealItem[] = [itemFromFood(arroz, 200), { id: 'x', name: 'Desconhecido', grams: 100, foodId: null, per100: null, confidence: 0.3, origin: 'modelo' }];
    expect(mealTotals(items).kcal).toBeCloseTo(260);
    expect(missingValues(items)).toHaveLength(1);
    expect(validateMeal(items)).toMatch(/sem valores/);
    expect(validateMeal([itemFromFood(arroz, 200)])).toBeNull();
    expect(validateMeal([])).toMatch(/pelo menos/);
    expect(validateMeal([{ ...itemFromFood(arroz), grams: 0 }])).toMatch(/gramas/);
  });
  test('formatos', () => {
    expect(fmtKcal(1240.4)).toBe('1240 kcal');
    expect(fmtKcal(12500)).toBe('12 500 kcal');
    expect(fmtKcal(NaN)).toBe('0 kcal');
    expect(fmtG(4.54)).toBe('4,5 g');
    expect(fmtG(23.4)).toBe('23 g');
    expect(fmtG(0)).toBe('0 g');
  });
  test('gramas escritos pela pessoa', () => {
    expect(parseGrams('150')).toBe(150);
    expect(parseGrams('150 g')).toBe(150);
    expect(parseGrams('1,5')).toBe(1.5);
    expect(parseGrams('')).toBeNull();
    expect(parseGrams('abc')).toBeNull();
    expect(parseGrams('0')).toBeNull();
    expect(parseGrams('99999')).toBe(5000);
  });
  test('confiança em palavras', () => {
    expect(confidenceLabel(0.9)).toBe('confiança alta, 90%');
    expect(confidenceLabel(0.5)).toBe('confiança média, 50%');
    expect(confidenceLabel(0.2)).toBe('confiança baixa, 20%');
    expect(confidenceLabel(null)).toBeNull();
  });
});

describe('resposta do modelo de visão', () => {
  test('o esquema pede nome, gramas e confiança', () => {
    expect(FOOD_SCHEMA.properties.alimentos.items.required).toEqual(['nome', 'gramas', 'confianca']);
  });
  test('objecto em português', () => {
    const r = parseVisionOutput({ alimentos: [{ nome: 'funge', gramas: 250, confianca: 80 }, { nome: 'muamba de galinha', gramas: 300, confianca: 65 }] });
    expect(r).toEqual([{ name: 'Funge', grams: 250, confidence: 0.8 }, { name: 'Muamba de galinha', grams: 300, confidence: 0.65 }]);
  });
  test('texto com JSON no meio, em inglês e com confiança de 0 a 1', () => {
    const r = parseVisionOutput('Here you go: {"foods":[{"name":"rice","grams":"150 g","confidence":0.7}]} done');
    expect(r).toEqual([{ name: 'Rice', grams: 150, confidence: 0.7 }]);
  });
  test('lista simples e valores em falta', () => {
    expect(parseVisionOutput([{ nome: 'pão' }])).toEqual([{ name: 'Pão', grams: null, confidence: null }]);
    expect(parseVisionOutput(['salada'])).toEqual([{ name: 'Salada', grams: null, confidence: null }]);
  });
  test('limites, repetidos e lixo', () => {
    const r = parseVisionOutput({ alimentos: [{ nome: 'arroz', gramas: 9000, confianca: 300 }, { nome: 'Arroz', gramas: 100, confianca: 20 }, { nome: '', gramas: 10 }, { nome: 'de', gramas: 10 }, null] });
    expect(r).toEqual([{ name: 'Arroz', grams: 2000, confidence: 1 }]);
    expect(parseVisionOutput('sem json')).toEqual([]);
    expect(parseVisionOutput(null)).toEqual([]);
    expect(parseVisionOutput({ alimentos: 'x' })).toEqual([]);
    expect(parseVisionOutput({ alimentos: [] })).toEqual([]);
  });
  test('no máximo 10 alimentos', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ nome: `alimento numero ${String.fromCharCode(97 + i)}`, gramas: 10, confianca: 50 }));
    expect(parseVisionOutput({ alimentos: many })).toHaveLength(10);
  });
  test('itens propostos: nome da tabela, gramas do modelo ou porção típica', () => {
    const items = itemsFromDetected([{ name: 'White rice', grams: 180, confidence: 0.8 }, { name: 'Funge', grams: null, confidence: 0.6 }, { name: 'pizza', grams: 120, confidence: 0.3 }]);
    expect(items[0]).toMatchObject({ name: 'Arroz branco cozido', grams: 180, foodId: 'arroz', confidence: 0.8, origin: 'modelo', detectedAs: 'White rice' });
    expect(items[1]).toMatchObject({ name: 'Funge de bombó', grams: 250, foodId: 'funge-bombo' });
    expect(items[2]).toMatchObject({ name: 'pizza', foodId: null, per100: null, grams: 120 });
    expect(new Set(items.map((i) => i.id)).size).toBe(3);
  });
});

describe('Open Food Facts', () => {
  test('endereços e User-Agent genérico', () => {
    expect(offProductUrl('5601234567890')).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/5601234567890\.json/);
    expect(offSearchUrl(' leite meio gordo ')).toContain('search_terms=leite%20meio%20gordo');
    expect(OFF_AGENT).toBe('NOTHING-launcher/1.0');
  });
  test('código de barras com dígito de controlo', () => {
    expect(validBarcode('4006381333931')).toBe(true); // EAN-13
    expect(validBarcode('4006381333932')).toBe(false);
    expect(validBarcode('73513537')).toBe(true); // EAN-8
    expect(validBarcode('036000291452')).toBe(true); // UPC-A
    expect(validBarcode('12345')).toBe(false);
    expect(validBarcode('abc')).toBe(false);
  });
  test('produto por código', () => {
    const p = parseOffProduct({ status: 1, code: '123', product: { product_name: 'Bolacha Maria', brands: 'Marca A, Marca B', serving_quantity: '25', nutriments: { 'energy-kcal_100g': 440, proteins_100g: 7, carbohydrates_100g: '75,5', fat_100g: 12, fiber_100g: 2.5 } } });
    expect(p).toEqual({ barcode: '123', name: 'Bolacha Maria', brand: 'Marca A', per100: { kcal: 440, protein: 7, carbs: 75.5, fat: 12, fibre: 2.5 }, servingG: 25, incomplete: false });
  });
  test('energia só em kJ e valores incompletos', () => {
    const p = parseOffProduct({ status: 1, product: { product_name_pt: 'Sumo', nutriments: { energy_100g: 184 } } }, '999');
    expect(p?.per100.kcal).toBe(44);
    expect(p?.incomplete).toBe(true);
    expect(p?.barcode).toBe('999');
  });
  test('produto inexistente ou sem energia', () => {
    expect(parseOffProduct({ status: 0 })).toBeNull();
    expect(parseOffProduct(null)).toBeNull();
    expect(parseOffProduct({ status: 1, product: { product_name: 'X', nutriments: {} } })).toBeNull();
    expect(parseOffProduct({ status: 1, product: { nutriments: { 'energy-kcal_100g': 100 } } })).toBeNull();
    expect(parseOffProduct({ status: 1, product: { product_name: 'X', nutriments: { 'energy-kcal_100g': 5000 } } })).toBeNull();
  });
  test('pesquisa: só produtos com energia, sem repetidos', () => {
    const r = parseOffSearch({ products: [
      { code: '1', product_name: 'A', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 1, carbohydrates_100g: 20, fat_100g: 1 } },
      { code: '1', product_name: 'A', nutriments: { 'energy-kcal_100g': 100 } },
      { code: '2', product_name: 'B', nutriments: {} },
    ] });
    expect(r.map((p) => p.barcode)).toEqual(['1']);
    expect(parseOffSearch({})).toEqual([]);
  });
  test('item a partir de um produto', () => {
    const it = itemFromOff({ barcode: '1', name: 'Iogurte', brand: 'Marca', per100: { kcal: 80, protein: 4, carbs: 10, fat: 2, fibre: 0 }, servingG: 125, incomplete: false });
    expect(it).toMatchObject({ name: 'Iogurte (Marca)', grams: 125, origin: 'off', barcode: '1' });
  });
});

describe('diário', () => {
  const meal = (daysAgo: number, items: MealItem[], hour = 13): Meal => {
    const d = new Date(base - daysAgo * D); d.setHours(hour, 0, 0, 0);
    return { id: `m${daysAgo}${hour}`, at: d.getTime(), day: dayKeyOf(d.getTime()), kind: 'almoco', items, photo: null, byModel: false };
  };
  const arroz = (g = 150) => itemFromFood(FOOD_BY_ID.arroz, g);
  const funge = (g = 250) => itemFromFood(FOOD_BY_ID['funge-bombo'], g);

  test('tipo de refeição pela hora', () => {
    expect(mealKindAt(8)).toBe('pequeno-almoco');
    expect(mealKindAt(13)).toBe('almoco');
    expect(mealKindAt(16)).toBe('lanche');
    expect(mealKindAt(20)).toBe('jantar');
    expect(mealKindAt(2)).toBe('outro');
  });

  test('totais por dia e últimos 7 dias', () => {
    const meals = [meal(0, [arroz(100)]), meal(0, [arroz(100)], 20), meal(2, [arroz(200)]), meal(9, [arroz(100)])];
    expect(dayTotals(meals, dayKeyOf(base)).kcal).toBeCloseTo(260);
    const w = lastDays(meals, base, 7);
    expect(w).toHaveLength(7);
    expect(w[6]).toMatchObject({ day: dayKeyOf(base), today: true });
    expect(w[6].kcal).toBeCloseTo(260);
    expect(w[4].kcal).toBeCloseTo(260);
    expect(w[0].kcal).toBe(0);
  });

  test('agrupado por dia, mais recente primeiro', () => {
    const g = groupByDay([meal(2, [arroz()]), meal(0, [arroz()], 20), meal(0, [arroz()], 8)]);
    expect(g.map((x) => x.day)).toEqual([dayKeyOf(base), dayKeyOf(base - 2 * D)]);
    expect(g[0].meals.map((m) => new Date(m.at).getHours())).toEqual([8, 20]);
  });

  test('alimentos frequentes: pelo menos duas vezes, gramas pela mediana', () => {
    const meals = [meal(1, [funge(200), arroz()]), meal(2, [funge(300)]), meal(3, [funge(250)]), meal(70, [arroz(), arroz()])];
    const f = frequentFoods(meals, base);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ foodId: 'funge-bombo', grams: 250, count: 3 });
    expect(frequentFoods([], base)).toEqual([]);
  });
});

describe('valor de referência', () => {
  test('só existe se a pessoa o definir', () => {
    expect(referenceFraction(1500, null)).toBeNull();
    expect(referenceFraction(1500, 0)).toBeNull();
    expect(referenceFraction(1000, 2000)).toBe(0.5);
    expect(referenceFraction(3000, 2000)).toBe(1);
  });
  test('limites e arredondamento a 50 kcal', () => {
    expect(clampReference(200)).toBe(1000);
    expect(clampReference(9000)).toBe(5000);
    expect(clampReference(2024)).toBe(2000);
    expect(clampReference(NaN)).toBe(2000);
  });
});

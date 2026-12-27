/*
 * Tabela de alimentos da app Calorias: valores por 100 g de parte comestível, já cozinhada quando o nome o diz.
 *
 * Fonte principal: USDA FoodData Central, SR Legacy (Departamento de Agricultura dos EUA, domínio público).
 * O número entre parênteses em cada entrada é o código NDB do SR Legacy.
 *
 * Pratos angolanos e portugueses sem valores publicados nessa base: calculados a partir dos ingredientes
 * de uma receita típica (função recipe), com os ingredientes da própria tabela. A água de cozedura conta
 * como peso sem energia; não se desconta a evaporação. São aproximações e a interface di-lo.
 *
 * Preferimos poucas entradas fiáveis a muitas adivinhadas. Produtos embalados: Open Food Facts.
 */

export type Nutrients = { kcal: number; protein: number; carbs: number; fat: number; fibre: number };

export type Food = {
  id: string;
  /** Nome mostrado. */
  name: string;
  /** Outros nomes (português de Angola e de Portugal, inglês) para reconhecer o que o modelo devolve. */
  synonyms: string[];
  per100: Nutrients;
  /** Porção típica, em gramas, para a adição rápida. */
  portion: number;
  /** Peso de uma unidade, quando o alimento se conta às unidades. */
  unitG?: number;
  /** Origem dos valores. */
  source: string;
  /** Calculado a partir de uma receita típica. */
  estimated?: boolean;
};

const n = (kcal: number, protein: number, carbs: number, fat: number, fibre: number): Nutrients => ({ kcal, protein, carbs, fat, fibre });
const USDA = (code: string) => `USDA SR Legacy ${code}`;

/* ---------- ingredientes de base (USDA SR Legacy) ---------- */

const B = {
  cassavaRaw: n(160, 1.36, 38.06, 0.28, 1.8), // 11134 mandioca crua
  cornmealDegermed: n(370, 7.11, 79.45, 1.75, 3.9), // 20322 fuba de milho
  palmOil: n(884, 0, 0, 100, 0), // 04055
  oliveOil: n(884, 0, 0, 100, 0), // 04053
  onion: n(40, 1.1, 9.34, 0.1, 1.7), // 11282
  tomato: n(18, 0.88, 3.89, 0.2, 1.2), // 11529
  garlic: n(149, 6.36, 33.06, 0.5, 2.1), // 11215
  okraCooked: n(22, 1.87, 4.51, 0.21, 2.5), // 11279
  pumpkinCooked: n(20, 0.72, 4.9, 0.07, 1.1), // 11423
  spinachCooked: n(23, 2.97, 3.75, 0.26, 2.4), // 11458
  peanutsRaw: n(567, 25.8, 16.13, 49.24, 8.5), // 16087
  kidneyBeansCooked: n(127, 8.67, 22.8, 0.5, 6.4), // 16033
  chickenLegRoasted: n(232, 25.96, 0, 13.46, 0), // perna de frango com pele, assada
  tilapiaCooked: n(128, 26.15, 0, 2.65, 0), // 15262
  plantainCooked: n(116, 0.79, 31.15, 0.18, 2.3), // 09278
  sweetPotatoBoiled: n(76, 1.37, 17.72, 0.14, 2.5), // 11508
  potatoBoiled: n(86, 1.71, 20.01, 0.1, 1.8), // 11367
  carrot: n(41, 0.93, 9.58, 0.24, 2.8), // 11124
  cabbage: n(25, 1.28, 5.8, 0.1, 2.5), // 11109
  lettuce: n(15, 1.36, 2.87, 0.15, 1.3), // 11253
  water: n(0, 0, 0, 0, 0),
};

/**
 * Farinha de mandioca (bombó): a USDA não a tem. Calculada a partir da mandioca crua (11134, 59,7% de água)
 * levada a 12% de humidade, o valor habitual de uma farinha seca.
 */
const DRY_FACTOR = 0.88 / (1 - 0.597);
const cassavaFlour: Nutrients = (Object.fromEntries(Object.entries(B.cassavaRaw).map(([k, v]) => [k, v * DRY_FACTOR])) as Nutrients);

/** Valores por 100 g de uma receita: lista de [nutrientes por 100 g, gramas usados]. */
export function recipe(parts: [Nutrients, number][]): Nutrients {
  const total = parts.reduce((a, [, g]) => a + g, 0) || 1;
  const sum = (k: keyof Nutrients) => parts.reduce((a, [v, g]) => a + (v[k] * g) / 100, 0);
  const r = (x: number, d = 1) => Math.round((x / total) * 100 * 10 ** d) / 10 ** d;
  return { kcal: r(sum('kcal'), 0), protein: r(sum('protein')), carbs: r(sum('carbs')), fat: r(sum('fat')), fibre: r(sum('fibre')) };
}

/* ---------- pratos calculados por receita ---------- */

// Funge de bombó: 1 parte de farinha de mandioca para 2 de água (a consistência varia de casa para casa).
const fungeBombo = recipe([[cassavaFlour, 100], [B.water, 200]]);
// Funge de milho (pirão): 3 partes de fuba para 7 de água.
const fungeMilho = recipe([[B.cornmealDegermed, 30], [B.water, 70]]);
// Feijão de óleo de palma: 1 kg de feijão cozido, 90 g de óleo de palma, 100 g de cebola, 100 g de tomate.
const feijaoPalma = recipe([[B.kidneyBeansCooked, 1000], [B.palmOil, 90], [B.onion, 100], [B.tomato, 100]]);
// Muamba de galinha: 500 g de frango cozinhado, 60 g de óleo de palma, quiabo, abóbora, cebola, tomate, alho e molho.
const muamba = recipe([[B.chickenLegRoasted, 500], [B.palmOil, 60], [B.okraCooked, 150], [B.pumpkinCooked, 200], [B.onion, 80], [B.tomato, 80], [B.garlic, 10], [B.water, 150]]);
// Calulu de peixe: peixe cozinhado, quiabo, folhas (gimboa; espinafre como aproximação), tomate, cebola, óleo de palma e caldo.
const calulu = recipe([[B.tilapiaCooked, 400], [B.okraCooked, 150], [B.spinachCooked, 150], [B.tomato, 120], [B.onion, 80], [B.palmOil, 50], [B.water, 150]]);
// Kizaca: folhas de mandioca pisadas (a USDA não as tem; espinafre cozido como aproximação), ginguba e óleo de palma.
const kizaca = recipe([[B.spinachCooked, 500], [B.peanutsRaw, 60], [B.palmOil, 30], [B.onion, 60]]);
// Mufete: prato composto. Proporção típica: peixe grelhado, feijão de óleo de palma, banana-pão, batata-doce e mandioca.
// Quando possível, é melhor registar cada parte em separado.
const mufete = recipe([[B.tilapiaCooked, 35], [feijaoPalma, 25], [B.plantainCooked, 15], [B.sweetPotatoBoiled, 15], [B.cassavaRaw, 10]]);
// Banana-pão frita: banana-pão cozinhada com cerca de 8% de óleo absorvido.
const bananaFrita = recipe([[B.plantainCooked, 92], [B.palmOil, 8]]);
// Salada simples, sem tempero: alface, tomate e cebola.
const salada = recipe([[B.lettuce, 50], [B.tomato, 35], [B.onion, 15]]);
// Sopa de legumes: batata, cenoura, cebola, couve, azeite e água.
const sopa = recipe([[B.potatoBoiled, 30], [B.carrot, 15], [B.onion, 10], [B.cabbage, 15], [B.oliveOil, 2], [B.water, 28]]);

const R = 'Calculado a partir de uma receita típica com ingredientes USDA SR Legacy';

/* ---------- tabela ---------- */

export const FOODS: Food[] = [
  // Bases e acompanhamentos
  { id: 'funge-bombo', name: 'Funge de bombó', synonyms: ['funge', 'funje', 'funge de mandioca', 'fufu', 'pirao de mandioca', 'cassava porridge', 'cassava fufu'], per100: fungeBombo, portion: 250, source: R, estimated: true },
  { id: 'funge-milho', name: 'Funge de milho', synonyms: ['funje de milho', 'pirao', 'pirao de milho', 'ugali', 'nshima', 'xima', 'maize porridge', 'polenta'], per100: fungeMilho, portion: 250, source: R, estimated: true },
  { id: 'arroz', name: 'Arroz branco cozido', synonyms: ['arroz', 'arroz branco', 'arroz cozido', 'rice', 'white rice', 'cooked rice', 'steamed rice'], per100: n(130, 2.69, 28.17, 0.28, 0.4), portion: 150, source: USDA('20045') },
  { id: 'massa', name: 'Massa cozida', synonyms: ['massa', 'esparguete', 'macarrao', 'pasta', 'spaghetti', 'noodles'], per100: n(158, 5.8, 30.86, 0.93, 1.8), portion: 180, source: USDA('20121') },
  { id: 'batata', name: 'Batata cozida', synonyms: ['batata', 'batatas', 'batata cozida', 'pure', 'potato', 'boiled potato', 'mashed potato'], per100: B.potatoBoiled, portion: 150, source: USDA('11367') },
  { id: 'batata-frita', name: 'Batata frita', synonyms: ['batatas fritas', 'batata palha', 'fries', 'french fries', 'chips'], per100: n(312, 3.43, 41.44, 14.73, 3.8), portion: 120, source: USDA('21138') },
  { id: 'batata-doce', name: 'Batata-doce cozida', synonyms: ['batata doce', 'sweet potato'], per100: B.sweetPotatoBoiled, portion: 150, source: USDA('11508') },
  { id: 'mandioca', name: 'Mandioca cozida', synonyms: ['mandioca', 'aipim', 'macaxeira', 'cassava', 'yuca', 'manioc'], per100: B.cassavaRaw, portion: 150, source: `${USDA('11134')} (valores da mandioca crua; a cozedura quase não muda o peso)` },
  { id: 'banana-pao', name: 'Banana-pão cozida', synonyms: ['banana pao', 'banana da terra', 'platano', 'plantain', 'cooked plantain'], per100: B.plantainCooked, portion: 150, source: USDA('09278') },
  { id: 'banana-pao-frita', name: 'Banana-pão frita', synonyms: ['banana frita', 'banana pao frita', 'fried plantain', 'dodo', 'tostones'], per100: bananaFrita, portion: 120, source: R, estimated: true },
  { id: 'milho', name: 'Milho cozido', synonyms: ['maçaroca', 'macaroca', 'milho assado', 'corn', 'sweet corn', 'corn on the cob'], per100: n(96, 3.41, 20.98, 1.5, 2.4), portion: 150, unitG: 150, source: USDA('11168') },
  { id: 'pao', name: 'Pão branco', synonyms: ['pao', 'papo-seco', 'papo seco', 'carcaça', 'carcaca', 'bread', 'white bread', 'toast', 'baguete'], per100: n(266, 7.64, 50.61, 3.29, 2.4), portion: 50, unitG: 50, source: USDA('18069') },
  { id: 'pao-integral', name: 'Pão integral', synonyms: ['pao de trigo integral', 'whole wheat bread', 'brown bread'], per100: n(252, 12.45, 42.71, 3.5, 6), portion: 50, unitG: 50, source: USDA('18075') },
  { id: 'aveia', name: 'Aveia (em seco)', synonyms: ['flocos de aveia', 'papas de aveia', 'oats', 'oatmeal', 'porridge'], per100: n(379, 13.15, 67.7, 6.52, 10.1), portion: 40, source: USDA('08120') },

  // Leguminosas
  { id: 'feijao', name: 'Feijão cozido', synonyms: ['feijao', 'feijoes', 'beans', 'kidney beans', 'cooked beans'], per100: B.kidneyBeansCooked, portion: 150, source: USDA('16033') },
  { id: 'feijao-palma', name: 'Feijão de óleo de palma', synonyms: ['feijao de oleo de palma', 'feijao com oleo de palma', 'feijao de dendem', 'feijao de oleo', 'palm oil beans', 'beans in palm oil'], per100: feijaoPalma, portion: 180, source: R, estimated: true },
  { id: 'lentilhas', name: 'Lentilhas cozidas', synonyms: ['lentilha', 'lentils'], per100: n(116, 9.02, 20.13, 0.38, 7.9), portion: 150, source: USDA('16070') },
  { id: 'grao', name: 'Grão-de-bico cozido', synonyms: ['grao de bico', 'grao', 'chickpeas', 'garbanzo', 'hummus'], per100: n(164, 8.86, 27.42, 2.59, 7.6), portion: 150, source: USDA('16057') },

  // Pratos angolanos
  { id: 'muamba', name: 'Muamba de galinha', synonyms: ['muamba', 'moamba', 'moamba de galinha', 'galinha de muamba', 'chicken moamba', 'palm oil chicken stew', 'chicken stew'], per100: muamba, portion: 300, source: R, estimated: true },
  { id: 'calulu', name: 'Calulu de peixe', synonyms: ['calulu', 'kalulu', 'fish stew', 'calulu de peixe seco'], per100: calulu, portion: 300, source: R, estimated: true },
  { id: 'mufete', name: 'Mufete', synonyms: ['mufete de peixe', 'mufete de cacusso'], per100: mufete, portion: 450, source: R, estimated: true },
  { id: 'kizaca', name: 'Kizaca', synonyms: ['quizaca', 'kisaca', 'folhas de mandioca', 'saca folha', 'cassava leaves', 'pondu', 'greens', 'leafy greens'], per100: kizaca, portion: 200, source: `${R} (espinafre como aproximação das folhas de mandioca)`, estimated: true },

  // Carne, peixe e ovos
  { id: 'frango-grelhado', name: 'Frango grelhado (peito)', synonyms: ['frango', 'frango grelhado', 'peito de frango', 'galinha grelhada', 'chicken', 'grilled chicken', 'chicken breast'], per100: n(165, 31.02, 0, 3.57, 0), portion: 150, source: USDA('05064') },
  { id: 'frango-assado', name: 'Frango assado com pele', synonyms: ['frango assado', 'coxa de frango', 'perna de frango', 'galinha assada', 'frango de churrasco', 'roast chicken', 'chicken leg', 'chicken thigh', 'drumstick'], per100: B.chickenLegRoasted, portion: 150, source: 'USDA SR Legacy (perna de frango com pele, assada)' },
  { id: 'peixe-grelhado', name: 'Peixe grelhado', synonyms: ['peixe', 'cacusso', 'tilapia', 'peixe assado', 'peixe frito', 'fish', 'grilled fish'], per100: B.tilapiaCooked, portion: 150, source: `${USDA('15262')} (tilápia, o cacusso)` },
  { id: 'sardinha', name: 'Sardinha', synonyms: ['sardinhas', 'sardinha assada', 'sardinhas em lata', 'sardine', 'sardines'], per100: n(208, 24.62, 0, 11.45, 0), portion: 100, source: `${USDA('15088')} (em lata, escorrida)` },
  { id: 'salmao', name: 'Salmão grelhado', synonyms: ['salmao', 'salmon'], per100: n(206, 22.1, 0, 12.35, 0), portion: 150, source: USDA('15237') },
  { id: 'atum', name: 'Atum em lata (em água)', synonyms: ['atum', 'tuna'], per100: n(116, 25.51, 0, 0.82, 0), portion: 80, source: USDA('15121') },
  { id: 'carne-vaca', name: 'Carne de vaca cozinhada', synonyms: ['carne', 'carne de vaca', 'bife', 'carne picada', 'hamburguer', 'beef', 'steak', 'ground beef', 'burger patty'], per100: n(250, 25.93, 0, 15.41, 0), portion: 150, source: 'USDA SR Legacy (carne de vaca picada 85% magra, grelhada)' },
  { id: 'porco', name: 'Carne de porco assada', synonyms: ['porco', 'lombo de porco', 'febras', 'pork', 'pork loin'], per100: n(242, 27.32, 0, 13.92, 0), portion: 150, source: 'USDA SR Legacy (lombo de porco com gordura, assado)' },
  { id: 'cabrito', name: 'Cabrito assado', synonyms: ['cabra', 'carne de cabra', 'goat', 'goat meat'], per100: n(143, 27.1, 0, 3.03, 0), portion: 150, source: USDA('17169') },
  { id: 'ovo-cozido', name: 'Ovo cozido', synonyms: ['ovo', 'ovos', 'ovo cozido', 'egg', 'boiled egg', 'eggs'], per100: n(155, 12.58, 1.12, 10.61, 0), portion: 50, unitG: 50, source: USDA('01129') },
  { id: 'ovo-estrelado', name: 'Ovo estrelado', synonyms: ['ovo frito', 'ovo estrelado', 'fried egg'], per100: n(196, 13.61, 0.83, 14.84, 0), portion: 46, unitG: 46, source: USDA('01128') },

  // Legumes e salada
  { id: 'salada', name: 'Salada simples (sem tempero)', synonyms: ['salada', 'salada mista', 'alface e tomate', 'salad', 'green salad', 'mixed salad'], per100: salada, portion: 100, source: R, estimated: true },
  { id: 'alface', name: 'Alface', synonyms: ['lettuce'], per100: B.lettuce, portion: 50, source: USDA('11253') },
  { id: 'tomate', name: 'Tomate', synonyms: ['tomates', 'tomato'], per100: B.tomato, portion: 100, unitG: 120, source: USDA('11529') },
  { id: 'cebola', name: 'Cebola', synonyms: ['onion'], per100: B.onion, portion: 50, source: USDA('11282') },
  { id: 'cenoura', name: 'Cenoura', synonyms: ['cenouras', 'carrot', 'carrots'], per100: B.carrot, portion: 80, source: USDA('11124') },
  { id: 'couve', name: 'Couve', synonyms: ['repolho', 'couve lombarda', 'cabbage'], per100: B.cabbage, portion: 80, source: USDA('11109') },
  { id: 'pepino', name: 'Pepino', synonyms: ['cucumber'], per100: n(15, 0.65, 3.63, 0.11, 0.5), portion: 80, source: USDA('11205') },
  { id: 'quiabo', name: 'Quiabo cozido', synonyms: ['quiabos', 'okra'], per100: B.okraCooked, portion: 80, source: USDA('11279') },
  { id: 'abobora', name: 'Abóbora cozida', synonyms: ['abobora', 'pumpkin', 'squash'], per100: B.pumpkinCooked, portion: 100, source: USDA('11423') },
  { id: 'sopa', name: 'Sopa de legumes', synonyms: ['sopa', 'caldo', 'creme de legumes', 'vegetable soup', 'soup'], per100: sopa, portion: 300, source: R, estimated: true },

  // Fruta
  { id: 'banana', name: 'Banana', synonyms: ['bananas', 'banana madura'], per100: n(89, 1.09, 22.84, 0.33, 2.6), portion: 118, unitG: 118, source: USDA('09040') },
  { id: 'maca', name: 'Maçã', synonyms: ['maca', 'apple'], per100: n(52, 0.26, 13.81, 0.17, 2.4), portion: 180, unitG: 180, source: USDA('09003') },
  { id: 'laranja', name: 'Laranja', synonyms: ['laranjas', 'tangerina', 'orange'], per100: n(47, 0.94, 11.75, 0.12, 2.4), portion: 140, unitG: 140, source: USDA('09200') },
  { id: 'manga', name: 'Manga', synonyms: ['mango'], per100: n(60, 0.82, 14.98, 0.38, 1.6), portion: 165, source: USDA('09176') },
  { id: 'papaia', name: 'Papaia', synonyms: ['mamao', 'papaya'], per100: n(43, 0.47, 10.82, 0.26, 1.7), portion: 150, source: USDA('09226') },
  { id: 'ananas', name: 'Ananás', synonyms: ['ananas', 'abacaxi', 'pineapple'], per100: n(50, 0.54, 13.12, 0.12, 1.4), portion: 150, source: USDA('09266') },
  { id: 'melancia', name: 'Melancia', synonyms: ['watermelon'], per100: n(30, 0.61, 7.55, 0.15, 0.4), portion: 250, source: USDA('09326') },
  { id: 'goiaba', name: 'Goiaba', synonyms: ['goiabas', 'guava'], per100: n(68, 2.55, 14.32, 0.95, 5.4), portion: 100, unitG: 55, source: USDA('09139') },
  { id: 'maracuja', name: 'Maracujá', synonyms: ['maracuja', 'passion fruit'], per100: n(97, 2.2, 23.38, 0.7, 10.4), portion: 50, source: USDA('09231') },
  { id: 'abacate', name: 'Abacate', synonyms: ['avocado', 'guacamole'], per100: n(160, 2, 8.53, 14.66, 6.7), portion: 100, source: USDA('09037') },
  { id: 'ginguba', name: 'Ginguba (amendoim)', synonyms: ['ginguba', 'amendoim', 'amendoins', 'peanut', 'peanuts'], per100: B.peanutsRaw, portion: 30, source: USDA('16087') },

  // Lacticínios e outros
  { id: 'leite', name: 'Leite gordo', synonyms: ['leite', 'milk', 'whole milk'], per100: n(61, 3.15, 4.8, 3.25, 0), portion: 250, source: USDA('01077') },
  { id: 'iogurte', name: 'Iogurte natural', synonyms: ['iogurte', 'yogurt', 'yoghurt'], per100: n(61, 3.47, 4.66, 3.25, 0), portion: 125, unitG: 125, source: USDA('01116') },
  { id: 'queijo', name: 'Queijo flamengo', synonyms: ['queijo', 'cheese', 'gouda'], per100: n(356, 24.94, 2.22, 27.44, 0), portion: 30, source: USDA('01022') },
  { id: 'manteiga', name: 'Manteiga', synonyms: ['butter'], per100: n(717, 0.85, 0.06, 81.11, 0), portion: 10, source: USDA('01001') },
  { id: 'oleo-palma', name: 'Óleo de palma (dendém)', synonyms: ['oleo de palma', 'dendem', 'palm oil'], per100: B.palmOil, portion: 10, source: USDA('04055') },
  { id: 'azeite', name: 'Azeite', synonyms: ['oleo', 'olive oil', 'oil'], per100: B.oliveOil, portion: 10, source: USDA('04053') },
  { id: 'acucar', name: 'Açúcar', synonyms: ['acucar', 'sugar'], per100: n(387, 0, 99.98, 0, 0), portion: 5, source: USDA('19335') },
  { id: 'mel', name: 'Mel', synonyms: ['honey'], per100: n(304, 0.3, 82.4, 0, 0.2), portion: 20, source: USDA('19296') },
];

export const FOOD_BY_ID: Record<string, Food> = Object.fromEntries(FOODS.map((f) => [f.id, f]));

/** Fontes mostradas em "Fontes e licenças". */
export const FOOD_SOURCES = [
  { name: 'USDA FoodData Central, SR Legacy (tabela de alimentos)', url: 'https://fdc.nal.usda.gov', licence: 'Domínio público (Governo dos EUA)' },
  { name: 'Open Food Facts (produtos embalados)', url: 'https://world.openfoodfacts.org', licence: 'Open Database License (ODbL) 1.0' },
];

/*
 * Dicionário de produtos e tipos de lugar dos Mapas (Procurar para comprar, docs/MAPAS.md). Lógica pura, sem rede.
 *
 * Cada produto diz em que lojas do OpenStreetMap costuma estar (etiquetas shop e amenity), a unidade em que o preço
 * se compara (kg, litro ou unidade) e os nomes por que as pessoas o pedem em Angola, com os nomes locais (fuba,
 * kizaka, gindungo, jimboa, ginguba, múcua, kitaba, quitaba, bombó, cacusso, kibuku). Os lugares (farmácia,
 * cabeleireiro, multicaixa) entram como categorias sem produto.
 *
 * As etiquetas seguem o wiki do OpenStreetMap (Key:shop, Key:amenity). Em Luanda muitas cantinas e mercados não têm
 * etiqueta ou estão como shop=convenience ou shop=general; por isso quase todos os alimentos incluem supermercado,
 * mercearia e mercado.
 */

/** Selector do Overpass: chave e valores aceites. */
export type Selector = { k: string; v: string[] };
export type UnidadeBase = 'kg' | 'l' | 'un';

export type Categoria = {
  id: string;
  nome: string;
  /** Plural, para a lista de resultados ("Talhos"). */
  plural: string;
  sel: Selector[];
  grupo: 'comprar' | 'servicos' | 'lazer' | 'empresas' | 'seguranca';
};

export type Produto = {
  id: string;
  nome: string;
  sinonimos: string[];
  /** Categorias onde costuma estar, da mais provável para a menos provável. */
  onde: string[];
  unidade: UnidadeBase;
  /** Embalagem comum, para sugerir a quantidade ao registar um preço ("saco de 25 kg"). */
  embalagem?: { qt: number; un: string; nome: string };
};

const S = (k: string, ...v: string[]): Selector => ({ k, v });

export const CATEGORIAS: Categoria[] = [
  // Comprar
  { id: 'supermercado', nome: 'Supermercado', plural: 'Supermercados', sel: [S('shop', 'supermarket', 'wholesale')], grupo: 'comprar' },
  { id: 'mercearia', nome: 'Mercearia ou cantina', plural: 'Mercearias e cantinas', sel: [S('shop', 'convenience', 'general', 'kiosk')], grupo: 'comprar' },
  { id: 'mercado', nome: 'Mercado', plural: 'Mercados', sel: [S('amenity', 'marketplace')], grupo: 'comprar' },
  { id: 'talho', nome: 'Talho', plural: 'Talhos', sel: [S('shop', 'butcher')], grupo: 'comprar' },
  { id: 'peixaria', nome: 'Peixaria', plural: 'Peixarias', sel: [S('shop', 'seafood')], grupo: 'comprar' },
  { id: 'padaria', nome: 'Padaria', plural: 'Padarias', sel: [S('shop', 'bakery', 'pastry')], grupo: 'comprar' },
  { id: 'frutaria', nome: 'Frutaria', plural: 'Frutarias', sel: [S('shop', 'greengrocer', 'farm')], grupo: 'comprar' },
  { id: 'bebidas', nome: 'Loja de bebidas', plural: 'Lojas de bebidas', sel: [S('shop', 'beverages', 'alcohol', 'water')], grupo: 'comprar' },
  { id: 'farmacia', nome: 'Farmácia', plural: 'Farmácias', sel: [S('amenity', 'pharmacy'), S('shop', 'chemist')], grupo: 'comprar' },
  { id: 'combustivel', nome: 'Bomba de combustível', plural: 'Bombas de combustível', sel: [S('amenity', 'fuel')], grupo: 'comprar' },
  { id: 'gas', nome: 'Venda de gás', plural: 'Vendas de gás', sel: [S('shop', 'gas')], grupo: 'comprar' },
  { id: 'telemoveis', nome: 'Loja de telemóveis', plural: 'Lojas de telemóveis', sel: [S('shop', 'mobile_phone', 'telecommunication')], grupo: 'comprar' },
  { id: 'electronica', nome: 'Electrónica', plural: 'Lojas de electrónica', sel: [S('shop', 'electronics', 'computer', 'appliance')], grupo: 'comprar' },
  { id: 'ferragens', nome: 'Ferragens e materiais', plural: 'Ferragens e materiais', sel: [S('shop', 'hardware', 'doityourself', 'trade', 'paint')], grupo: 'comprar' },
  { id: 'roupa', nome: 'Roupa e calçado', plural: 'Lojas de roupa e calçado', sel: [S('shop', 'clothes', 'shoes', 'boutique')], grupo: 'comprar' },
  { id: 'auto', nome: 'Peças e pneus', plural: 'Peças e pneus', sel: [S('shop', 'car_parts', 'tyres', 'car_repair')], grupo: 'comprar' },
  { id: 'higiene', nome: 'Higiene e beleza', plural: 'Lojas de higiene e beleza', sel: [S('shop', 'chemist', 'cosmetics', 'beauty')], grupo: 'comprar' },
  // Serviços
  { id: 'cabeleireiro', nome: 'Cabeleireiro', plural: 'Cabeleireiros e barbeiros', sel: [S('shop', 'hairdresser', 'beauty')], grupo: 'servicos' },
  { id: 'multicaixa', nome: 'Multicaixa ou banco', plural: 'Multicaixas e bancos', sel: [S('amenity', 'atm', 'bank')], grupo: 'servicos' },
  { id: 'lavandaria', nome: 'Lavandaria', plural: 'Lavandarias', sel: [S('shop', 'laundry', 'dry_cleaning')], grupo: 'servicos' },
  { id: 'mecanico', nome: 'Oficina', plural: 'Oficinas', sel: [S('shop', 'car_repair', 'tyres')], grupo: 'servicos' },
  // Lazer
  { id: 'restaurante', nome: 'Restaurante', plural: 'Restaurantes e cafés', sel: [S('amenity', 'restaurant', 'cafe', 'fast_food')], grupo: 'lazer' },
  { id: 'bar', nome: 'Bar', plural: 'Bares', sel: [S('amenity', 'bar', 'pub', 'nightclub')], grupo: 'lazer' },
  { id: 'praia', nome: 'Praia', plural: 'Praias', sel: [S('natural', 'beach')], grupo: 'lazer' },
  { id: 'parque', nome: 'Parque ou jardim', plural: 'Parques e jardins', sel: [S('leisure', 'park', 'garden', 'playground')], grupo: 'lazer' },
  { id: 'cinema', nome: 'Cinema ou teatro', plural: 'Cinemas e teatros', sel: [S('amenity', 'cinema', 'theatre', 'arts_centre')], grupo: 'lazer' },
  { id: 'desporto', nome: 'Desporto', plural: 'Ginásios e campos', sel: [S('leisure', 'sports_centre', 'fitness_centre', 'pitch', 'stadium', 'swimming_pool')], grupo: 'lazer' },
  { id: 'museu', nome: 'Museu ou monumento', plural: 'Museus e monumentos', sel: [S('tourism', 'museum', 'attraction', 'viewpoint'), S('historic', 'monument', 'memorial', 'fort')], grupo: 'lazer' },
  { id: 'hotel', nome: 'Alojamento', plural: 'Hotéis e pensões', sel: [S('tourism', 'hotel', 'guest_house', 'hostel', 'motel')], grupo: 'lazer' },
  // Empresas
  { id: 'escritorio', nome: 'Escritório ou empresa', plural: 'Escritórios e empresas', sel: [S('office', 'company', 'it', 'telecommunication', 'insurance', 'lawyer', 'accountant', 'estate_agent', 'ngo', 'government')], grupo: 'empresas' },
  { id: 'industria', nome: 'Indústria', plural: 'Indústrias e armazéns', sel: [S('landuse', 'industrial'), S('building', 'industrial', 'warehouse')], grupo: 'empresas' },
  { id: 'imobiliaria', nome: 'Imobiliária', plural: 'Imobiliárias', sel: [S('office', 'estate_agent')], grupo: 'empresas' },
  // Segurança e saúde (só instalações úteis; nenhuma classificação de bairros)
  { id: 'policia', nome: 'Esquadra da polícia', plural: 'Esquadras da polícia', sel: [S('amenity', 'police')], grupo: 'seguranca' },
  { id: 'hospital', nome: 'Hospital ou centro de saúde', plural: 'Hospitais e centros de saúde', sel: [S('amenity', 'hospital', 'clinic', 'doctors')], grupo: 'seguranca' },
  { id: 'bombeiros', nome: 'Bombeiros', plural: 'Bombeiros', sel: [S('amenity', 'fire_station')], grupo: 'seguranca' },
];

export const GRUPOS: { id: Categoria['grupo']; nome: string }[] = [
  { id: 'comprar', nome: 'Comprar' }, { id: 'servicos', nome: 'Serviços' }, { id: 'lazer', nome: 'Lazer' },
  { id: 'empresas', nome: 'Empresas' }, { id: 'seguranca', nome: 'Segurança e saúde' },
];

const ALIM = ['supermercado', 'mercearia', 'mercado'];

export const PRODUTOS: Produto[] = [
  // Carne e peixe
  { id: 'carne', nome: 'Carne', sinonimos: ['carne', 'carnes', 'carne de vaca', 'carne vaca', 'bife', 'bifes', 'carne moida', 'picado', 'costela', 'costeletas', 'entrecosto', 'vitela'], onde: ['talho', ...ALIM], unidade: 'kg' },
  { id: 'frango', nome: 'Frango', sinonimos: ['frango', 'frangos', 'galinha', 'galinhas', 'coxas de frango', 'asas de frango', 'peito de frango', 'galinha rija', 'galinha do mato'], onde: ['talho', ...ALIM], unidade: 'kg', embalagem: { qt: 10, un: 'kg', nome: 'caixa de 10 kg' } },
  { id: 'porco', nome: 'Carne de porco', sinonimos: ['porco', 'carne de porco', 'febras', 'febra', 'toucinho', 'entremeada'], onde: ['talho', ...ALIM], unidade: 'kg' },
  { id: 'cabrito', nome: 'Cabrito', sinonimos: ['cabrito', 'cabra', 'carne de cabrito', 'carneiro', 'borrego'], onde: ['talho', 'mercado'], unidade: 'kg' },
  { id: 'chourico', nome: 'Chouriço e salsichas', sinonimos: ['chourico', 'chouriço', 'salsicha', 'salsichas', 'fiambre', 'mortadela', 'enchidos'], onde: [...ALIM, 'talho'], unidade: 'kg' },
  { id: 'peixe', nome: 'Peixe', sinonimos: ['peixe', 'peixes', 'peixe fresco', 'carapau', 'cacusso', 'corvina', 'garoupa', 'pargo', 'bagre', 'sardinha', 'sardinhas', 'atum', 'espada', 'roncador', 'tilapia'], onde: ['peixaria', 'mercado', 'supermercado'], unidade: 'kg' },
  { id: 'peixe-seco', nome: 'Peixe seco', sinonimos: ['peixe seco', 'peixe salgado', 'bacalhau', 'mufete', 'kapenta', 'carapau seco'], onde: ['mercado', 'peixaria', 'mercearia', 'supermercado'], unidade: 'kg' },
  { id: 'marisco', nome: 'Marisco', sinonimos: ['marisco', 'mariscos', 'camarao', 'camaroes', 'gamba', 'gambas', 'lagosta', 'caranguejo', 'lulas', 'choco', 'mabanga'], onde: ['peixaria', 'mercado', 'supermercado'], unidade: 'kg' },
  // Mercearia
  { id: 'pao', nome: 'Pão', sinonimos: ['pao', 'paes', 'pão', 'carcaca', 'carcacas', 'pao de forma', 'cacete', 'baguete', 'papo seco', 'pao doce'], onde: ['padaria', 'supermercado', 'mercearia'], unidade: 'un' },
  { id: 'fuba', nome: 'Fuba', sinonimos: ['fuba', 'fuba de milho', 'fuba de bombo', 'fuba de bombó', 'farinha de milho', 'bombo', 'bombó', 'fuba de mandioca'], onde: ['mercado', ...ALIM], unidade: 'kg', embalagem: { qt: 25, un: 'kg', nome: 'saco de 25 kg' } },
  { id: 'arroz', nome: 'Arroz', sinonimos: ['arroz', 'arroz agulha', 'arroz carolino', 'arroz basmati', 'arroz perfumado'], onde: [...ALIM], unidade: 'kg', embalagem: { qt: 25, un: 'kg', nome: 'saco de 25 kg' } },
  { id: 'feijao', nome: 'Feijão', sinonimos: ['feijao', 'feijoes', 'feijão', 'feijao manteiga', 'feijao preto', 'feijao catarino', 'feijao macunde', 'macunde'], onde: ['mercado', ...ALIM], unidade: 'kg' },
  { id: 'massa', nome: 'Massa', sinonimos: ['massa', 'massas', 'esparguete', 'macarrao', 'massa esparguete', 'cotovelinhos'], onde: [...ALIM], unidade: 'kg' },
  { id: 'farinha', nome: 'Farinha de trigo', sinonimos: ['farinha', 'farinha de trigo', 'trigo'], onde: [...ALIM], unidade: 'kg', embalagem: { qt: 50, un: 'kg', nome: 'saco de 50 kg' } },
  { id: 'oleo', nome: 'Óleo alimentar', sinonimos: ['oleo', 'óleo', 'oleo alimentar', 'oleo de cozinha', 'oleo vegetal', 'oleo de soja', 'oleo de girassol', 'azeite'], onde: [...ALIM], unidade: 'l', embalagem: { qt: 5, un: 'l', nome: 'garrafão de 5 l' } },
  { id: 'oleo-palma', nome: 'Óleo de palma', sinonimos: ['oleo de palma', 'dende', 'dendem', 'dendém', 'azeite de palma', 'moamba de dende'], onde: ['mercado', 'mercearia', 'supermercado'], unidade: 'l' },
  { id: 'acucar', nome: 'Açúcar', sinonimos: ['acucar', 'açúcar', 'acucar mascavado', 'acucar branco'], onde: [...ALIM], unidade: 'kg', embalagem: { qt: 50, un: 'kg', nome: 'saco de 50 kg' } },
  { id: 'sal', nome: 'Sal', sinonimos: ['sal', 'sal grosso', 'sal fino'], onde: [...ALIM], unidade: 'kg' },
  { id: 'leite', nome: 'Leite', sinonimos: ['leite', 'leite em po', 'leite gordo', 'leite magro', 'leite condensado', 'leite uht'], onde: [...ALIM], unidade: 'l' },
  { id: 'ovos', nome: 'Ovos', sinonimos: ['ovos', 'ovo', 'cartao de ovos', 'bandeja de ovos'], onde: [...ALIM], unidade: 'un', embalagem: { qt: 30, un: 'un', nome: 'bandeja de 30' } },
  { id: 'manteiga', nome: 'Manteiga', sinonimos: ['manteiga', 'margarina', 'planta'], onde: [...ALIM], unidade: 'kg' },
  { id: 'queijo', nome: 'Queijo', sinonimos: ['queijo', 'queijos', 'queijo flamengo', 'queijo fresco'], onde: ['supermercado', 'mercearia'], unidade: 'kg' },
  { id: 'iogurte', nome: 'Iogurte', sinonimos: ['iogurte', 'iogurtes', 'yogurte'], onde: ['supermercado', 'mercearia'], unidade: 'un' },
  { id: 'cafe', nome: 'Café', sinonimos: ['cafe', 'café', 'cafe moido', 'cafe em grao', 'nescafe'], onde: [...ALIM], unidade: 'kg' },
  { id: 'cha', nome: 'Chá', sinonimos: ['cha', 'chá', 'cha preto', 'cha verde'], onde: [...ALIM], unidade: 'un' },
  { id: 'ginguba', nome: 'Ginguba', sinonimos: ['ginguba', 'amendoim', 'amendoins', 'jinguba'], onde: ['mercado', ...ALIM], unidade: 'kg' },
  { id: 'mandioca', nome: 'Mandioca', sinonimos: ['mandioca', 'mandiocas', 'bombo fresco', 'mandioca fresca'], onde: ['mercado', 'frutaria', 'supermercado'], unidade: 'kg' },
  { id: 'batata', nome: 'Batata', sinonimos: ['batata', 'batatas', 'batata rena', 'batata reno'], onde: ['mercado', 'frutaria', ...ALIM], unidade: 'kg', embalagem: { qt: 10, un: 'kg', nome: 'saco de 10 kg' } },
  { id: 'batata-doce', nome: 'Batata-doce', sinonimos: ['batata doce', 'batata-doce', 'batatas doces'], onde: ['mercado', 'frutaria', 'supermercado'], unidade: 'kg' },
  { id: 'tomate', nome: 'Tomate', sinonimos: ['tomate', 'tomates', 'massa de tomate', 'polpa de tomate'], onde: ['mercado', 'frutaria', ...ALIM], unidade: 'kg' },
  { id: 'cebola', nome: 'Cebola', sinonimos: ['cebola', 'cebolas'], onde: ['mercado', 'frutaria', ...ALIM], unidade: 'kg' },
  { id: 'alho', nome: 'Alho', sinonimos: ['alho', 'alhos', 'dentes de alho'], onde: ['mercado', 'frutaria', ...ALIM], unidade: 'kg' },
  { id: 'gindungo', nome: 'Gindungo', sinonimos: ['gindungo', 'jindungo', 'piri piri', 'piripiri', 'malagueta', 'pimenta'], onde: ['mercado', 'frutaria', 'mercearia', 'supermercado'], unidade: 'kg' },
  { id: 'kizaka', nome: 'Kizaka', sinonimos: ['kizaka', 'quizaca', 'quizaka', 'folha de mandioca', 'folhas de mandioca'], onde: ['mercado', 'frutaria'], unidade: 'kg' },
  { id: 'verduras', nome: 'Verduras', sinonimos: ['verduras', 'legumes', 'couve', 'couves', 'repolho', 'alface', 'jimboa', 'gimboa', 'quiabo', 'quiabos', 'beringela', 'cenoura', 'cenouras', 'pepino', 'pimento', 'abobora'], onde: ['mercado', 'frutaria', 'supermercado'], unidade: 'kg' },
  { id: 'fruta', nome: 'Fruta', sinonimos: ['fruta', 'frutas', 'banana', 'bananas', 'manga', 'mangas', 'laranja', 'laranjas', 'ananas', 'abacate', 'abacates', 'papaia', 'mamao', 'goiaba', 'maracuja', 'mucua', 'múcua', 'maca', 'macas', 'limao', 'limoes', 'tangerina', 'melancia'], onde: ['mercado', 'frutaria', 'supermercado'], unidade: 'kg' },
  { id: 'kitaba', nome: 'Quitaba', sinonimos: ['kitaba', 'quitaba', 'pasta de ginguba'], onde: ['mercado', 'mercearia'], unidade: 'kg' },
  // Bebidas
  { id: 'agua', nome: 'Água', sinonimos: ['agua', 'água', 'agua mineral', 'garrafao de agua', 'garrafa de agua', 'agua engarrafada'], onde: ['bebidas', ...ALIM], unidade: 'l', embalagem: { qt: 5, un: 'l', nome: 'garrafão de 5 l' } },
  { id: 'refrigerante', nome: 'Refrigerante e sumo', sinonimos: ['refrigerante', 'refrigerantes', 'gasosa', 'gasosas', 'sumo', 'sumos', 'coca cola', 'coca-cola', 'blue', 'fanta', 'sprite'], onde: ['bebidas', ...ALIM], unidade: 'l' },
  { id: 'cerveja', nome: 'Cerveja', sinonimos: ['cerveja', 'cervejas', 'cuca', 'nocal', 'eka', 'tigra', 'grade de cerveja', 'caixa de cerveja'], onde: ['bebidas', ...ALIM], unidade: 'un', embalagem: { qt: 24, un: 'un', nome: 'grade de 24' } },
  { id: 'vinho', nome: 'Vinho', sinonimos: ['vinho', 'vinhos', 'vinho tinto', 'vinho branco', 'caporroto', 'kimbombo', 'kissangua', 'quissangua'], onde: ['bebidas', ...ALIM], unidade: 'l' },
  // Casa e energia
  { id: 'gas-butano', nome: 'Gás butano', sinonimos: ['gas', 'gás', 'gas butano', 'gás butano', 'botija de gas', 'botija', 'bilha de gas', 'bilha', 'garrafa de gas', 'gas de cozinha'], onde: ['gas', 'combustivel', 'mercearia'], unidade: 'un', embalagem: { qt: 1, un: 'un', nome: 'botija de 12 kg' } },
  { id: 'gasolina', nome: 'Gasolina', sinonimos: ['gasolina', 'combustivel', 'combustível', 'abastecer', 'bomba', 'bombas'], onde: ['combustivel'], unidade: 'l' },
  { id: 'gasoleo', nome: 'Gasóleo', sinonimos: ['gasoleo', 'gasóleo', 'diesel'], onde: ['combustivel'], unidade: 'l' },
  { id: 'petroleo', nome: 'Petróleo iluminante', sinonimos: ['petroleo', 'petróleo', 'petroleo iluminante', 'querosene'], onde: ['combustivel', 'mercearia'], unidade: 'l' },
  { id: 'carvao', nome: 'Carvão', sinonimos: ['carvao', 'carvão', 'saco de carvao', 'lenha'], onde: ['mercado', 'mercearia'], unidade: 'kg' },
  { id: 'sabao', nome: 'Sabão e detergente', sinonimos: ['sabao', 'sabão', 'sabonete', 'detergente', 'lixivia', 'omo', 'sabao em po', 'sabao azul'], onde: [...ALIM, 'higiene'], unidade: 'kg' },
  { id: 'papel-higienico', nome: 'Papel higiénico', sinonimos: ['papel higienico', 'papel higiénico', 'rolos de papel'], onde: [...ALIM], unidade: 'un' },
  { id: 'fraldas', nome: 'Fraldas', sinonimos: ['fralda', 'fraldas', 'fraldas de bebe', 'pampers'], onde: ['supermercado', 'farmacia', 'mercearia'], unidade: 'un' },
  { id: 'pasta-dentes', nome: 'Pasta de dentes', sinonimos: ['pasta de dentes', 'pasta dentifrica', 'escova de dentes'], onde: ['supermercado', 'farmacia', 'mercearia', 'higiene'], unidade: 'un' },
  // Saúde
  { id: 'medicamentos', nome: 'Medicamentos', sinonimos: ['medicamento', 'medicamentos', 'remedio', 'remedios', 'paracetamol', 'ibuprofeno', 'coartem', 'antipaludico', 'antimalarico', 'xarope', 'vitaminas', 'soro oral', 'preservativos'], onde: ['farmacia'], unidade: 'un' },
  // Telefone
  { id: 'saldo', nome: 'Saldo de telemóvel', sinonimos: ['saldo', 'recarga', 'recargas', 'saldo unitel', 'saldo africell', 'saldo movicel', 'unitel', 'africell', 'movicel', 'dados moveis', 'pacote de dados', 'cartao de recarga'], onde: ['telemoveis', 'mercearia', 'supermercado'], unidade: 'un' },
  { id: 'telemovel', nome: 'Telemóvel e acessórios', sinonimos: ['telemovel', 'telemóvel', 'telefone', 'smartphone', 'carregador', 'cabo usb', 'auscultadores', 'capa de telemovel', 'powerbank'], onde: ['telemoveis', 'electronica'], unidade: 'un' },
  // Construção e carro
  { id: 'cimento', nome: 'Cimento', sinonimos: ['cimento', 'saco de cimento', 'cimento nova cimangola'], onde: ['ferragens'], unidade: 'un', embalagem: { qt: 1, un: 'un', nome: 'saco de 50 kg' } },
  { id: 'blocos', nome: 'Blocos e tijolos', sinonimos: ['bloco', 'blocos', 'tijolo', 'tijolos', 'chapa', 'chapas', 'varao', 'ferro', 'areia', 'brita', 'tinta', 'tintas'], onde: ['ferragens'], unidade: 'un' },
  { id: 'pneu', nome: 'Pneu', sinonimos: ['pneu', 'pneus', 'oleo de motor', 'bateria de carro', 'pecas de carro', 'pecas auto'], onde: ['auto'], unidade: 'un' },
  // Roupa
  { id: 'roupa', nome: 'Roupa e calçado', sinonimos: ['roupa', 'roupas', 'camisa', 'camisola', 'calcas', 'vestido', 'sapatos', 'sapatilhas', 'chinelos', 'panos', 'pano', 'samakaka', 'fardamento', 'uniforme escolar'], onde: ['roupa', 'mercado'], unidade: 'un' },
];

/** Palavras que pedem um lugar, não um produto ("farmácia aberta", "multicaixa perto"). */
export const LUGARES: { cat: string; palavras: string[] }[] = [
  { cat: 'farmacia', palavras: ['farmacia', 'farmacias', 'farmácia'] },
  { cat: 'supermercado', palavras: ['supermercado', 'supermercados', 'hipermercado', 'shoprite', 'kero', 'candando', 'alimenta angola', 'nosso super', 'maxi'] },
  { cat: 'mercado', palavras: ['mercado', 'mercados', 'praca', 'praça', 'feira', 'kilamba kiaxi mercado', 'mercado do 30', 'mercado dos kwanzas'] },
  { cat: 'mercearia', palavras: ['cantina', 'cantinas', 'mercearia', 'mercearias', 'loja de conveniencia', 'quiosque', 'kiosque'] },
  { cat: 'talho', palavras: ['talho', 'talhos', 'acougue'] },
  { cat: 'padaria', palavras: ['padaria', 'padarias', 'pastelaria', 'pastelarias'] },
  { cat: 'peixaria', palavras: ['peixaria', 'peixarias'] },
  { cat: 'combustivel', palavras: ['bomba de gasolina', 'posto de combustivel', 'sonangol', 'pumangol', 'total energies'] },
  { cat: 'cabeleireiro', palavras: ['cabeleireiro', 'cabeleireira', 'cabeleireiros', 'salao', 'salão', 'barbeiro', 'barbearia', 'barbearias', 'trancas', 'tranças', 'manicure', 'unhas'] },
  { cat: 'multicaixa', palavras: ['multicaixa', 'multicaixas', 'atm', 'caixa automatico', 'banco', 'bancos', 'levantar dinheiro'] },
  { cat: 'lavandaria', palavras: ['lavandaria', 'lavandarias', 'engomar'] },
  { cat: 'mecanico', palavras: ['mecanico', 'mecânico', 'oficina', 'oficinas', 'bate chapa', 'borracharia', 'borracheiro'] },
  { cat: 'hospital', palavras: ['hospital', 'hospitais', 'clinica', 'clínica', 'clinicas', 'centro de saude', 'posto medico', 'urgencia', 'urgencias', 'medico'] },
  { cat: 'policia', palavras: ['policia', 'polícia', 'esquadra', 'esquadras'] },
  { cat: 'bombeiros', palavras: ['bombeiros', 'quartel dos bombeiros'] },
  { cat: 'restaurante', palavras: ['restaurante', 'restaurantes', 'comer', 'almocar', 'jantar', 'pizzaria', 'hamburguer', 'churrasqueira', 'marisqueira'] },
  { cat: 'bar', palavras: ['bar', 'bares', 'discoteca', 'discotecas', 'esplanada'] },
  { cat: 'praia', palavras: ['praia', 'praias', 'ilha do mussulo', 'mussulo'] },
  { cat: 'parque', palavras: ['parque', 'parques', 'jardim', 'jardins', 'parque infantil'] },
  { cat: 'cinema', palavras: ['cinema', 'cinemas', 'teatro', 'teatros'] },
  { cat: 'desporto', palavras: ['ginasio', 'ginásio', 'ginasios', 'campo de futebol', 'piscina', 'academia de judo', 'dojo'] },
  { cat: 'museu', palavras: ['museu', 'museus', 'monumento', 'miradouro', 'fortaleza'] },
  { cat: 'hotel', palavras: ['hotel', 'hoteis', 'hotéis', 'pensao', 'hospedaria', 'alojamento', 'dormir'] },
  { cat: 'escritorio', palavras: ['empresa', 'empresas', 'escritorio', 'escritorios', 'ministerio', 'repartição', 'reparticao', 'notario', 'seguradora', 'advogado', 'contabilista'] },
  { cat: 'imobiliaria', palavras: ['imobiliaria', 'imobiliarias', 'agencia imobiliaria'] },
  { cat: 'telemoveis', palavras: ['loja unitel', 'loja africell', 'loja movicel', 'loja de telemoveis'] },
  { cat: 'ferragens', palavras: ['ferragens', 'ferragem', 'materiais de construcao', 'loja de materiais'] },
  { cat: 'gas', palavras: ['venda de gas', 'sonagas', 'posto de gas'] },
];

export const categoria = (id: string) => CATEGORIAS.find((c) => c.id === id);
export const produto = (id: string) => PRODUTOS.find((p) => p.id === id);

/** Categoria de um lugar do OpenStreetMap pelas suas etiquetas (a primeira que bate, pela ordem de CATEGORIAS). */
export function categoriaDeTags(tags: Record<string, string> | null | undefined): Categoria | null {
  const t = tags ?? {};
  for (const c of CATEGORIAS) if (c.sel.some((s) => t[s.k] && s.v.includes(t[s.k]))) return c;
  return null;
}

/** Categorias que servem um conjunto de produtos ou de categorias, sem repetidas, pela ordem dada. */
export function categoriasPara(ids: string[]): Categoria[] {
  const out: Categoria[] = [];
  for (const id of ids) { const c = categoria(id); if (c && !out.includes(c)) out.push(c); }
  return out;
}

/**
 * Pergunta do Overpass para um conjunto de categorias à volta de um ponto. Nós e vias, com o centro das vias.
 * Um só pedido por pesquisa (uso moderado, como pede o Overpass); as etiquetas escapam-se.
 */
export function perguntaCategorias(cats: Categoria[], lat: number, lon: number, raioM: number, max = 80): string {
  const esc = (s: string) => s.replace(/[^a-z0-9_:]/gi, '');
  const around = `(around:${Math.round(raioM)},${lat.toFixed(5)},${lon.toFixed(5)})`;
  const partes: string[] = [];
  const vistos = new Set<string>();
  for (const c of cats) {
    for (const s of c.sel) {
      const chave = `${s.k}=${s.v.join('|')}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const f = s.v.length === 1 ? `["${esc(s.k)}"="${esc(s.v[0])}"]` : `["${esc(s.k)}"~"^(${s.v.map(esc).join('|')})$"]`;
      partes.push(`node${f}${around};way${f}${around};`);
    }
  }
  return `[out:json][timeout:25];(${partes.join('')});out center ${max};`;
}

// Ferramentas do FDAIE nos Mapas: procurar um local, rotas (simples e com opções), lugares guardados, mapas sem
// rede, relatos na estrada, lojas com preços (Procurar para comprar) e o registo de um preço no telefone. Usam o
// OpenStreetMap (Nominatim na fila de um pedido por segundo, Overpass), o OSRM da FOSSGIS e os dados do telefone;
// os locais abrem dentro dos Mapas. Ids antigos mantidos.
import { getPlace } from '@nothing/services/geo/location';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { fmtDistancia, haversineM } from '@nothing/services/mapas/geo';
import { etaDeDuracao, fmtHora, perfilPorOmissao } from '@nothing/services/mapas/eta';
import { estimar, fmtBytes, niveisPorOmissao, planear, ZONAS } from '@nothing/services/mapas/offline';
import { etiquetar, type Evitar } from '@nothing/services/mapas/rotas';
import { activo, novoRelato, TIPOS_RELATO, type TipoRelato } from '@nothing/services/mapas/multidao';
import { fold } from '@nothing/core/texto';
import { caixaEmVolta } from '@nothing/services/mapas/geo';
import { fraseHorario } from '@nothing/services/mapas/horario';
import { montar } from '@nothing/services/mapas/ofertas';
import { PRODUTOS } from '@nothing/services/mapas/produtos';
import { lerIntencao, resumoIntencao } from '@nothing/services/mapas/procurarCompra';
import { fmtIntervalo, validarRelato, type ModoOrdem, type RelatoPreco, type Unidade } from '@nothing/services/mapas/precos';
import { lugarId, lugaresParaComprar, precosDaZona } from './comprarRede';
import { guardados, precosLocais, relatos } from './estado';
import { pacotes } from './offlineStore';
import { calcularRotas, procurar, type Hit } from './rede';
import { osrm } from './compat';
import { MODO_FRASE, alternarGuardado, estaGuardado, fmtMin, type Modo } from './logica';

const APP = 'maps';
const ok = (text: string, data?: unknown): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });

const valid = (h: Hit | undefined | null): h is Hit => !!h && Number.isFinite(+h.lat) && Number.isFinite(+h.lon);
const nameOf = (h: Hit) => h.name || h.display_name.split(',')[0];
const addrOf = (h: Hit) => h.display_name.split(',').slice(1, 4).join(',').trim();
const modoDe = (v: unknown): Modo => { const t = String(v ?? '').toLowerCase(); return /p[eé]|andar|caminh/.test(t) ? 'pe' : /bici/.test(t) ? 'bicicleta' : 'carro'; };
const openOf = (h: Hit) => ({ module: APP, screen: 'place', params: { hit: h } });
const SEM_REDE = 'O OpenStreetMap não respondeu. Verifique a ligação à Internet.';

registerTool({
  name: 'mapas.local.procurar',
  app: APP,
  description: 'Procura um lugar ou morada no mapa, perto da pessoa quando a localização é conhecida.',
  params: {
    pesquisa: { type: 'string', description: 'Nome do lugar ou morada, por exemplo "farmácia Talatona".', required: true },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.pesquisa ?? '').trim();
    if (!q) return fail('Indique o lugar.');
    const me = await getPlace().catch(() => null);
    let hits: Hit[];
    try { hits = (await procurar(q, me ?? undefined)).filter(valid).slice(0, 6); } catch { return fail(SEM_REDE); }
    if (!hits.length) return ok(`Não encontrei "${q}" no mapa.`, { locais: [] });
    const list = hits.map((h) => ({
      nome: nameOf(h), morada: addrOf(h), lat: +h.lat, lon: +h.lon,
      distancia: me && !me.approximate ? fmtDistancia(haversineM(me, { lat: +h.lat, lon: +h.lon })) : null, open: openOf(h),
    }));
    return ok(`${list.length} locais: ${list.map((l) => `${l.nome}${l.distancia ? ` (${l.distancia})` : ''}`).join('; ')}.`, { locais: list });
  },
});

registerTool({
  name: 'mapas.rota.calcular',
  app: APP,
  description: 'Distância e tempo de viagem (carro, a pé ou de bicicleta) desde a localização da pessoa até um lugar.',
  params: {
    destino: { type: 'string', description: 'Lugar ou morada de destino.', required: true },
    modo: { type: 'string', description: 'carro (por omissão), a pé ou bicicleta.' },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.destino ?? '').trim();
    if (!q) return fail('Indique o destino.');
    const me = await getPlace().catch(() => null);
    if (!me || me.approximate) return fail('Sem a localização exacta do telefone não consigo calcular a rota. Abra os Mapas e autorize a localização.');
    let hit: Hit | undefined;
    try { hit = (await procurar(q, me)).find(valid); } catch { return fail(SEM_REDE); }
    if (!hit) return fail(`Não encontrei "${q}" no mapa.`);
    let r: Awaited<ReturnType<typeof osrm>>;
    const modo = modoDe(a.modo);
    try { r = await osrm(me, { lat: +hit.lat, lon: +hit.lon }, modo); } catch { return fail('O serviço de rotas não respondeu. Tente de novo.'); }
    if (!r) return fail(`Não há rota ${MODO_FRASE[modo]} até ${nameOf(hit)}.`);
    return ok(`Até ${nameOf(hit)}: ${fmtDistancia(r.km * 1000)}, cerca de ${fmtMin(r.min)} ${MODO_FRASE[modo]}.`, { destino: nameOf(hit), morada: addrOf(hit), modo, km: Math.round(r.km * 10) / 10, minutos: Math.round(r.min), open: openOf(hit) });
  },
});

registerTool({
  name: 'mapas.rota.planear',
  app: APP,
  description: 'Até três rotas para um lugar, com tempo pela hora de partida e hora de chegada; evita portagens, auto-estradas ou ferries.',
  params: {
    destino: { type: 'string', description: 'Lugar ou morada de destino.', required: true },
    modo: { type: 'string', description: 'carro (por omissão), a pé ou bicicleta.' },
    evitarPortagens: { type: 'boolean', description: 'Evitar portagens (carro).' },
    evitarAutoestradas: { type: 'boolean', description: 'Evitar auto-estradas (carro).' },
    evitarFerries: { type: 'boolean', description: 'Evitar ferries.' },
    partidaMinutos: { type: 'number', description: 'Partida daqui a quantos minutos (0 é agora).' },
  },
  risk: 'read',
  run: async (a) => {
    const q = String(a.destino ?? '').trim();
    if (!q) return fail('Indique o destino.');
    const me = await getPlace().catch(() => null);
    if (!me || me.approximate) return fail('Sem a localização exacta do telefone não consigo calcular a rota. Abra os Mapas e autorize a localização.');
    let hit: Hit | undefined;
    try { hit = (await procurar(q, me)).find(valid); } catch { return fail(SEM_REDE); }
    if (!hit) return fail(`Não encontrei "${q}" no mapa.`);
    const modo = modoDe(a.modo);
    const evitar: Evitar = { portagens: a.evitarPortagens === true, autoestradas: a.evitarAutoestradas === true, ferries: a.evitarFerries === true };
    let res: Awaited<ReturnType<typeof calcularRotas>>;
    try { res = await calcularRotas(modo, [me, { lat: +hit.lat, lon: +hit.lon }], evitar); } catch { return fail('O serviço de rotas não respondeu. Tente de novo.'); }
    if (!res.rotas.length) return fail(`Não há rota ${MODO_FRASE[modo]} até ${nameOf(hit)}.`);
    const partida = Date.now() + Math.max(0, Number(a.partidaMinutos) || 0) * 60_000;
    const perfil = perfilPorOmissao();
    const nomes = etiquetar(res.rotas);
    const alt = res.rotas.map((r, i) => {
      const s = modo === 'carro' ? etaDeDuracao(r.segundos, partida, perfil) : r.segundos;
      return { nome: nomes[i], minutos: Math.round(s / 60), distancia: fmtDistancia(r.metros), chegada: fmtHora(partida + s * 1000), por: r.resumo };
    });
    const nota = res.evitarNaoAplicado ? ' O servidor não aplicou todos os evitamentos pedidos.' : '';
    return ok(`Até ${nameOf(hit)} ${MODO_FRASE[modo]}: ${alt.map((x) => `${x.nome}, ${fmtMin(x.minutos)}, ${x.distancia}, chegada às ${x.chegada}`).join('; ')}.${nota}`, { destino: nameOf(hit), modo, alternativas: alt, open: openOf(hit) });
  },
});

registerTool({
  name: 'mapas.guardados.ver',
  app: APP,
  description: 'Lugares que a pessoa guardou nos Mapas, do mais recente para o mais antigo.',
  params: {},
  risk: 'read',
  run: async () => {
    const list = await guardados.ler();
    if (!list.length) return ok('Ainda não há lugares guardados nos Mapas.', { lugares: [] });
    const top = list.slice(0, 20).map((g) => ({ nome: g.name, morada: g.addr, lista: g.lista ?? 'Favoritos', lat: g.lat, lon: g.lon }));
    return ok(`${list.length} lugares guardados: ${top.map((g) => g.nome).join('; ')}.`, { lugares: top });
  },
});

registerTool({
  name: 'mapas.lugar.guardar',
  app: APP,
  description: 'Procura um lugar ou morada e guarda-o nos lugares guardados dos Mapas.',
  params: {
    lugar: { type: 'string', description: 'Lugar ou morada a guardar.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const q = String(a.lugar ?? '').trim();
    if (!q) return fail('Indique o lugar.');
    const me = await getPlace().catch(() => null);
    let hit: Hit | undefined;
    try { hit = (await procurar(q, me ?? undefined)).find(valid); } catch { return fail(SEM_REDE); }
    if (!hit) return fail(`Não encontrei "${q}" no mapa.`);
    const before = await guardados.ler();
    if (estaGuardado(before, +hit.lat, +hit.lon)) return ok(`${nameOf(hit)} já está nos guardados.`, { lugar: nameOf(hit), open: openOf(hit) });
    guardados.escrever(alternarGuardado(before, { name: nameOf(hit), addr: addrOf(hit), lat: +hit.lat, lon: +hit.lon }));
    return { ok: true, text: `${nameOf(hit)} guardado nos Mapas.`, data: { lugar: nameOf(hit), morada: addrOf(hit), open: openOf(hit) }, undo: async () => { guardados.escrever(before); } };
  },
});

registerTool({
  name: 'mapas.offline.pacotes',
  app: APP,
  description: 'Mapas sem rede: zonas guardadas e tamanho estimado de uma zona, como Luanda. A descarga começa na app, com um toque da pessoa.',
  params: {
    zona: { type: 'string', description: 'Zona a estimar, por exemplo "Luanda", "Kilamba", "Benguela".' },
  },
  risk: 'read',
  run: async (a) => {
    const lista = await pacotes.ler();
    const guardadas = lista.map((p) => ({ nome: p.nome, pronto: p.partesFeitas >= p.partesTotal, tamanho: fmtBytes(p.bytes), comRotas: p.comRotas }));
    const z = String(a.zona ?? '').trim();
    const zona = z ? ZONAS.find((x) => fold(x.nome).includes(fold(z)) || fold(x.id).includes(fold(z))) : undefined;
    const open = { module: APP, screen: 'offline', params: zona ? { caixa: zona.caixa } : {} };
    if (zona) {
      const [z0, z1] = niveisPorOmissao(zona.caixa);
      const e = estimar(zona.caixa, z0, z1);
      const partes = planear(zona.caixa, z0, z1).length;
      return ok(`${zona.nome}: cerca de ${fmtBytes(e.bytes)} em ${partes} ${partes === 1 ? 'parte' : 'partes'}, até ao nível ${z1}. Abra os Mapas sem rede para descarregar.`, { zona: zona.nome, bytes: e.bytes, partes, guardadas, open });
    }
    if (!guardadas.length) return ok('Ainda não há mapas sem rede. Posso estimar uma zona, por exemplo Luanda.', { guardadas, zonas: ZONAS.map((x) => x.nome), open });
    return ok(`Mapas sem rede: ${guardadas.map((g) => `${g.nome} (${g.pronto ? g.tamanho : 'a meio'})`).join('; ')}.`, { guardadas, open });
  },
});

const tipoDe = (v: unknown): TipoRelato | null => {
  const t = fold(String(v ?? ''));
  if (/acident|choque|colis/.test(t)) return 'acidente';
  if (/obra/.test(t)) return 'obra';
  if (/buraco|cratera/.test(t)) return 'buraco';
  if (/controlo|operacao|fiscaliza/.test(t)) return 'controlo';
  if (/inunda|alag|agua/.test(t)) return 'inundacao';
  if (/parad|engarraf|transito/.test(t)) return 'parado';
  if (/perigo|objecto|animal/.test(t)) return 'perigo';
  return null;
};

registerTool({
  name: 'mapas.relato.criar',
  app: APP,
  description: 'Relata um problema na estrada onde a pessoa está: acidente, obra, buraco, controlo de trânsito, inundação, trânsito parado ou perigo.',
  params: {
    tipo: { type: 'string', description: 'acidente, obra, buraco, controlo de trânsito, inundação, trânsito parado ou perigo.', required: true },
  },
  risk: 'write',
  run: async (a) => {
    const tipo = tipoDe(a.tipo);
    if (!tipo) return fail(`Tipos possíveis: ${TIPOS_RELATO.map((t) => t.nome.toLowerCase()).join(', ')}.`);
    const me = await getPlace().catch(() => null);
    if (!me || me.approximate) return fail('Preciso da localização exacta do telefone para marcar o sítio. Abra os Mapas e autorize a localização.');
    const antes = await relatos.ler();
    const r = novoRelato(tipo, me);
    relatos.escrever([r, ...antes].filter((x) => activo(x)).slice(0, 300));
    const nome = TIPOS_RELATO.find((t) => t.id === tipo)!.nome;
    const horas = Math.max(1, Math.round((r.expira - r.criado) / 3600_000));
    return { ok: true, text: `${nome} relatado aqui. Fica no mapa durante ${horas} h ou até deixar de estar.`, data: { tipo, lat: r.lat, lon: r.lon }, undo: async () => { relatos.escrever(antes); } };
  },
});

registerTool({
  name: 'mapas.produto.procurar',
  app: APP,
  description: 'Lojas perto da pessoa que vendem um produto, com o intervalo de preços quando alguém o indicou, por exemplo "quero comprar carne".',
  params: {
    pedido: { type: 'string', description: 'O que a pessoa quer comprar ou o lugar, por exemplo "arroz 25 kg barato" ou "farmácia aberta agora".', required: true },
    ordem: { type: 'string', description: 'valor (produto mais deslocação), barato ou perto.', enum: ['valor', 'barato', 'perto'] },
  },
  risk: 'read',
  run: async (a) => {
    const texto = String(a.pedido ?? '').trim();
    const i = lerIntencao(texto);
    if (i.tipo === 'desconhecido') return fail(`Não percebi o que quer comprar em "${texto}". Experimente, por exemplo, "carne", "fuba", "gás butano" ou "farmácia".`);
    const me = await getPlace().catch(() => null);
    if (!me) return fail('Sem localização não sei que lojas estão perto. Abra os Mapas e autorize a localização.');
    let lugares: Awaited<ReturnType<typeof lugaresParaComprar>>;
    try { lugares = await lugaresParaComprar(i.categorias, me, i.restricoes.perto ? 1500 : 3000); } catch { return fail(SEM_REDE); }
    const relatosTel = await precosLocais.ler();
    const remotos = i.produto ? await precosDaZona(i.produto.id, caixaEmVolta(me, 3)).catch(() => []) : [];
    const ordem: ModoOrdem = a.ordem === 'barato' || a.ordem === 'perto' ? a.ordem : i.produto ? 'valor' : 'perto';
    const res = montar(lugares.map((h) => ({ id: h.osm, lat: +h.lat, lon: +h.lon, tags: h.tags, nome: h.name ?? 'Lugar' })), {
      perto: me, intencao: i, relatos: relatosTel, remotos: new Map(remotos.map((x) => [x.lugar, x.agregado])), agora: Date.now(), quando: new Date(), custoKm: 100, ordem,
    });
    const open = { module: APP, screen: 'index', params: { pesquisa: texto } };
    if (!res.linhas.length) return ok(`Não encontrei lojas para ${resumoIntencao(i)} perto daqui no OpenStreetMap.`, { lojas: [], open });
    const lojas = res.linhas.slice(0, 6).map((l) => ({
      nome: l.lugar.nome, distancia: fmtDistancia(l.distM), horario: fraseHorario(l.horario),
      preco: l.preco ? fmtIntervalo(l.preco) : null, relatos: l.preco?.n ?? 0, antigo: l.preco?.antigo ?? false,
    }));
    const frase = lojas.map((l) => `${l.nome} (${l.distancia}${i.produto ? `, ${l.preco ?? 'sem preço indicado'}` : ''})`).join('; ');
    const semPreco = i.produto && !lojas.some((l) => l.preco) ? ' Ainda ninguém indicou preços destas lojas.' : '';
    return ok(`${resumoIntencao(i)}: ${frase}.${semPreco}`, { lojas, zona: res.zona, open });
  },
});

const UNIDADES_TOOL: Unidade[] = ['kg', 'g', 'l', 'ml', 'un'];

registerTool({
  name: 'mapas.preco.registar',
  app: APP,
  description: 'Guarda no telefone o preço que a pessoa pagou por um produto numa loja, para comparar depois.',
  params: {
    produto: { type: 'string', description: 'Produto, por exemplo "arroz" ou "carne".', required: true },
    preco: { type: 'number', description: 'Preço pago em kwanzas.', required: true },
    loja: { type: 'string', description: 'Nome da loja ou do mercado.', required: true },
    quantidade: { type: 'number', description: 'Quantidade comprada (1 por omissão).' },
    unidade: { type: 'string', description: 'Unidade da quantidade.', enum: UNIDADES_TOOL },
  },
  risk: 'write',
  run: async (a) => {
    const prod = lerIntencao(String(a.produto ?? '')).produto;
    if (!prod) return fail(`Não conheço o produto "${String(a.produto ?? '')}". Experimente um nome comum, como arroz, fuba ou carne.`);
    const me = await getPlace().catch(() => null);
    let hit: Hit | undefined;
    try { hit = (await procurar(String(a.loja ?? ''), me ?? undefined)).find(valid); } catch { return fail(SEM_REDE); }
    if (!hit) return fail(`Não encontrei a loja "${String(a.loja ?? '')}" no mapa.`);
    const unidade: Unidade = UNIDADES_TOOL.includes(a.unidade as Unidade) ? (a.unidade as Unidade) : prod.unidade === 'l' ? 'l' : prod.unidade === 'un' ? 'un' : 'kg';
    const agora = Date.now();
    const r: RelatoPreco = {
      id: `p-${agora.toString(36)}`, produto: prod.id, preco: Number(a.preco), quantidade: Number(a.quantidade) > 0 ? Number(a.quantidade) : 1, unidade,
      lugar: lugarId(hit as Hit & { osm_type?: string; osm_id?: number }), lugarNome: nameOf(hit), lat: +hit.lat, lon: +hit.lon, data: agora, autor: 'eu', fonte: 'comunidade',
    };
    const erros = validarRelato(r, agora, PRODUTOS.map((p) => p.id));
    if (erros.length) return fail(erros.join(' '));
    const antes = await precosLocais.ler();
    precosLocais.escrever([r, ...antes].slice(0, 1000));
    return {
      ok: true, text: `${prod.nome} a ${r.preco} Kz (${r.quantidade} ${r.unidade}) em ${nameOf(hit)}, guardado neste telefone.`,
      data: { produto: prod.id, loja: nameOf(hit), preco: r.preco, quantidade: r.quantidade, unidade: r.unidade, open: openOf(hit) },
      undo: async () => { precosLocais.escrever(antes); },
    };
  },
});

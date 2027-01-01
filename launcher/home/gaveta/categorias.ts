import { fold } from '@nothing/core/texto';

/*
 * Gaveta por categorias (docs/GAVETA.md): em que categoria fica cada app, pela ordem
 *   1. a escolha da pessoa (Mover para categoria);
 *   2. as apps do FDAIE (módulos e versões autónomas com.osam.nothing.*);
 *   3. a lista de pacotes conhecidos (PACOTES), com as apps comuns em Angola;
 *   4. a categoria que a própria app declara ao Android (ApplicationInfo.category, API 26);
 *   5. famílias de pacotes (com.supercell., com.king.) e palavras no nome e no pacote;
 *   6. apps do sistema em Utilidades; o resto em Outras.
 * Lógica pura, sem React nem módulos nativos. Testada em __tests__/gaveta-categorias.test.ts.
 */

export type CatId =
  | 'social' | 'produtividade' | 'utilidades' | 'criatividade' | 'entretenimento' | 'musica' | 'leitura'
  | 'saude' | 'educacao' | 'jogos' | 'viagens' | 'compras' | 'informacao' | 'fdaie' | 'outras';

/** Mosaicos especiais do topo, que não são categorias (uma app nunca é movida para eles). */
export type EspecialId = 'sugestoes' | 'recentes';

export const CATEGORIAS: { id: CatId; nome: string }[] = [
  { id: 'fdaie', nome: 'FDAIE' },
  { id: 'social', nome: 'Social e Conversas' },
  { id: 'produtividade', nome: 'Produtividade e Finanças' },
  { id: 'utilidades', nome: 'Utilidades' },
  { id: 'criatividade', nome: 'Criatividade' },
  { id: 'entretenimento', nome: 'Entretenimento' },
  { id: 'musica', nome: 'Música e Áudio' },
  { id: 'leitura', nome: 'Leitura e Notícias' },
  { id: 'saude', nome: 'Saúde e Desporto' },
  { id: 'educacao', nome: 'Educação' },
  { id: 'jogos', nome: 'Jogos' },
  { id: 'viagens', nome: 'Viagens e Mapas' },
  { id: 'compras', nome: 'Compras e Comida' },
  { id: 'informacao', nome: 'Informação e Referência' },
  { id: 'outras', nome: 'Outras' },
];
export const ESPECIAIS: Record<EspecialId, string> = { sugestoes: 'Sugestões', recentes: 'Adicionadas recentemente' };

const IDS = new Set<string>(CATEGORIAS.map((c) => c.id));
export const eCategoria = (x: unknown): x is CatId => typeof x === 'string' && IDS.has(x);
export const nomeOriginal = (id: CatId) => CATEGORIAS.find((c) => c.id === id)!.nome;

/** ApplicationInfo.CATEGORY_* do Android (GAME 0 a ACCESSIBILITY 8; -1 sem categoria). */
export const CATEGORIA_ANDROID: Record<number, CatId> = {
  0: 'jogos', 1: 'musica', 2: 'entretenimento', 3: 'criatividade', 4: 'social', 5: 'leitura', 6: 'viagens', 7: 'produtividade', 8: 'utilidades',
};

/* ---------------------------------------------------------------- pacotes conhecidos */

const P = (cat: CatId, pacotes: string[]) => pacotes.map((p) => [p, cat] as const);

/**
 * Pacotes conhecidos. Só nomes de pacote confirmados; os bancos e serviços angolanos cujo pacote muda
 * com a versão (BAI, BFA, BIC, Multicaixa Express, Unitel) vão pelo nome, em NOMES.
 */
export const PACOTES: Record<string, CatId> = Object.fromEntries([
  ...P('social', [
    'com.whatsapp', 'com.whatsapp.w4b', 'org.telegram.messenger', 'org.telegram.plus', 'org.thunderdog.challegram', 'com.instagram.android',
    'com.instagram.barcelona', 'com.facebook.katana', 'com.facebook.lite', 'com.facebook.orca', 'com.facebook.mlite', 'com.twitter.android',
    'com.snapchat.android', 'com.linkedin.android', 'org.thoughtcrime.securesms', 'com.discord', 'com.viber.voip', 'com.skype.raider',
    'com.google.android.apps.messaging', 'com.google.android.dialer', 'com.android.dialer', 'com.samsung.android.dialer', 'com.android.mms',
    'com.samsung.android.messaging', 'com.google.android.contacts', 'com.android.contacts', 'com.samsung.android.app.contacts',
    'com.pinterest', 'com.reddit.frontpage', 'com.tencent.mm', 'jp.naver.line.android', 'com.imo.android.imoim', 'com.google.android.apps.tachyon',
    'com.bereal.ft', 'com.tumblr', 'com.hihonor.contacts', 'com.huawei.contacts', 'com.huawei.message',
  ]),
  ...P('produtividade', [
    'com.google.android.gm', 'com.google.android.gm.lite', 'com.microsoft.office.outlook', 'com.google.android.apps.docs',
    'com.google.android.apps.docs.editors.docs', 'com.google.android.apps.docs.editors.sheets', 'com.google.android.apps.docs.editors.slides',
    'com.microsoft.office.word', 'com.microsoft.office.excel', 'com.microsoft.office.powerpoint', 'com.microsoft.office.officehubrow',
    'com.google.android.calendar', 'com.samsung.android.calendar', 'com.google.android.keep', 'com.microsoft.todos', 'com.todoist',
    'notion.id', 'com.evernote', 'com.dropbox.android', 'com.microsoft.skydrive', 'com.adobe.reader', 'com.Slack', 'com.microsoft.teams',
    'us.zoom.videomeetings', 'com.trello', 'com.asana.app', 'com.paypal.android.p2pmobile', 'com.google.android.apps.walletnfcrel',
    'com.samsung.android.spay', 'com.openai.chatgpt', 'com.anthropic.claude', 'com.google.android.apps.bard', 'com.microsoft.copilot',
    'com.google.android.apps.meetings', 'com.samsung.android.app.notes', 'com.microsoft.office.onenote', 'com.wise.android',
    'com.binance.dev', 'com.google.android.apps.tasks', 'cn.wps.moffice_eng',
  ]),
  ...P('utilidades', [
    'com.android.settings', 'com.android.vending', 'com.huawei.appmarket', 'com.android.chrome', 'org.mozilla.firefox', 'com.opera.browser',
    'com.opera.mini.native', 'com.brave.browser', 'com.microsoft.emmx', 'com.sec.android.app.sbrowser', 'com.duckduckgo.mobile.android',
    'com.google.android.deskclock', 'com.sec.android.app.clockpackage', 'com.google.android.calculator', 'com.sec.android.app.popupcalculator',
    'com.android.calculator2', 'com.google.android.apps.nbu.files', 'com.sec.android.app.myfiles', 'com.android.documentsui',
    'com.truecaller', 'com.google.android.apps.authenticator2', 'com.azure.authenticator', 'com.google.android.inputmethod.latin',
    'com.touchtype.swiftkey', 'com.google.android.apps.translate', 'com.cloudflare.onedotonedotonedotone', 'com.android.soundrecorder',
    'com.google.android.soundpicker', 'com.google.android.apps.recorder', 'com.sec.android.app.voicenote', 'com.google.android.apps.googleassistant',
    'com.xiaomi.market', 'com.miui.securitycenter', 'com.huawei.systemmanager', 'com.google.android.apps.safetyhub', 'com.anydesk.anydeskandroid',
  ]),
  ...P('criatividade', [
    'com.android.camera', 'com.android.camera2', 'com.google.android.GoogleCamera', 'com.sec.android.app.camera', 'com.huawei.camera',
    'com.google.android.apps.photos', 'com.sec.android.gallery3d', 'com.miui.gallery', 'com.huawei.photos', 'com.canva.editor',
    'com.lemon.lvoverseas', 'com.niksoftware.snapseed', 'com.adobe.lrmobile', 'com.adobe.psmobile', 'com.picsart.studio', 'com.vsco.cam',
    'com.kinemaster', 'com.google.android.apps.photos.scanner', 'com.figma.mirror',
  ]),
  ...P('entretenimento', [
    'com.google.android.youtube', 'com.google.android.apps.youtube.kids', 'com.netflix.mediaclient', 'com.amazon.avod.thirdpartyclient',
    'com.disney.disneyplus', 'com.zhiliaoapp.musically', 'com.ss.android.ugc.trill', 'tv.twitch.android.app', 'com.showmax.app', 'com.wbd.stream',
    'org.videolan.vlc', 'com.mxtech.videoplayer.ad', 'com.crunchyroll.crunchyroid', 'com.google.android.videos',
  ]),
  ...P('musica', [
    'com.spotify.music', 'com.google.android.apps.youtube.music', 'deezer.android.app', 'com.apple.android.music', 'com.soundcloud.android',
    'com.shazam.android', 'com.audiomack', 'com.afmobi.boomplayer', 'au.com.shiftyjelly.pocketcasts', 'com.audible.application', 'tunein.player',
    'com.sec.android.app.music', 'com.google.android.apps.podcasts', 'com.aspiro.tidal',
  ]),
  ...P('leitura', [
    'com.google.android.apps.magazines', 'com.amazon.kindle', 'com.google.android.apps.books', 'wp.wattpad', 'com.medium.reader',
    'com.ideashower.readitlater.pro', 'flipboard.app', 'bbc.mobile.news.ww', 'com.devhd.feedly', 'com.cnn.mobile.android.phone',
    'com.nytimes.android', 'com.sirma.mobile.bible.android',
  ]),
  ...P('saude', [
    'com.google.android.apps.fitness', 'com.sec.android.app.shealth', 'com.strava', 'com.nike.plusgps', 'com.nike.ntc', 'com.myfitnesspal.android',
    'com.huawei.health', 'com.huami.watch.hmwatchmanager', 'com.xiaomi.wearable', 'org.iggymedia.periodtracker', 'com.getsomeheadspace.android',
    'com.calm.android', 'com.google.android.apps.healthdata', 'com.espn.score_center', 'de.motain.iliga', 'com.mobilefootie.wc2010',
    'com.livescore', 'com.samsung.android.wear.shealth', 'com.fitbit.FitbitMobile',
  ]),
  ...P('educacao', [
    'com.duolingo', 'org.khanacademy.android', 'org.coursera.android', 'com.udemy.android', 'com.google.android.apps.classroom',
    'com.microblink.photomath', 'co.brainly', 'com.quizlet.quizletandroid', 'no.mobitroll.kahoot.android', 'org.edx.mobile',
    'com.memrise.android.memrisecompanion', 'com.babbel.mobile.android.en', 'com.sololearn', 'com.google.android.apps.youtube.creator',
  ]),
  ...P('jogos', [
    'com.mojang.minecraftpe', 'com.tencent.ig', 'com.dts.freefireth', 'com.dts.freefiremax', 'com.activision.callofduty.shooter',
    'com.roblox.client', 'com.ea.gp.fifamobile', 'com.kiloo.subwaysurf', 'com.miniclip.eightballpool', 'com.chess', 'org.lichess.mobileapp',
    'com.google.android.play.games', 'com.innersloth.spacemafia', 'com.mobile.legends', 'com.garena.game.codm',
  ]),
  ...P('viagens', [
    'com.google.android.apps.maps', 'com.waze', 'com.ubercab', 'com.ubercab.driver', 'ee.mtakso.client', 'com.booking', 'com.airbnb.android',
    'com.mapswithme.maps.pro', 'app.organicmaps', 'net.osmand', 'net.osmand.plus', 'com.tranzmate', 'com.tripadvisor.tripadvisor',
    'net.skyscanner.android.main', 'com.google.earth', 'sinet.startup.inDriver', 'com.yandex.yango', 'com.citymapper.app.release',
    'com.google.android.apps.mapslite', 'com.huawei.maps.app',
  ]),
  ...P('compras', [
    'com.amazon.mShop.android.shopping', 'com.alibaba.aliexpresshd', 'com.zzkko', 'com.einnovation.temu', 'com.ebay.mobile', 'com.jumia.android',
    'com.glovo', 'com.ubercab.eats', 'com.mcdonalds.app', 'com.kfc.mobile', 'com.shein', 'com.alibaba.intl.android.apps.poseidon',
  ]),
  ...P('informacao', [
    'org.wikipedia', 'com.accuweather.android', 'com.google.android.googlequicksearchbox', 'com.weather.Weather', 'com.sec.android.daemonapp',
    'com.microsoft.bing', 'com.perplexity.app.android', 'com.quora.android',
  ]),
]);

/** Famílias de pacotes: o começo do pacote chega para saber a categoria. */
export const FAMILIAS: [string, CatId][] = [
  ['com.supercell.', 'jogos'], ['com.king.', 'jogos'], ['com.gameloft.', 'jogos'], ['com.ea.', 'jogos'], ['com.miniclip.', 'jogos'],
  ['com.outfit7.', 'jogos'], ['com.rovio.', 'jogos'], ['com.zynga.', 'jogos'], ['com.playrix.', 'jogos'], ['com.kabam.', 'jogos'],
  ['com.netmarble.', 'jogos'], ['com.ubisoft.', 'jogos'], ['com.tencent.tmgp', 'jogos'], ['com.mobile.legends', 'jogos'], ['com.garena.', 'jogos'],
  ['com.microsoft.office.', 'produtividade'], ['com.google.android.apps.docs', 'produtividade'], ['com.adobe.', 'criatividade'],
  ['com.facebook.', 'social'], ['com.amazon.mshop', 'compras'],
];

/**
 * Nomes (e palavras do pacote) dos serviços de Angola que não têm um pacote fixo conhecido: bancos, carteiras,
 * operadoras, entregas e transportes. Comparados sem acentos, por palavra inteira.
 */
export const NOMES: [string, CatId][] = [
  ['bai directo', 'produtividade'], ['bai', 'produtividade'], ['bfa', 'produtividade'], ['bfa net', 'produtividade'], ['bic', 'produtividade'],
  ['banco bic', 'produtividade'], ['multicaixa', 'produtividade'], ['multicaixa express', 'produtividade'], ['mcx express', 'produtividade'],
  ['emis', 'produtividade'], ['atlantico', 'produtividade'], ['millennium atlantico', 'produtividade'], ['bpc', 'produtividade'],
  ['banco sol', 'produtividade'], ['keve', 'produtividade'], ['bni', 'produtividade'], ['yetu', 'produtividade'], ['standard bank', 'produtividade'],
  ['unitel money', 'produtividade'], ['afrimoney', 'produtividade'], ['e-kwanza', 'produtividade'], ['ekwanza', 'produtividade'], ['paypay', 'produtividade'],
  ['unitel', 'utilidades'], ['my unitel', 'utilidades'], ['africell', 'utilidades'], ['movicel', 'utilidades'], ['ende', 'utilidades'], ['epal', 'utilidades'],
  ['yango', 'viagens'], ['heetch', 'viagens'], ['taag', 'viagens'], ['allo taxi', 'viagens'], ['kubinga', 'viagens'],
  ['tupuca', 'compras'], ['kero', 'compras'], ['shoprite', 'compras'], ['candando', 'compras'], ['jumia', 'compras'], ['olx', 'compras'], ['bolt food', 'compras'],
  ['dstv', 'entretenimento'], ['zap', 'entretenimento'], ['tpa', 'entretenimento'], ['jornal de angola', 'leitura'], ['novo jornal', 'leitura'],
  ['bolt', 'viagens'], ['uber', 'viagens'], ['uber eats', 'compras'], ['glovo', 'compras'],
];

/** Palavras no nome (peso 2) e no pacote (peso 1). As palavras curtas só contam inteiras. */
export const PALAVRAS: [CatId, string[]][] = [
  ['jogos', ['game', 'games', 'jogo', 'jogos', 'puzzle', 'chess', 'xadrez', 'solitaire', 'paciencia', 'sudoku', 'racing', 'arcade', 'casino', 'poker', 'ludo', 'dominoes', 'domino']],
  ['social', ['chat', 'messenger', 'messages', 'messaging', 'mensagens', 'sms', 'dialer', 'telefone', 'phone', 'contacts', 'contactos', 'contatos', 'social', 'call', 'chamadas', 'dating']],
  ['produtividade', ['mail', 'email', 'correio', 'calendar', 'calendario', 'agenda', 'notes', 'notas', 'office', 'docs', 'pdf', 'bank', 'banco', 'banking', 'money', 'pay', 'wallet', 'carteira', 'finance', 'financas', 'invest', 'tasks', 'tarefas', 'todo', 'drive', 'cloud', 'nuvem', 'crm', 'invoice', 'factura', 'facturacao', 'kwanza']],
  ['utilidades', ['settings', 'definicoes', 'configuracoes', 'calculator', 'calculadora', 'clock', 'relogio', 'alarm', 'alarme', 'files', 'ficheiros', 'arquivos', 'browser', 'navegador', 'vpn', 'antivirus', 'security', 'seguranca', 'launcher', 'keyboard', 'teclado', 'torch', 'flashlight', 'lanterna', 'cleaner', 'qr', 'scanner', 'backup', 'authenticator', 'recorder', 'gravador', 'compass', 'bussola', 'wifi', 'bluetooth', 'remote', 'translate', 'tradutor']],
  ['criatividade', ['camera', 'camara', 'photo', 'photos', 'foto', 'fotos', 'gallery', 'galeria', 'editor', 'design', 'draw', 'desenho', 'paint', 'pintura', 'studio', 'sketch', 'collage', 'filters']],
  ['entretenimento', ['video', 'videos', 'tv', 'movies', 'movie', 'filmes', 'series', 'stream', 'streaming', 'player', 'anime', 'cinema', 'shorts', 'live']],
  ['musica', ['music', 'musica', 'audio', 'radio', 'podcast', 'podcasts', 'sound', 'som', 'fm', 'mp3', 'songs', 'karaoke', 'equalizer', 'audiobooks']],
  ['leitura', ['news', 'noticias', 'jornal', 'reader', 'leitor', 'books', 'livros', 'ebook', 'magazine', 'revista', 'bible', 'biblia', 'comics', 'manga', 'novel']],
  ['saude', ['health', 'saude', 'fit', 'fitness', 'workout', 'treino', 'run', 'running', 'corrida', 'sport', 'sports', 'desporto', 'football', 'futebol', 'soccer', 'score', 'yoga', 'meditation', 'meditacao', 'diet', 'dieta', 'calorias', 'steps', 'passos', 'sleep', 'sono', 'pharmacy', 'farmacia', 'clinica', 'medico', 'hospital', 'judo', 'gym', 'ginasio', 'period']],
  ['educacao', ['learn', 'learning', 'aprender', 'school', 'escola', 'class', 'classroom', 'aula', 'aulas', 'course', 'courses', 'curso', 'cursos', 'study', 'estudo', 'academy', 'academia', 'university', 'universidade', 'language', 'idiomas', 'math', 'matematica', 'quiz', 'exam', 'exames', 'kids']],
  ['viagens', ['maps', 'mapas', 'map', 'navigation', 'navegacao', 'gps', 'taxi', 'ride', 'rides', 'travel', 'viagem', 'viagens', 'flight', 'flights', 'voo', 'voos', 'hotel', 'hotels', 'transit', 'transporte', 'bus', 'autocarro', 'airline', 'airlines', 'driver']],
  ['compras', ['shop', 'shopping', 'loja', 'market', 'mercado', 'supermercado', 'delivery', 'entrega', 'entregas', 'food', 'comida', 'restaurant', 'restaurante', 'pizza', 'burger', 'eats', 'pedidos', 'compras', 'mall', 'deals', 'promo']],
  ['informacao', ['weather', 'tempo', 'meteo', 'meteorologia', 'clima', 'wiki', 'wikipedia', 'dictionary', 'dicionario', 'encyclopedia', 'enciclopedia', 'search', 'pesquisa', 'assistant']],
];

/** Começos de pacote das apps do sistema (definições, serviços do fabricante): vão para Utilidades. */
export const SISTEMA = ['com.android.', 'com.google.android.', 'com.samsung.android.', 'com.sec.android.', 'com.huawei.', 'com.hihonor.', 'com.miui.', 'com.xiaomi.', 'com.oppo.', 'com.coloros.', 'com.oneplus.', 'com.motorola.', 'com.transsion.', 'com.vivo.'];

/** Pacote das versões autónomas das apps do FDAIE. */
export const PREFIXO_FDAIE = 'com.osam.nothing';

/* ---------------------------------------------------------------- categorizar */

export type AppParaCategoria = {
  /** Pacote Android (apps instaladas) ou null nas apps do FDAIE dentro do launcher. */
  package?: string | null;
  /** Id do módulo do FDAIE (apps do launcher). */
  moduleId?: string | null;
  label: string;
  /** ApplicationInfo.category, quando a app a declara (-1 ou ausente quando não declara). */
  android?: number | null;
  /** App do sistema (FLAG_SYSTEM): sem outra pista, vai para Utilidades. */
  sistema?: boolean;
};

export type Razao = 'pessoa' | 'fdaie' | 'lista' | 'android' | 'familia' | 'nome' | 'palavras' | 'sistema' | 'outras';

/** Palavras de um texto, sem acentos, partidas em tudo o que não é letra ou algarismo (e nas maiúsculas internas). */
export function palavras(s: string): string[] {
  const separado = String(s ?? '').replace(/([a-z])([A-Z])/g, '$1 $2');
  return fold(separado).split(/[^a-z0-9]+/).filter(Boolean);
}

/** A frase (uma ou mais palavras) aparece inteira, pela mesma ordem, na lista de palavras. */
function temFrase(ws: string[], frase: string[]): boolean {
  if (!frase.length || frase.length > ws.length) return false;
  for (let i = 0; i <= ws.length - frase.length; i++) {
    let ok = true;
    for (let j = 0; j < frase.length; j++) if (ws[i + j] !== frase[j]) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}

const PACOTES_MINUSCULAS = new Map(Object.entries(PACOTES).map(([k, v]) => [k.toLowerCase(), v]));
const NOMES_PARTIDOS = NOMES.map(([n, c]) => [palavras(n), c] as const).sort((a, b) => b[0].length - a[0].length);
const ORDEM = new Map(CATEGORIAS.map((c, i) => [c.id, i]));

/** Palavra do pacote que começa por uma palavra-chave comprida (weatherpro, gamehub) também conta. */
function contaNoPacote(tokens: string[], k: string): boolean {
  return tokens.some((t) => t === k || (k.length >= 5 && t.startsWith(k)));
}

/** Categoria automática (sem a escolha da pessoa) e a razão, para explicar e para testar. */
export function categoriaAutomatica(app: AppParaCategoria): { cat: CatId; razao: Razao } {
  const pkg = (app.package ?? '').trim();
  const pkgL = pkg.toLowerCase();
  if (app.moduleId || pkgL === PREFIXO_FDAIE || pkgL.startsWith(`${PREFIXO_FDAIE}.`)) return { cat: 'fdaie', razao: 'fdaie' };
  if (pkg && PACOTES[pkg]) return { cat: PACOTES[pkg], razao: 'lista' };
  const lower = PACOTES_MINUSCULAS.get(pkgL);
  if (lower) return { cat: lower, razao: 'lista' };
  const a = app.android;
  if (typeof a === 'number' && CATEGORIA_ANDROID[a]) return { cat: CATEGORIA_ANDROID[a], razao: 'android' };
  const fam = FAMILIAS.find(([p]) => pkgL.startsWith(p));
  if (fam) return { cat: fam[1], razao: 'familia' };
  const nome = palavras(app.label);
  const tokens = pkgL.split(/[^a-z0-9]+/).filter(Boolean);
  for (const [frase, cat] of NOMES_PARTIDOS) if (temFrase(nome, frase)) return { cat, razao: 'nome' };
  // Pacote: as palavras do meio (ao.co.bancobai.app dá "bancobai"), sem o domínio nem "android".
  const meio = tokens.filter((t, i) => i > 0 && !['android', 'app', 'apps', 'mobile', 'client'].includes(t));
  for (const [frase, cat] of NOMES_PARTIDOS) if (frase.length === 1 && frase[0].length >= 3 && meio.includes(frase[0])) return { cat, razao: 'nome' };
  let melhor: CatId | null = null;
  let pontos = 0;
  for (const [cat, ks] of PALAVRAS) {
    let p = 0;
    for (const k of ks) {
      if (nome.includes(k)) p += 2;
      else if (contaNoPacote(meio, k)) p += 1;
    }
    if (p > pontos || (p === pontos && p > 0 && melhor && ORDEM.get(cat)! < ORDEM.get(melhor)!)) { melhor = cat; pontos = p; }
  }
  if (melhor) return { cat: melhor, razao: 'palavras' };
  if (app.sistema || SISTEMA.some((s) => pkgL.startsWith(s))) return { cat: 'utilidades', razao: 'sistema' };
  return { cat: 'outras', razao: 'outras' };
}

/**
 * Categoria final: a escolha da pessoa, se a categoria ainda existir, senão a automática.
 * `chave` é a chave estável da app (chaveDe).
 */
export function categoriaDe(app: AppParaCategoria, mover: Record<string, CatId>, chave = chaveDe(app)): CatId {
  const m = mover[chave];
  if (eCategoria(m)) return m;
  return categoriaAutomatica(app).cat;
}

/** Chave estável para guardar a escolha: o pacote nas apps instaladas (sobrevive às actualizações), m:id nos módulos. */
export function chaveDe(app: Pick<AppParaCategoria, 'package' | 'moduleId'>): string {
  if (app.moduleId) return `m:${app.moduleId}`;
  return `p:${app.package ?? ''}`;
}

/**
 * Cache da categoria automática: a gaveta com 200 apps calcula cada app uma vez por pacote, nome e categoria
 * do Android. Instalar uma app só calcula essa.
 */
export class CacheCategorias {
  private m = new Map<string, CatId>();
  constructor(private limite = 2000) {}
  de(app: AppParaCategoria): CatId {
    const k = `${app.moduleId ?? ''}|${app.package ?? ''}|${app.label}|${app.android ?? ''}|${app.sistema ? 1 : 0}`;
    let c = this.m.get(k);
    if (c === undefined) {
      c = categoriaAutomatica(app).cat;
      if (this.m.size >= this.limite) this.m.clear();
      this.m.set(k, c);
    }
    return c;
  }
  get tamanho() { return this.m.size; }
}

/* ---------------------------------------------------------------- arrumação guardada */

export type ModoGaveta = 'categorias' | 'lista' | 'grelha';
export const MODOS: { id: ModoGaveta; nome: string; nota: string }[] = [
  { id: 'categorias', nome: 'Categorias', nota: 'Mosaicos por categoria, com Sugestões e Adicionadas recentemente no topo' },
  { id: 'lista', nome: 'Lista A a Z', nota: 'Todas as apps por ordem alfabética, com o índice de letras' },
  { id: 'grelha', nome: 'Grelha', nota: 'A grelha de ícones com pastas, separadores e ordem à escolha' },
];

export type Arrumacao = {
  modo: ModoGaveta;
  sugestoes: boolean;
  recentes: boolean;
  /** Escolhas da pessoa: chave da app (chaveDe) para a categoria. */
  mover: Record<string, CatId>;
  /** Nomes dados pela pessoa às categorias. */
  nomes: Partial<Record<CatId, string>>;
  /** Categorias escondidas (as apps continuam na lista A a Z e na pesquisa). */
  escondidas: CatId[];
  /** Ordem escolhida; null ordena pelo uso, como no iPhone. */
  ordem: CatId[] | null;
};

export const ARRUMACAO_ORIGEM: Arrumacao = { modo: 'categorias', sugestoes: true, recentes: true, mover: {}, nomes: {}, escondidas: [], ordem: null };

/** Lê uma arrumação guardada (ou estragada) e devolve uma válida. */
export function normalizarArrumacao(x: unknown): Arrumacao {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<Record<keyof Arrumacao, unknown>>;
  const modo = MODOS.some((m) => m.id === o.modo) ? (o.modo as ModoGaveta) : ARRUMACAO_ORIGEM.modo;
  const mover: Record<string, CatId> = {};
  if (o.mover && typeof o.mover === 'object') for (const [k, v] of Object.entries(o.mover as object)) if (typeof k === 'string' && k && eCategoria(v)) mover[k] = v;
  const nomes: Partial<Record<CatId, string>> = {};
  if (o.nomes && typeof o.nomes === 'object') {
    for (const [k, v] of Object.entries(o.nomes as object)) if (eCategoria(k) && typeof v === 'string' && v.trim()) nomes[k] = v.trim().slice(0, 30);
  }
  const escondidas = Array.isArray(o.escondidas) ? [...new Set((o.escondidas as unknown[]).filter(eCategoria))] : [];
  const ordem = Array.isArray(o.ordem) ? completarOrdem((o.ordem as unknown[]).filter(eCategoria)) : null;
  return {
    modo, mover, nomes, escondidas, ordem,
    sugestoes: typeof o.sugestoes === 'boolean' ? o.sugestoes : true,
    recentes: typeof o.recentes === 'boolean' ? o.recentes : true,
  };
}

/** Ordem sem repetidos e com todas as categorias (as que faltam vão para o fim, pela ordem de origem). */
export function completarOrdem(ordem: CatId[]): CatId[] {
  const vistas = new Set<CatId>();
  const out: CatId[] = [];
  for (const c of ordem) if (!vistas.has(c)) { vistas.add(c); out.push(c); }
  for (const c of CATEGORIAS) if (!vistas.has(c.id)) out.push(c.id);
  return out;
}

export const nomeDa = (id: CatId, a: Pick<Arrumacao, 'nomes'>) => a.nomes[id] ?? nomeOriginal(id);

/** Move uma categoria uma posição para cima (-1) ou para baixo (+1) na ordem escolhida. */
export function moverNaOrdem(ordem: CatId[], id: CatId, delta: -1 | 1): CatId[] {
  const o = completarOrdem(ordem);
  const i = o.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= o.length) return o;
  [o[i], o[j]] = [o[j], o[i]];
  return o;
}

/** Guarda a escolha "Mover para categoria"; escolher a categoria automática apaga a escolha. */
export function moverPara(a: Arrumacao, app: AppParaCategoria, cat: CatId): Arrumacao {
  const k = chaveDe(app);
  const mover = { ...a.mover };
  if (categoriaAutomatica(app).cat === cat) delete mover[k]; else mover[k] = cat;
  return { ...a, mover };
}

/* ---------------------------------------------------------------- mosaicos */

export type ItemBiblioteca = AppParaCategoria & { key: string };

export type Mosaico<T extends ItemBiblioteca> = {
  id: CatId | EspecialId;
  nome: string;
  especial: boolean;
  /** Apps do mosaico, pela ordem de uso (as mais usadas primeiro). */
  itens: T[];
};

export type EntradaBiblioteca<T extends ItemBiblioteca> = {
  itens: T[];
  arrumacao: Arrumacao;
  /** Aberturas por app (chaves de uso: "app:pacote" ou id do módulo). */
  uso: Record<string, number>;
  /** Previstas para agora, pela ordem (mesmas chaves de uso). */
  previstas: string[];
  /** Quando cada pacote foi instalado (ms); 0 ou ausente quando não se sabe. */
  instalada: Record<string, number>;
  agora: number;
  categoria: (it: T) => CatId;
  /** Quantas apps entram em Sugestões e em Adicionadas recentemente. */
  nSugestoes?: number;
  nRecentes?: number;
  /** Janela de Adicionadas recentemente, em dias. */
  diasRecentes?: number;
};

/** Chave de uso de uma app, a mesma de packages/core/usage.ts e learn.ts. */
export const chaveUso = (it: Pick<AppParaCategoria, 'package' | 'moduleId'>) => (it.moduleId ? it.moduleId : `app:${it.package ?? ''}`);

const porNome = (a: { label: string }, b: { label: string }) => fold(a.label).localeCompare(fold(b.label), 'pt');

/**
 * Mosaicos da gaveta por categorias, como a Biblioteca de apps do iPhone: Sugestões (previstas pela hora e
 * pelo uso, com as mais usadas a completar), Adicionadas recentemente (últimos 30 dias), depois as categorias
 * com apps, pela ordem escolhida ou pelo uso total. Categorias escondidas e vazias ficam de fora.
 */
export function montarBiblioteca<T extends ItemBiblioteca>(e: EntradaBiblioteca<T>): Mosaico<T>[] {
  const { itens, arrumacao: a, uso } = e;
  const usoDe = (it: T) => uso[chaveUso(it)] ?? 0;
  const ordenar = (xs: T[]) => [...xs].sort((x, y) => usoDe(y) - usoDe(x) || porNome(x, y));
  const out: Mosaico<T>[] = [];

  if (a.sugestoes) {
    const n = e.nSugestoes ?? 4;
    const porUso = new Map<string, T>();
    for (const it of itens) if (!porUso.has(chaveUso(it))) porUso.set(chaveUso(it), it);
    const esc: T[] = [];
    for (const id of e.previstas) { const it = porUso.get(id); if (it && !esc.includes(it)) esc.push(it); if (esc.length >= n) break; }
    if (esc.length < n) for (const it of ordenar(itens)) { if (esc.length >= n) break; if (usoDe(it) > 0 && !esc.includes(it)) esc.push(it); }
    if (esc.length) out.push({ id: 'sugestoes', nome: ESPECIAIS.sugestoes, especial: true, itens: esc });
  }

  if (a.recentes) {
    const janela = (e.diasRecentes ?? 30) * 86400000;
    const rec = itens
      .filter((it) => !!it.package && (e.instalada[it.package!] ?? 0) > 0 && e.agora - e.instalada[it.package!] <= janela && e.instalada[it.package!] <= e.agora + 60000)
      .sort((x, y) => e.instalada[y.package!] - e.instalada[x.package!] || porNome(x, y));
    const vistos = new Set<string>();
    const unicos = rec.filter((it) => (vistos.has(it.package!) ? false : (vistos.add(it.package!), true))).slice(0, e.nRecentes ?? 8);
    if (unicos.length) out.push({ id: 'recentes', nome: ESPECIAIS.recentes, especial: true, itens: unicos });
  }

  const grupos = new Map<CatId, T[]>();
  for (const it of itens) {
    const c = e.categoria(it);
    const g = grupos.get(c);
    if (g) g.push(it); else grupos.set(c, [it]);
  }
  const esc = new Set(a.escondidas);
  const total = (c: CatId) => (grupos.get(c) ?? []).reduce((s, it) => s + usoDe(it), 0);
  let ids = [...grupos.keys()].filter((c) => !esc.has(c));
  if (a.ordem) {
    const pos = new Map(completarOrdem(a.ordem).map((c, i) => [c, i]));
    ids.sort((x, y) => pos.get(x)! - pos.get(y)!);
  } else {
    // Pelo uso, como no iPhone; Outras fica sempre no fim e, sem uso, vale a ordem de origem.
    ids.sort((x, y) => (x === 'outras' ? 1 : 0) - (y === 'outras' ? 1 : 0) || total(y) - total(x) || ORDEM.get(x)! - ORDEM.get(y)!);
  }
  ids = ids.filter((c) => (grupos.get(c) ?? []).length > 0);
  for (const c of ids) out.push({ id: c, nome: nomeDa(c, a), especial: false, itens: ordenar(grupos.get(c)!) });
  return out;
}

/**
 * Peças de um mosaico: até três ícones grandes que abrem a app e um grupo de ícones pequenos que abre a
 * categoria inteira. Com quatro apps ou menos (e nos mosaicos especiais) são quatro ícones grandes.
 */
export function pecasDoMosaico<T>(itens: T[], especial: boolean): { grandes: T[]; pequenos: T[]; resto: number } {
  if (especial || itens.length <= 4) return { grandes: itens.slice(0, 4), pequenos: [], resto: 0 };
  const pequenos = itens.slice(3, 7);
  return { grandes: itens.slice(0, 3), pequenos, resto: Math.max(0, itens.length - 3) };
}

/** Partir em linhas de n (a grelha dos mosaicos tem duas colunas no telefone). */
export function emLinhas<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  const k = Math.max(1, Math.floor(n));
  for (let i = 0; i < xs.length; i += k) out.push(xs.slice(i, i + k));
  return out;
}

/** Texto para o TalkBack de um mosaico. */
export function descreverMosaico(nome: string, n: number): string {
  return `${nome}, ${n === 1 ? '1 app' : `${n} apps`}`;
}

import { chat, useLlm } from '@nothing/core/llm';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { registerModule, type ScreenProps } from '@nothing/core/registry';
import { getText } from '@nothing/core/http';
import { load, save } from '@nothing/core/storage';
import { useResource } from '@nothing/core/useResource';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Attribution, Button, Card, Chip, Chips, Dot, EmptyState, Loading, Row, Screen, SearchField, SectionTitle, SourceNote, T, tap } from '@nothing/ui/componentes';
import { useExternalApp } from '@nothing/services/ExternalAppSheet';
import snapshot from './snapshot.json';
import { SEM_FILTROS, alternarGuardada, chaveApi, guardadas, passa as passaFiltros, procurarApis } from './logic';
import './tools';

// Catálogo completo do repositório public-apis/public-apis (licença MIT).
// A app traz um instantâneo para funcionar sem rede e actualiza-o a partir do GitHub uma vez por dia.
const README = 'https://raw.githubusercontent.com/public-apis/public-apis/master/README.md';

export type Api = { cat: string; name: string; url: string; desc: string; auth: string; https: boolean; cors: string };
type Catalog = { categories: string[]; apis: Api[]; at?: string };

const fromSnapshot = (): Catalog => ({
  categories: snapshot.categories,
  apis: (snapshot.apis as any[]).map(([c, name, url, desc, auth, https, cors]) => ({ cat: snapshot.categories[c], name, url, desc, auth, https, cors })),
});

/** Lê as tabelas do README (secção "Index" até "License"), como o script de geração do instantâneo. */
export function parseReadme(md: string): Catalog {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.trim() === '## Index');
  const categories: string[] = [];
  const apis: Api[] = [];
  let cat = '';
  for (const l of lines.slice(Math.max(0, start))) {
    if (l.startsWith('## License')) break;
    if (l.startsWith('### ')) { cat = l.slice(4).trim(); categories.push(cat); continue; }
    const m = l.match(/^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|(.*)$/);
    if (!m || !cat || !m[2].startsWith('http')) continue;
    const cells = m[3].trim().replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length < 4) continue;
    const auth = cells[1].replace(/`/g, '');
    apis.push({ cat, name: m[1].trim(), url: m[2].trim(), desc: cells[0], auth: auth.toLowerCase() === 'no' ? '' : auth, https: cells[2].toLowerCase() === 'yes', cors: cells[3].toLowerCase() });
  }
  if (apis.length < 500) throw new Error('Catálogo incompleto na resposta.');
  return { categories, apis, at: new Date().toISOString() };
}

let memo: Catalog | null = null;
async function getCatalog(): Promise<Catalog> {
  if (memo) return memo;
  const stored = await load<Catalog | null>('catalog:v1', null);
  if (stored?.at && Date.now() - new Date(stored.at).getTime() < 86400000) return (memo = stored);
  try {
    const fresh = parseReadme(await getText(README, 20000));
    save('catalog:v1', fresh);
    return (memo = fresh);
  } catch (e) {
    // Sem rede ou resposta estranha: o catálogo guardado, mesmo com mais de um dia, é mais recente do que o instantâneo.
    if (stored?.apis?.length) return (memo = stored);
    throw e;
  }
}

const PT: Record<string, string> = {
  Animals: 'Animais', Anime: 'Anime', 'Anti-Malware': 'Antimalware', 'Art & Design': 'Arte e design', 'Authentication & Authorization': 'Autenticação',
  Blockchain: 'Blockchain', Books: 'Livros', Business: 'Negócios', Calendar: 'Calendário', 'Cloud Storage & File Sharing': 'Armazenamento na nuvem',
  'Continuous Integration': 'Integração contínua', Cryptocurrency: 'Criptomoedas', 'Currency Exchange': 'Câmbio', 'Data Validation': 'Validação de dados',
  Development: 'Desenvolvimento', Dictionaries: 'Dicionários', 'Documents & Productivity': 'Documentos e produtividade', Email: 'Correio electrónico',
  Entertainment: 'Entretenimento', Environment: 'Ambiente', Events: 'Eventos', Finance: 'Finanças', 'Food & Drink': 'Comida e bebida',
  'Games & Comics': 'Jogos e banda desenhada', Geocoding: 'Geocodificação', Government: 'Governo', Health: 'Saúde', Jobs: 'Emprego',
  'Machine Learning': 'Aprendizagem automática', Music: 'Música', News: 'Notícias', 'Open Data': 'Dados abertos', 'Open Source Projects': 'Projectos de código aberto',
  Patent: 'Patentes', Personality: 'Personalidade', Phone: 'Telefone', Photography: 'Fotografia', Programming: 'Programação', 'Science & Math': 'Ciência e matemática',
  Security: 'Segurança', Shopping: 'Compras', Social: 'Redes sociais', 'Sports & Fitness': 'Desporto e fitness', 'Test Data': 'Dados de teste',
  'Text Analysis': 'Análise de texto', Tracking: 'Encomendas', Transportation: 'Transportes', 'URL Shorteners': 'Encurtadores de ligações', Vehicle: 'Veículos',
  Video: 'Vídeo', Weather: 'Tempo',
};
const ptName = (c: string) => PT[c] ?? c;

// APIs do catálogo que o NOTHING já usa, com o módulo onde aparecem.
const USED: Record<string, string> = {
  'Radio Browser': 'music', Jamendo: 'music', 'Archive.org': 'streaming', TVMaze: 'streaming', Wger: 'workout', Gutendex: 'reading',
  'Open Library': 'reading', Wikipedia: 'reading', 'Bible-api': 'bible', Nominatim: 'maps', 'Open-Meteo': 'maps', 'Spaceflight News': 'news',
  GNews: 'news', 'Zen Quotes': 'motivation',
};

type Filters = { free: boolean; https: boolean; cors: boolean };
const pass = passaFiltros;

/** APIs guardadas pela pessoa (chaves categoria|nome), partilhadas pelos ecrãs. */
let guardadasMem: string[] = [];
const ouvintesG = new Set<(l: string[]) => void>();
let guardadasProntas: Promise<void> | null = null;
function useGuardadas(): [string[], (k: string) => void] {
  const [l, setL] = useState(guardadasMem);
  React.useEffect(() => {
    ouvintesG.add(setL);
    if (!guardadasProntas) guardadasProntas = load<string[]>('catalog:guardadas', []).then((v) => { guardadasMem = Array.isArray(v) ? v : []; ouvintesG.forEach((f) => f(guardadasMem)); });
    else setL(guardadasMem);
    return () => { ouvintesG.delete(setL); };
  }, []);
  const alternar = (k: string) => { guardadasMem = alternarGuardada(guardadasMem, k); save('catalog:guardadas', guardadasMem); ouvintesG.forEach((f) => f(guardadasMem)); };
  return [l, alternar];
}

function useCatalog() {
  return useResource({ load: getCatalog, offline: fromSnapshot });
}

function CatalogHome() {
  const { go } = useNav();
  const { theme } = useTheme();
  const r = useCatalog();
  const [q, setQ] = useRouteState('q', '');
  const [f, setF] = useRouteState<Filters>('filters', { free: false, https: false, cors: false });
  const list = r.data?.apis ?? [];
  const n = q.trim();
  const matches = useMemo(() => (n.length >= 2 ? procurarApis(list, n, f) : []), [n, f, list]);
  const [chaves] = useGuardadas();
  const minhas = useMemo(() => guardadas(list, chaves), [list, chaves]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    list.forEach((a) => { if (pass(a, f)) c[a.cat] = (c[a.cat] ?? 0) + 1; });
    return c;
  }, [f, list]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <Screen title="Catálogo de APIs">
      {r.status === 'loading' && <Loading label="A abrir o catálogo" />}
      {r.data && (
        <>
          <Card tone="invert">
            <Dot size={40} color={theme.accent}>{total}</Dot>
            <T size={14} style={{ color: theme.onInvert, opacity: 0.8 }}>{`APIs públicas em ${r.data.categories.length} categorias`}</T>
          </Card>
          <SourceNote source={r.source} />
          <SearchField placeholder="Procurar API pelo nome ou descrição" value={q} onChangeText={setQ} onSubmit={setQ} />
          <Chips>
            <Chip label="Sem chave" active={f.free} onPress={() => setF({ ...f, free: !f.free })} />
            <Chip label="HTTPS" active={f.https} onPress={() => setF({ ...f, https: !f.https })} />
            <Chip label="Funciona no navegador" active={f.cors} onPress={() => setF({ ...f, cors: !f.cors })} />
          </Chips>
          {n.length >= 2 ? (
            <>
              <SectionTitle>{`${matches.length} resultados`}</SectionTitle>
              {matches.length === 0
                ? <EmptyState title="Nenhuma API encontrada" hint="Experimente outra palavra, em inglês, ou retire os filtros." />
                : matches.map((a) => <ApiRow key={a.cat + a.name + a.url} a={a} />)}
            </>
          ) : total === 0 ? (
            <EmptyState title="Nenhuma API com estes filtros" hint="Retire um dos filtros para ver mais." />
          ) : (
            <>
              {minhas.length > 0 && (
                <>
                  <SectionTitle>{`Guardadas, ${minhas.length}`}</SectionTitle>
                  {minhas.slice(0, 8).map((a) => <ApiRow key={`g${chaveApi(a)}`} a={a} />)}
                  <SectionTitle>Categorias</SectionTitle>
                </>
              )}
              {r.data.categories.filter((c) => counts[c]).map((c) => (
                <Row key={c} title={ptName(c)} subtitle={`${counts[c]} APIs`} onPress={() => go('catalog', 'category', { cat: c, filters: f })} />
              ))}
            </>
          )}
        </>
      )}
      <Attribution>Fonte: repositório public-apis/public-apis no GitHub, licença MIT. Descrições no original em inglês. Confirme a licença e os limites de cada API na documentação oficial antes de a usar.</Attribution>
    </Screen>
  );
}

function ApiRow({ a }: { a: Api }) {
  const { go } = useNav();
  const { theme } = useTheme();
  return (
    <Row title={a.name} subtitle={`${ptName(a.cat)}${a.auth ? `, pede ${a.auth === 'apiKey' ? 'chave' : a.auth}` : ', sem chave'}`} onPress={() => go('catalog', 'api', { api: a })}
      right={USED[a.name] ? <T size={12} weight="700" style={{ color: theme.accent }}>No FDAIE</T> : undefined} />
  );
}

function CategoryScreen({ params }: ScreenProps) {
  const r = useCatalog();
  const cat = typeof params.cat === 'string' ? params.cat : '';
  const f: Filters = params.filters ?? { free: false, https: false, cors: false };
  const [q, setQ] = useRouteState('q', '');
  const all = useMemo(() => (r.data?.apis ?? []).filter((a) => a.cat === cat && pass(a, f)), [r.data, cat, f]);
  const n = q.trim();
  const list = n ? procurarApis(all, n, SEM_FILTROS, all.length) : all;
  return (
    <Screen title={cat ? ptName(cat) : 'Categoria'}>
      {r.status === 'loading' && <Loading />}
      {r.data && (
        <>
          {all.length > 8 && <SearchField placeholder="Filtrar nesta categoria" value={q} onChangeText={setQ} onSubmit={setQ} />}
          {list.length === 0
            ? <EmptyState title={n ? 'Nenhuma API encontrada' : 'Categoria vazia'} hint={n ? 'Experimente outra palavra. Os nomes das APIs estão na língua original.' : 'Com os filtros escolhidos não há APIs nesta categoria.'} />
            : list.map((a) => <ApiRow key={a.name + a.url} a={a} />)}
        </>
      )}
    </Screen>
  );
}

/** A descrição vem do catálogo em inglês: mostra-se traduzida pelo modelo do telefone quando existe, ou marcada como original. */
function ApiDescription({ text }: { text: string }) {
  const llm = useLlm();
  const [pt, setPt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (pt) return <T size={17}>{pt}</T>;
  return (
    <View style={{ gap: 8 }}>
      <T size={12} muted>Descrição original, em inglês</T>
      <T size={16} muted>{text}</T>
      {llm.status === 'ready' && (
        <Button kind="ghost" label={busy ? 'A traduzir' : 'Traduzir para português'} disabled={busy} onPress={async () => {
          setBusy(true);
          try { setPt((await chat([{ role: 'system', content: 'Traduz para português de Portugal. Responde só com a tradução.' }, { role: 'user', content: text }])).trim()); } catch {} finally { setBusy(false); }
        }} />
      )}
    </View>
  );
}

function ApiScreen({ params }: ScreenProps) {
  const a = params.api as Api | undefined;
  const { go } = useNav();
  const openExternal = useExternalApp();
  const [chaves, alternar] = useGuardadas();
  if (!a || !a.name) return <Screen title="API"><EmptyState title="API indisponível" hint="Volte ao catálogo e escolha a API de novo." /></Screen>;
  const facts: [string, string][] = [
    ['Categoria', ptName(a.cat)],
    ['Autenticação', a.auth ? (a.auth === 'apiKey' ? 'Chave de acesso' : a.auth) : 'Não precisa'],
    ['HTTPS', a.https ? 'Sim' : 'Não'],
    ['No navegador (CORS)', a.cors === 'yes' ? 'Sim' : a.cors === 'no' ? 'Não' : 'Desconhecido'],
  ];
  return (
    <Screen title={a.name}>
      <ApiDescription text={a.desc} />
      <Card>
        <View style={{ gap: 8 }}>
          {facts.map(([k, v]) => (
            <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <T size={14} muted>{k}</T><T size={14} weight="600">{v}</T>
            </View>
          ))}
        </View>
      </Card>
      {USED[a.name] && <Button kind="accent" label="Abrir no FDAIE" onPress={() => go(USED[a.name])} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label={chaves.includes(chaveApi(a)) ? 'Retirar das guardadas' : 'Guardar'} onPress={() => { tap('select'); alternar(chaveApi(a)); }} style={{ flex: 1 }} />
        <Button label="Documentação" onPress={() => openExternal({ appId: 'none', webUrl: a.url })} style={{ flex: 1 }} />
      </View>
      <T size={13} muted>A licença, os termos e os limites gratuitos estão na documentação de cada fornecedor e podem mudar.</T>
    </Screen>
  );
}

function CatalogCard() {
  const { go } = useNav();
  const r = useCatalog();
  return (
    <Card onPress={() => go('catalog')} accessibilityLabel="Abrir o catálogo de APIs">
      <T size={12} muted weight="600">Catálogo de APIs</T>
      <Dot size={26} style={{ marginTop: 4 }}>{r.data ? `${r.data.apis.length} APIs` : 'A abrir'}</Dot>
      <T size={13} muted>{r.data ? `${r.data.apis.filter((a) => !a.auth).length} sem chave, em ${r.data.categories.length} categorias` : ''}</T>
    </Card>
  );
}

registerModule({
  id: 'catalog',
  en: { title: "APIs", tagline: "The whole public-apis catalogue, with search and saved items" },
  hidden: true,
  title: 'APIs',
  glyph: 'X',
  tagline: 'Todo o catálogo public-apis, com pesquisa e guardadas',
  order: 10,
  screens: { index: CatalogHome, category: CategoryScreen, api: ApiScreen },
  HomeCard: CatalogCard,
  search: async (q) => {
    const c = memo ?? fromSnapshot();
    return procurarApis(c.apis, q, SEM_FILTROS, 5).map((a) => ({ id: `api-${a.cat}-${a.name}`, moduleId: 'catalog', title: a.name, subtitle: `${ptName(a.cat)}${a.auth ? '' : ', sem chave'}`, screen: 'api', params: { api: a } }));
  },
  sources: [{ name: 'public-apis/public-apis', url: 'https://github.com/public-apis/public-apis', licence: 'MIT; instantâneo na app, actualização diária a partir do GitHub' }],
});

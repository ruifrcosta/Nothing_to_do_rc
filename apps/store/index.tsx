import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { registerModule, getModules, type ScreenProps } from '@nothing/core/registry';
import { useNav, useRouteState } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { openInside } from '@nothing/core/openInside';
import { HairIcon } from '@nothing/ui/icons';
import { Button, Card, Dot, DotArt, EmptyState, ErrorState, Screen, SearchField, SectionTitle, T } from '@nothing/ui/kit';
import { Group, Line } from '@nothing/services/productivity/shared';
import { OriginalText } from '@nothing/services/net/translateUi';
import {
  REPOS, androidVersion, antiLabel, antiText, categoryCounts, categoryLabel, featured, formatDate, formatSize, htmlToText, inCategory,
  installMessage, isPortuguese, licenceLabel, newest, norm, recentlyUpdated, search, statusOf, updatesFor, visible,
  type RepoId, type StoreApp, type StoreDetails,
} from './logic';
import {
  canConfirmInstall, cancelInstall, catalogNow, confirmInstall, iconUrl, loadCatalog, loadDetails, openApp, openInstallPermission, refreshInstalled, setStorePrefs, startInstall,
  storeAvailable, uninstallApp, useCatalog, useInstallState, useInstalled, useStorePrefs, type Catalog,
} from './data';
import { NothingAppsSection } from './nothingAppsUi';
import { ModuleIconSettings, PanelHandleSettings } from './moduleIcons';
import './tools';

const PAGE = 40;

// ---------- peças

function AppIconImage({ app, size = 48 }: { app: StoreApp; size?: number }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  const uri = iconUrl(app);
  if (!uri || failed) return <View style={{ width: size, height: size, borderRadius: size * 0.28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}><DotArt seed={app.p} size={size * 0.7} dots={5} /></View>;
  return <Image source={{ uri }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: theme.card }} accessibilityIgnoresInvertColors />;
}

/** Subtítulo em português: o resumo se estiver em português, senão categoria e tamanho. */
function subtitleOf(a: StoreApp) {
  if (a.s && isPortuguese(a.sl)) return a.s;
  const cat = a.c.length ? categoryLabel(a.c[0]) : 'App';
  return `${cat}, ${formatSize(a.z)}`;
}

function StatusTag({ app }: { app: StoreApp }) {
  const { theme } = useTheme();
  const installed = useInstalled();
  const alternatives = catalogNow()?.alternatives.get(app.p) ?? [app];
  const st = statusOf(alternatives, installed[app.p]);
  if (st.kind === 'update') return <T size={13} weight="700" style={{ color: theme.accent }}>Actualizar</T>;
  if (st.kind === 'installed' || st.kind === 'newer' || st.kind === 'other-signer') return <T size={13} muted weight="600">Instalada</T>;
  return null;
}

function AppList({ apps, limit }: { apps: StoreApp[]; limit?: number }) {
  const { go } = useNav();
  const [shown, setShown] = useState(limit ?? PAGE);
  const list = apps.slice(0, shown);
  return (
    <>
      <Group>
        {list.map((a, i) => (
          <Line key={`${a.repo}:${a.p}`} last={i === list.length - 1} title={a.n} subtitle={subtitleOf(a)}
            left={<AppIconImage app={a} size={44} />} right={<StatusTag app={a} />}
            onPress={() => go('store', 'app', { pkg: a.p })} />
        ))}
      </Group>
      {!limit && apps.length > shown && <Button kind="ghost" label={`Mostrar mais (${apps.length - shown})`} onPress={() => setShown(shown + PAGE)} style={{ alignSelf: 'center' }} />}
    </>
  );
}

function fmtBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** Estado da lista: indisponível, a descarregar, erro. Devolve null quando o catálogo está pronto. */
function CatalogGate({ children }: { children: (c: Catalog) => React.ReactNode }) {
  const s = useCatalog();
  if (s.status === 'unavailable') {
    return <EmptyState title="A Store precisa da app Android" hint="A lista de apps e a instalação usam o instalador do Android. Abra o NOTHING instalado no telefone." />;
  }
  if (s.status === 'loading') {
    return (
      <Card>
        <T weight="700">A preparar a lista de apps</T>
        <T size={13} muted style={{ marginTop: 6 }}>
          {s.apps > 0 ? `${s.apps} apps lidas, ${fmtBytes(s.bytes)} recebidos.` : s.bytes > 0 ? `${fmtBytes(s.bytes)} recebidos.` : 'A ligar ao F-Droid.'}
        </T>
        <T size={13} muted style={{ marginTop: 6 }}>Da primeira vez demora um pouco: o índice tem milhares de apps. Depois actualiza uma vez por dia.</T>
      </Card>
    );
  }
  if (s.status === 'error') return <ErrorState message={s.message} onRetry={() => loadCatalog(true)} />;
  return <>{children(s.catalog)}{!!s.error && <T size={13} muted>{s.error}</T>}</>;
}

function useVisible(c: Catalog | null) {
  const prefs = useStorePrefs();
  return useMemo(() => (c ? visible(c.apps, prefs) : []), [c, prefs]);
}

// ---------- início

function StoreHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useCatalog();
  const c = s.status === 'ready' ? s.catalog : null;
  const apps = useVisible(c);
  const installed = useInstalled();
  const [q, setQ] = useState('');
  useEffect(() => { if (c) refreshInstalled(); }, [c]);
  const updates = useMemo(() => (c ? updatesFor(c.apps, c.alternatives, installed) : []), [c, installed]);
  const top = useMemo(() => featured(apps, 8), [apps]);
  const fresh = useMemo(() => newest(apps, 6), [apps]);
  const updated = useMemo(() => recentlyUpdated(apps, 6, new Set(fresh.map((a) => a.p))), [apps, fresh]);
  const cats = useMemo(() => categoryCounts(apps), [apps]);
  const own = getModules().filter((m) => m.id !== 'store');
  const refreshing = s.status === 'ready' && s.refreshing;

  return (
    <Screen title="Store" subtitle="Apps livres e as apps do NOTHING" onRefresh={() => loadCatalog(true)} refreshing={refreshing}
      right={<Button kind="ghost" label="Definições" onPress={() => go('store', 'definicoes')} />}>
      <Card tone="invert">
        <Dot size={34} color={theme.onInvert}>{c ? String(apps.length) : 'STORE'}</Dot>
        <T size={14} style={{ color: theme.onInvert, opacity: 0.75, marginTop: 6 }}>
          {c ? `apps para este telefone, de ${c.repos.map((r) => REPOS.find((x) => x.id === r)?.name).join(' e ')}. Instaladas pelo instalador do Android, com o ficheiro verificado.` : 'Apps de software livre do F-Droid, instaladas pelo instalador do Android.'}
        </T>
      </Card>
      <SearchField placeholder="Procurar apps" value={q} onChangeText={setQ} onSubmit={(v) => { if (v.trim()) go('store', 'pesquisa', { q: v.trim() }); }} />

      {updates.length > 0 && (
        <Group>
          <Line last title={updates.length === 1 ? '1 actualização disponível' : `${updates.length} actualizações disponíveis`} subtitle={updates.slice(0, 3).map((u) => u.app.n).join(', ')}
            right={<T size={13} weight="700" style={{ color: theme.accent }}>Ver</T>} onPress={() => go('store', 'actualizacoes')} />
        </Group>
      )}

      <SectionTitle action={<Button kind="ghost" label="Ícones" onPress={() => go('store', 'nothing')} />}>Apps NOTHING</SectionTitle>
      <Group>
        {own.slice(0, 5).map((m, i, arr) => (
          <Line key={m.id} last={i === arr.length - 1} title={m.title} subtitle={m.tagline}
            left={<HairIcon id={m.id} size={28} color={theme.ink} accent={theme.accent} autoPlay={false} />}
            right={<T size={13} weight="600" style={{ color: theme.accent }}>Abrir</T>} onPress={() => go(m.id)} />
        ))}
      </Group>
      <Button kind="ghost" label={`Todas as apps NOTHING (${own.length})`} onPress={() => go('store', 'nothing')} style={{ alignSelf: 'flex-start' }} />
      <NothingAppsSection />

      <CatalogGate>
        {() => (
          <>
            {top.length > 0 && (<><SectionTitle>Em destaque</SectionTitle><AppList apps={top} limit={8} /></>)}
            {fresh.length > 0 && (<><SectionTitle action={<Button kind="ghost" label="Ver todas" onPress={() => go('store', 'lista', { kind: 'novas' })} />}>Novas</SectionTitle><AppList apps={fresh} limit={6} /></>)}
            {updated.length > 0 && (<><SectionTitle action={<Button kind="ghost" label="Ver todas" onPress={() => go('store', 'lista', { kind: 'actualizadas' })} />}>Actualizadas</SectionTitle><AppList apps={updated} limit={6} /></>)}
            {cats.length > 0 && (
              <>
                <SectionTitle>Categorias</SectionTitle>
                <Group>
                  {cats.map((k, i) => (
                    <Line key={k.key} last={i === cats.length - 1} title={k.label} right={<T size={13} muted>{String(k.count)}</T>} onPress={() => go('store', 'lista', { kind: 'categoria', label: k.label })} />
                  ))}
                </Group>
              </>
            )}
            <T size={12} muted>As apps vêm de repositórios públicos de software livre. O NOTHING confirma o SHA-256 de cada ficheiro antes de o entregar ao Android, e o Android verifica a assinatura nas actualizações.</T>
          </>
        )}
      </CatalogGate>
    </Screen>
  );
}

// ---------- listas

function StoreList({ params }: ScreenProps) {
  const s = useCatalog();
  const c = s.status === 'ready' ? s.catalog : null;
  const apps = useVisible(c);
  const kind = String(params.kind ?? 'novas');
  const label = String(params.label ?? '');
  const list = useMemo(() => {
    if (kind === 'categoria') return [...apps.filter((a) => inCategory(a, label))].sort((x, y) => y.u - x.u);
    if (kind === 'actualizadas') return recentlyUpdated(apps, 200);
    return newest(apps, 200);
  }, [apps, kind, label]);
  const title = kind === 'categoria' ? label : kind === 'actualizadas' ? 'Actualizadas' : 'Novas';
  return (
    <Screen title={title} subtitle={c ? `${list.length} apps` : undefined} onRefresh={() => loadCatalog(true)}>
      <CatalogGate>{() => (list.length ? <AppList apps={list} /> : <EmptyState title="Sem apps nesta lista" hint="Experimente outra categoria ou mostre também as apps que não correm neste telefone, nas Definições da Store." />)}</CatalogGate>
    </Screen>
  );
}

function StoreSearch({ params }: ScreenProps) {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useCatalog();
  const c = s.status === 'ready' ? s.catalog : null;
  const apps = useVisible(c);
  const [q, setQ] = useRouteState('q', String(params.q ?? ''));
  const [text, setText] = useState(q);
  const results = useMemo(() => search(apps, q), [apps, q]);
  const own = useMemo(() => {
    const n = norm(q);
    return n ? getModules().filter((m) => norm(`${m.title} ${m.tagline}`).includes(n)) : [];
  }, [q]);
  return (
    <Screen title="Pesquisar">
      <SearchField placeholder="Nome, função ou categoria" value={text} onChangeText={setText} onSubmit={(v) => setQ(v.trim())} />
      {own.length > 0 && (
        <>
          <SectionTitle>Apps NOTHING</SectionTitle>
          <Group>
            {own.map((m, i) => (
              <Line key={m.id} last={i === own.length - 1} title={m.title} subtitle={m.tagline}
                left={<HairIcon id={m.id} size={28} color={theme.ink} accent={theme.accent} autoPlay={false} />} onPress={() => go(m.id)} />
            ))}
          </Group>
        </>
      )}
      <CatalogGate>
        {() => (!q ? <EmptyState title="O que procura?" hint="Escreva o nome de uma app ou o que ela faz, por exemplo mapas, notas ou podcasts. Os nomes das apps estão como os autores os escreveram." />
          : results.length ? (<><SectionTitle>{`${results.length} resultados`}</SectionTitle><AppList apps={results} /></>)
            : <EmptyState title="Nenhuma app encontrada" hint="Muitas descrições estão em inglês: experimente também a palavra em inglês, por exemplo maps, notes ou music." />)}
      </CatalogGate>
    </Screen>
  );
}

// ---------- página de uma app

function InstallArea({ app }: { app: StoreApp }) {
  const { theme } = useTheme();
  const installed = useInstalled();
  const job = useInstallState(app.p);
  const alternatives = catalogNow()?.alternatives.get(app.p) ?? [app];
  const st = statusOf(alternatives, installed[app.p]);
  const mine = job.pkg === app.p;
  const busy = mine && ['downloading', 'verifying', 'installing', 'confirm'].includes(job.state);
  const target = st.kind === 'update' ? st.entry : app;

  const run = () => {
    const r = startInstall(target);
    if (r === 'permission') {
      Alert.alert('Autorizar instalações', 'Para instalar apps, o Android pede que autorize o NOTHING em Instalar apps desconhecidas. Depois volte e toque em Instalar outra vez.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Abrir definição', onPress: openInstallPermission },
      ]);
    } else if (r === 'busy') {
      Alert.alert('Outra instalação em curso', 'Espere que a instalação actual termine e tente de novo.');
    } else if (r === 'unavailable') {
      Alert.alert('Instalação indisponível', 'Esta versão do NOTHING ainda não instala apps. Actualize o NOTHING.');
    }
  };
  const remove = () => {
    Alert.alert(`Desinstalar ${app.n}?`, 'O Android pede a confirmação. Os dados desta app são apagados.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Desinstalar', style: 'destructive', onPress: () => { uninstallApp(app.p); } },
    ]);
  };

  return (
    <View style={{ gap: 10 }}>
      {busy ? (
        <View style={{ gap: 8 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(4, job.state === 'downloading' ? job.progress : 100)}%`, height: 6, backgroundColor: theme.accent }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T size={14} muted>{installMessage(job.state, job.error)}{job.state === 'downloading' && job.progress >= 0 ? `, ${job.progress}%` : ''}</T>
            {job.state === 'downloading' && <Button kind="ghost" label="Cancelar" onPress={cancelInstall} />}
            {job.state === 'confirm' && canConfirmInstall() && <Button kind="accent" label="Confirmar instalação" onPress={() => { confirmInstall(); }} />}
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {st.kind === 'not-installed' && <Button kind="accent" label={`Instalar, ${formatSize(app.z)}`} onPress={run} disabled={!app.ok} />}
          {st.kind === 'update' && <Button kind="accent" label={`Actualizar para ${st.to}`} onPress={run} />}
          {st.kind !== 'not-installed' && <Button label="Abrir" onPress={() => { if (!openApp(app.p)) Alert.alert('Não abriu', 'Esta app não tem ecrã para abrir.'); }} />}
          {st.kind !== 'not-installed' && <Button kind="ghost" label="Desinstalar" onPress={remove} />}
        </View>
      )}
      {mine && ['error', 'permission', 'done'].includes(job.state) && <T size={13} muted>{installMessage(job.state, job.error)}</T>}
      {st.kind === 'other-signer' && <T size={13} muted>{`Instalada a versão ${st.version}, de outra fonte (assinatura diferente). Para actualizar por aqui, desinstale primeiro essa versão.`}</T>}
      {st.kind === 'newer' && <T size={13} muted>{`Instalada a versão ${st.version}, mais recente do que a do repositório.`}</T>}
      {!app.ok && <T size={13} muted>{`Esta versão não corre neste telefone: precisa do Android ${androidVersion(app.m)} ou superior, ou de outro tipo de processador.`}</T>}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ minWidth: '45%', flexGrow: 1, gap: 2 }}>
      <T size={12} muted>{label}</T>
      <T size={15} weight="600" numberOfLines={2}>{value}</T>
    </View>
  );
}

function StoreAppPage({ params }: ScreenProps) {
  const { theme } = useTheme();
  const s = useCatalog();
  const c = s.status === 'ready' ? s.catalog : null;
  const pkg = String(params.pkg ?? '');
  const app = c?.apps.find((a) => a.p === pkg) ?? null;
  const [details, setDetails] = useState<StoreDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(true);
  useEffect(() => {
    let live = true;
    setLoadingDetails(true);
    if (app) loadDetails(app).then((d) => { if (live) { setDetails(d); setLoadingDetails(false); } });
    return () => { live = false; };
  }, [app]);
  useEffect(() => { if (app) refreshInstalled(); }, [app]);

  if (!app) {
    return (
      <Screen title="App">
        <CatalogGate>{() => <EmptyState title="App não encontrada" hint="Pode ter saído do repositório. Actualize a lista e tente de novo." action={{ label: 'Actualizar lista', onPress: () => loadCatalog(true) }} />}</CatalogGate>
      </Screen>
    );
  }
  const alternatives = c?.alternatives.get(app.p) ?? [app];
  const repoName = (r: RepoId) => REPOS.find((x) => x.id === r)?.name ?? r;
  const text = htmlToText(details?.d ?? '');
  const english = !!text && !isPortuguese(details?.dl ?? '');
  const summary = app.s && !isPortuguese(app.sl) ? `${app.s}\n\n` : '';
  const shots = (details?.sh ?? []).map((n) => ({ n, uri: `${REPOS.find((r) => r.id === app.repo)?.base ?? ''}${n.startsWith('/') ? n : `/${n}`}` }));

  return (
    <Screen title={app.n} subtitle={details?.au || repoName(app.repo)}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <AppIconImage app={app} size={72} />
        <View style={{ flex: 1, gap: 4 }}>
          <Dot size={26} numberOfLines={2}>{app.n}</Dot>
          {!!app.s && isPortuguese(app.sl) && <T size={14} muted numberOfLines={3}>{app.s}</T>}
          <T size={13} muted>{`Do repositório ${repoName(app.repo)}${alternatives.length > 1 ? `, também em ${alternatives.slice(1).map((a) => repoName(a.repo)).join(' e ')}` : ''}`}</T>
        </View>
      </View>

      <InstallArea app={app} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
        <Fact label="Versão" value={app.v || String(app.vc)} />
        <Fact label="Tamanho" value={formatSize(app.z)} />
        <Fact label="Licença" value={licenceLabel(app.l)} />
        <Fact label="Actualizada" value={formatDate(app.u) || 'Sem data'} />
        <Fact label="Android" value={`${androidVersion(app.m)} ou superior`} />
        <Fact label="Categoria" value={app.c.length ? [...new Set(app.c.map(categoryLabel))].join(', ') : 'Outras'} />
      </View>

      {app.x.length > 0 && (
        <>
          <SectionTitle>Antes de instalar</SectionTitle>
          <Group>
            {app.x.map((k, i) => <Line key={k} last={i === app.x.length - 1} title={antiLabel(k)} subtitle={antiText(k)} left={<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />} />)}
          </Group>
          <T size={12} muted>Avisos do próprio repositório, mostrados como vêm.</T>
        </>
      )}

      {shots.length > 0 && (
        <>
          <SectionTitle>Capturas de ecrã</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {shots.map((sh) => <Image key={sh.n} source={{ uri: sh.uri }} resizeMode="cover" style={{ width: 150, height: 300, borderRadius: 18, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} accessibilityLabel={`Captura de ecrã de ${app.n}`} />)}
          </ScrollView>
        </>
      )}

      <SectionTitle>Descrição</SectionTitle>
      {loadingDetails ? <T size={14} muted>A ler a descrição</T>
        : !text && !summary ? <T size={14} muted>O repositório não tem descrição para esta app.</T>
          : english || summary ? <OriginalText text={`${summary}${text}`.trim()} cacheKey={`store:${app.p}:${app.vc}`} noun="Descrição" lines={10} />
            : <T size={16} style={{ lineHeight: 26 }} selectable>{text}</T>}
      {!!details?.wn && isPortuguese(details.dl) && (<><SectionTitle>Novidades desta versão</SectionTitle><T size={15} style={{ lineHeight: 24 }}>{htmlToText(details.wn)}</T></>)}

      {(details?.src || details?.w) && (
        <>
          <SectionTitle>Ligações</SectionTitle>
          <Group>
            {[details?.w ? { k: 'w', t: 'Página do projecto', u: details.w } : null, details?.src ? { k: 's', t: 'Código-fonte', u: details.src } : null, details?.it ? { k: 'i', t: 'Problemas e sugestões', u: details.it } : null]
              .filter((x): x is { k: string; t: string; u: string } => !!x && /^https:\/\//.test(x.u))
              .map((x, i, arr) => <Line key={x.k} last={i === arr.length - 1} title={x.t} subtitle={x.u.replace(/^https:\/\//, '')} onPress={() => { if (!openInside(x.u, { title: app.n })) Alert.alert('Não abriu', 'A página não abriu. Tente de novo.'); }} />)}
          </Group>
        </>
      )}
      <T size={12} muted>{`Pacote ${app.p}. SHA-256 ${app.h.slice(0, 16)}...`}</T>
    </Screen>
  );
}

// ---------- actualizações

function StoreUpdates() {
  const s = useCatalog();
  const c = s.status === 'ready' ? s.catalog : null;
  const installed = useInstalled();
  const [checking, setChecking] = useState(false);
  const check = async () => { setChecking(true); await loadCatalog(true); await refreshInstalled(); setChecking(false); };
  useEffect(() => { if (c) refreshInstalled(); }, [c]);
  const updates = useMemo(() => (c ? updatesFor(c.apps, c.alternatives, installed) : []), [c, installed]);
  return (
    <Screen title="Actualizações" onRefresh={check} refreshing={checking}>
      <CatalogGate>
        {() => (updates.length ? (
          <>
            <T size={13} muted>Só aparecem apps instaladas com a mesma assinatura do repositório. Toque numa app para a actualizar.</T>
            <AppList apps={updates.map((u) => u.app)} />
          </>
        ) : <EmptyState title="Tudo actualizado" hint="As apps instaladas a partir do F-Droid e do IzzyOnDroid estão na versão mais recente." action={{ label: 'Verificar de novo', onPress: check }} />)}
      </CatalogGate>
    </Screen>
  );
}

// ---------- apps NOTHING

function NothingApps() {
  const { theme } = useTheme();
  const { go } = useNav();
  const own = getModules().filter((m) => m.id !== 'store');
  return (
    <Screen title="Apps NOTHING" subtitle={`${own.length} apps, já instaladas`}>
      <ModuleIconSettings />
      <SectionTitle>Abrir</SectionTitle>
      <Group>
        {own.map((m, i) => (
          <Line key={m.id} last={i === own.length - 1} title={m.title} subtitle={m.tagline}
            left={<HairIcon id={m.id} size={28} color={theme.ink} accent={theme.accent} autoPlay={false} />}
            right={<T size={13} weight="600" style={{ color: theme.accent }}>Abrir</T>} onPress={() => go(m.id)} />
        ))}
      </Group>
    </Screen>
  );
}

// ---------- definições

function StoreSettings() {
  const { theme } = useTheme();
  const prefs = useStorePrefs();
  const s = useCatalog();
  const toggleRepo = (id: RepoId, on: boolean) => {
    const next = on ? [...new Set([...prefs.repos, id])] : prefs.repos.filter((r) => r !== id);
    if (!next.length) return;
    setStorePrefs({ repos: REPOS.map((r) => r.id).filter((r) => next.includes(r)) }).then(() => loadCatalog());
  };
  const sw = (value: boolean, onChange: (v: boolean) => void, label: string) => (
    <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.card} accessibilityLabel={label} />
  );
  return (
    <Screen title="Definições da Store">
      <SectionTitle>Repositórios</SectionTitle>
      <Group>
        {REPOS.map((r, i) => (
          <Line key={r.id} last={i === REPOS.length - 1} title={r.name} subtitle={r.note}
            onPress={() => toggleRepo(r.id, !prefs.repos.includes(r.id))}
            right={sw(prefs.repos.includes(r.id), (v) => toggleRepo(r.id, v), `Repositório ${r.name}`)} />
        ))}
      </Group>
      <T size={12} muted>Só repositórios públicos de software livre. A lista actualiza uma vez por dia; puxe para baixo no início da Store para actualizar já.</T>

      <SectionTitle>O que mostrar</SectionTitle>
      <Group>
        <Line title="Apps que não correm neste telefone" subtitle="Versões para outro Android ou outro processador" onPress={() => setStorePrefs({ showIncompatible: !prefs.showIncompatible })}
          right={sw(prefs.showIncompatible, (v) => setStorePrefs({ showIncompatible: v }), 'Mostrar apps incompatíveis')} />
        <Line last title="Esconder conteúdo para adultos" subtitle="Apps assinaladas pelo repositório" onPress={() => setStorePrefs({ hideAdult: !prefs.hideAdult })}
          right={sw(prefs.hideAdult, (v) => setStorePrefs({ hideAdult: v }), 'Esconder conteúdo para adultos')} />
      </Group>

      <ModuleIconSettings compact />
      <PanelHandleSettings />

      <SectionTitle>Lista de apps</SectionTitle>
      <T size={13} muted>{s.status === 'ready' ? `${s.catalog.apps.length} apps no total. Actualizada em ${formatDate(s.catalog.updatedAt)}.` : storeAvailable() ? 'A lista ainda não foi descarregada.' : 'Disponível na app Android.'}</T>
      {storeAvailable() && <Button kind="ghost" label="Actualizar agora" onPress={() => loadCatalog(true)} style={{ alignSelf: 'flex-start' }} />}
    </Screen>
  );
}

registerModule({
  id: 'store',
  title: 'Store',
  glyph: 'S',
  tagline: 'Apps livres do F-Droid e as apps do NOTHING',
  order: 19,
  screens: { index: StoreHome, lista: StoreList, pesquisa: StoreSearch, app: StoreAppPage, actualizacoes: StoreUpdates, nothing: NothingApps, definicoes: StoreSettings },
  search: async (q) => {
    const c = catalogNow();
    if (!c) return [];
    return search(c.apps.filter((a) => a.ok), q, 5).map((a) => ({ id: `store:${a.p}`, moduleId: 'store', title: a.n, subtitle: `Store, ${subtitleOf(a)}`, screen: 'app', params: { pkg: a.p } }));
  },
  sources: [
    { name: 'F-Droid, índice do repositório principal', url: 'https://f-droid.org/repo/index-v2.json', licence: 'Metadados públicos; cada app tem a sua licença livre' },
    { name: 'IzzyOnDroid (opcional)', url: 'https://apt.izzysoft.de/fdroid/', licence: 'Metadados públicos; apps de licença livre' },
  ],
});

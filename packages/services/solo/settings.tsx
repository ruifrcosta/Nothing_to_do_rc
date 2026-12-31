import React, { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { Ponto } from '@nothing/native';
import { useTheme, type ThemePref } from '@nothing/core/theme';
import { TemaGaleria } from '../temas/ui';
import { CANAL, SOLO } from '@nothing/core/solo';
import { getModule } from '@nothing/core/registry';
import { getJson } from '@nothing/core/http';
import { openInside } from '@nothing/core/openInside';
import { clearErrorLog, getErrorLog, type ErrorEntry } from '@nothing/core/errors';
import { getConsent, onConsent, setConsent, type Consent } from '@nothing/core/telemetry';
import { Button, Card, Chip, Chips, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { RELEASES_URL, codeOf, latestNothingApps, type NothingRelease } from '../net/releases';
import { NOTHING_RELEASES } from './launcherOnly';
import { SetupStatusSection } from '../setup/ui';

const THEMES: { id: ThemePref; label: string }[] = [
  { id: 'system', label: 'Do sistema' },
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Escuro' },
];
/** Letras incluídas nos temas (assets/fonts, com o texto de cada licença). */
const FONT_SOURCES = [
  { name: 'Doto', url: 'https://github.com/google/fonts/tree/main/ofl/doto', licence: 'SIL Open Font License 1.1' },
  { name: 'Space Grotesk', url: 'https://github.com/floriankarsten/space-grotesk', licence: 'SIL Open Font License 1.1' },
  { name: 'Outfit', url: 'https://github.com/Outfitio/Outfit-Fonts', licence: 'SIL Open Font License 1.1' },
  { name: 'IBM Plex Sans', url: 'https://github.com/IBM/plex', licence: 'SIL Open Font License 1.1' },
  { name: 'JetBrains Mono', url: 'https://github.com/JetBrains/JetBrainsMono', licence: 'SIL Open Font License 1.1' },
];
const STORE_PKG = 'com.osam.nothing.store';
const LAUNCHER_PKG = 'com.osam.nothingapp';

type Update =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'current'; at: number }
  | { state: 'available'; rel: NothingRelease }
  | { state: 'error'; message: string };

const appVersion = () => String(Constants.expoConfig?.version ?? '0.0.0');
const appName = () => String(Constants.expoConfig?.name ?? 'NOTHING');
const appPackage = () => String(Constants.expoConfig?.android?.package ?? (SOLO ? `com.osam.nothing.${SOLO.app}` : LAUNCHER_PKG));
const openPkg = (pkg: string) => { try { return !!Ponto?.openApp?.(pkg); } catch { return false; } };

/** Procura a última versão desta app nos lançamentos do GitHub (mesma regra e SHA-256 que a NOTHING Store). */
export async function findUpdate(app: string, installedVersion: string): Promise<NothingRelease | null> {
  const list = latestNothingApps(await getJson<any[]>(RELEASES_URL, { ttlMs: 0, retries: 1 }));
  const rel = list.find((r) => r.app === app);
  return rel && rel.code > codeOf(installedVersion) ? rel : null;
}

function AppearanceSection() {
  const { pref, setPref, tema } = useTheme();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <SectionTitle>Aspecto</SectionTitle>
      <T size={14} muted>{`Tema activo: ${tema.nome}. Para ficar igual ao launcher, abra Temas no launcher, toque no tema, Partilhar o código, e cole-o aqui em Criar um tema, Colar um código.`}</T>
      <Chips>{THEMES.map((t) => <Chip key={t.id} label={t.label} active={pref === t.id} onPress={() => setPref(t.id)} />)}</Chips>
      <TemaGaleria onMsg={setMsg} />
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

function UpdatesSection() {
  const [u, setU] = useState<Update>({ state: 'idle' });
  const app = SOLO?.app ?? null;
  const check = useCallback(async () => {
    if (!app) return;
    setU({ state: 'checking' });
    try {
      const rel = await findUpdate(app, appVersion());
      setU(rel ? { state: 'available', rel } : { state: 'current', at: Date.now() });
    } catch {
      setU({ state: 'error', message: 'Não foi possível ler os lançamentos. Verifique a ligação à Internet e tente de novo.' });
    }
  }, [app]);
  if (CANAL === 'play') {
    return (
      <>
        <SectionTitle>Actualizações</SectionTitle>
        <Card><T size={14} muted>Esta versão é actualizada pela Play Store.</T></Card>
      </>
    );
  }
  return (
    <>
      <SectionTitle>Actualizações</SectionTitle>
      <Card style={{ gap: 12 }}>
        <T size={14}>Versão instalada: {appVersion()}</T>
        {u.state === 'current' && <T size={14} muted>Tem a versão mais recente.</T>}
        {u.state === 'error' && <T size={14} muted>{u.message}</T>}
        {u.state === 'available' && (
          <View style={{ gap: 8 }}>
            <T size={14} weight="600">Nova versão {u.rel.version}</T>
            {!!u.rel.notes && <T size={13} muted>{u.rel.notes}</T>}
            <T size={12} muted selectable>SHA-256 publicado pelo GitHub: {u.rel.sha256}</T>
            <T size={12} muted>O Android só aceita a actualização se vier assinada com a mesma chave desta app.</T>
            <Button kind="accent" label="Descarregar a actualização" onPress={() => { Linking.openURL(u.rel.url).catch(() => openInside(NOTHING_RELEASES, { title: 'Lançamentos' })); }} />
            <Button kind="ghost" label="Actualizar pela NOTHING Store" onPress={() => { if (!openPkg(STORE_PKG) && !openPkg(LAUNCHER_PKG)) openInside(NOTHING_RELEASES, { title: 'Lançamentos' }); }} />
          </View>
        )}
        <Button kind={u.state === 'available' ? 'ghost' : 'solid'} label={u.state === 'checking' ? 'A procurar' : 'Procurar actualizações'} disabled={u.state === 'checking'} onPress={check} />
      </Card>
    </>
  );
}

function PrivacySection() {
  const [consent, setC] = useState<Consent>(null);
  const [log, setLog] = useState<ErrorEntry[]>([]);
  useEffect(() => {
    getConsent().then(setC).catch(() => {});
    getErrorLog().then(setLog).catch(() => {});
    return onConsent(setC);
  }, []);
  return (
    <>
      <SectionTitle>Privacidade</SectionTitle>
      <Card style={{ gap: 12 }}>
        <T size={14} muted>Sem anúncios. Os relatórios de erros só saem do telefone com a sua autorização.</T>
        <T weight="600">Relatórios de erros</T>
        <T size={13} muted>Com autorização, os erros e as medidas de desempenho seguem sem dados pessoais, para serem corrigidos.</T>
        <Chips>
          <Chip label="Enviar" active={consent === 'sim'} onPress={() => { setConsent('sim').catch(() => {}); }} />
          <Chip label="Não enviar" active={consent !== 'sim'} onPress={() => { setConsent('nao').catch(() => {}); }} />
        </Chips>
        <T weight="600">Erros registados</T>
        {log.length === 0 ? <T size={13} muted>Sem erros registados.</T> : (
          <View style={{ gap: 8 }}>
            {log.slice(0, 5).map((e) => (
              <T key={`${e.at}-${e.message}`} size={12} muted numberOfLines={2} selectable>{new Date(e.at).toLocaleString('pt-PT')}: {e.message}</T>
            ))}
            <Button kind="ghost" label="Apagar o registo de erros" onPress={() => { clearErrorLog().then(() => setLog([])).catch(() => {}); }} />
          </View>
        )}
      </Card>
    </>
  );
}

function AboutSection() {
  const modules = (SOLO?.modules ?? []).map((id) => getModule(id)).filter((m): m is NonNullable<typeof m> => !!m);
  const sources = modules.flatMap((m) => m.sources ?? []);
  const seen = new Set<string>();
  const unique = sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
  return (
    <>
      <SectionTitle>Sobre</SectionTitle>
      <Card style={{ gap: 8 }}>
        <T weight="600">{appName()}</T>
        <T size={13} muted>Versão {appVersion()}, pacote {appPackage()}</T>
        <T size={13} muted>App do NOTHING que funciona sozinha, sem o ecrã inicial do NOTHING. Código aberto, licença MIT.</T>
      </Card>
      <SectionTitle>Fontes e licenças</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {unique.map((s) => <Row key={s.url} title={s.name} subtitle={s.licence} onPress={() => { openInside(s.url, { title: s.name }); }} />)}
        {FONT_SOURCES.map((s) => <Row key={s.url} title={`Letra ${s.name}`} subtitle={s.licence} onPress={() => { openInside(s.url, { title: s.name }); }} />)}
        <Row title="Código do NOTHING" subtitle="MIT, github.com/ruifrcosta/Nothing_to_do_rc" onPress={() => { openInside('https://github.com/ruifrcosta/Nothing_to_do_rc', { title: 'NOTHING' }); }} />
      </Card>
    </>
  );
}

/** Definições de uma app autónoma: autorizações, aspecto, actualizações desta app, privacidade e licenças. */
export function SoloSettings() {
  return (
    <Screen title="Definições" subtitle={appName()}>
      {/* Só aparece nas apps que precisam de autorizações do Android (packages/services/setup/logic.ts, APP_NEEDS). */}
      <SetupStatusSection />
      <AppearanceSection />
      <UpdatesSection />
      <PrivacySection />
      <AboutSection />
    </Screen>
  );
}

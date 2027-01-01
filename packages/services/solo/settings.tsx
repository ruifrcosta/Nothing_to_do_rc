import React, { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { Ponto } from '@nothing/native';
import { useTheme, type ThemePref } from '@nothing/core/theme';
import { TemaGaleria } from '../temas/ui';
import { CANAL, SOLO } from '@nothing/core/solo';
import { getModule } from '@nothing/core/registry';
import { openInside } from '@nothing/core/openInside';
import { clearErrorLog, getErrorLog, type ErrorEntry } from '@nothing/core/errors';
import { getConsent, onConsent, setConsent, type Consent } from '@nothing/core/telemetry';
import { Button, Card, Chip, Chips, LanguageSection, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { codeOf, type NothingRelease } from '../net/releases';
import { loadNothingApps } from '../net/releasesRede';
import { NOTHING_RELEASES } from './launcherOnly';
import { SetupStatusSection } from '../setup/ui';
import { tSolo } from './i18n';
import { formatDateTime } from '@nothing/core/i18n';

const THEMES: { id: ThemePref; readonly label: string }[] = [
  { id: 'system', get label() { return tSolo('tema.sistema'); } },
  { id: 'light', get label() { return tSolo('tema.claro'); } },
  { id: 'dark', get label() { return tSolo('tema.escuro'); } },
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
  const list = await loadNothingApps(0);
  const rel = list.find((r) => r.app === app);
  return rel && rel.code > codeOf(installedVersion) ? rel : null;
}

function AppearanceSection() {
  const { pref, setPref, tema } = useTheme();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <SectionTitle>{tSolo('settings.aspecto')}</SectionTitle>
      <T size={14} muted>{tSolo('settings.tema_activo_ficar_igual', { nome: tema.nome })}</T>
      <Chips>{THEMES.map((t) => <Chip key={t.id} label={t.label} active={pref === t.id} onPress={() => setPref(t.id)} />)}</Chips>
      <TemaGaleria onMsg={setMsg} />
      {msg && <T size={13} muted>{msg}</T>}
      <LanguageSection />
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
      setU({ state: 'error', message: tSolo('settings.erro_lancamentos') });
    }
  }, [app]);
  if (CANAL === 'play') {
    return (
      <>
        <SectionTitle>{tSolo('settings.actualizacoes')}</SectionTitle>
        <Card><T size={14} muted>{tSolo('settings.esta_versao_actualizada_pela')}</T></Card>
      </>
    );
  }
  return (
    <>
      <SectionTitle>{tSolo('settings.actualizacoes')}</SectionTitle>
      <Card style={{ gap: 12 }}>
        <T size={14}>{tSolo('settings.versao_instalada', { v: appVersion() })}</T>
        {u.state === 'current' && <T size={14} muted>{tSolo('settings.tem_versao_mais_recente')}</T>}
        {u.state === 'error' && <T size={14} muted>{u.message}</T>}
        {u.state === 'available' && (
          <View style={{ gap: 8 }}>
            <T size={14} weight="600">{tSolo('settings.nova_versao', { version: u.rel.version })}</T>
            {!!u.rel.notes && <T size={13} muted>{u.rel.notes}</T>}
            <T size={12} muted selectable>{tSolo('settings.sha_256_publicado_pelo', { sha256: u.rel.sha256 })}</T>
            <T size={12} muted>{tSolo('settings.android_so_aceita_actualizacao')}</T>
            <Button kind="accent" label={tSolo('settings.descarregar_actualizacao')} onPress={() => { Linking.openURL(u.rel.url).catch(() => openInside(NOTHING_RELEASES, { title: 'Lançamentos' })); }} />
            <Button kind="ghost" label={tSolo('settings.actualizar_pela_nothing_store')} onPress={() => { if (!openPkg(STORE_PKG) && !openPkg(LAUNCHER_PKG)) openInside(NOTHING_RELEASES, { title: 'Lançamentos' }); }} />
          </View>
        )}
        <Button kind={u.state === 'available' ? 'ghost' : 'solid'} label={u.state === 'checking' ? tSolo('settings.procurar') : tSolo('settings.procurar_actualizacoes')} disabled={u.state === 'checking'} onPress={check} />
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
      <SectionTitle>{tSolo('settings.privacidade')}</SectionTitle>
      <Card style={{ gap: 12 }}>
        <T size={14} muted>{tSolo('settings.sem_anuncios_relatorios_erros')}</T>
        <T weight="600">{tSolo('settings.relatorios_erros')}</T>
        <T size={13} muted>{tSolo('settings.autorizacao_erros_medidas_desempenho')}</T>
        <Chips>
          <Chip label={tSolo('settings.enviar')} active={consent === 'sim'} onPress={() => { setConsent('sim').catch(() => {}); }} />
          <Chip label={tSolo('settings.nao_enviar')} active={consent !== 'sim'} onPress={() => { setConsent('nao').catch(() => {}); }} />
        </Chips>
        <T weight="600">{tSolo('settings.erros_registados')}</T>
        {log.length === 0 ? <T size={13} muted>{tSolo('settings.sem_erros_registados')}</T> : (
          <View style={{ gap: 8 }}>
            {log.slice(0, 5).map((e) => (
              <T key={`${e.at}-${e.message}`} size={12} muted numberOfLines={2} selectable>{formatDateTime(e.at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}: {e.message}</T>
            ))}
            <Button kind="ghost" label={tSolo('settings.apagar_registo_erros')} onPress={() => { clearErrorLog().then(() => setLog([])).catch(() => {}); }} />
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
      <SectionTitle>{tSolo('settings.sobre')}</SectionTitle>
      <Card style={{ gap: 8 }}>
        <T weight="600">{appName()}</T>
        <T size={13} muted>{tSolo('settings.versao_pacote', { v: appVersion(), v2: appPackage() })}</T>
        <T size={13} muted>{tSolo('settings.app_nothing_funciona_sozinha')}</T>
      </Card>
      <SectionTitle>{tSolo('settings.fontes_licencas')}</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {unique.map((s) => <Row key={s.url} title={s.name} subtitle={s.licence} onPress={() => { openInside(s.url, { title: s.name }); }} />)}
        {FONT_SOURCES.map((s) => <Row key={s.url} title={tSolo('settings.letra', { sName: s.name })} subtitle={s.licence} onPress={() => { openInside(s.url, { title: s.name }); }} />)}
        <Row title={tSolo('settings.codigo_nothing')} subtitle={tSolo('settings.mit_github_ruifrcosta_nothing')} onPress={() => { openInside('https://github.com/ruifrcosta/Nothing_to_do_rc', { title: 'NOTHING' }); }} />
      </Card>
    </>
  );
}

/** Definições de uma app autónoma: autorizações, aspecto, actualizações desta app, privacidade e licenças. */
export function SoloSettings() {
  return (
    <Screen title={tSolo('settings.definicoes')} subtitle={appName()}>
      {/* Só aparece nas apps que precisam de autorizações do Android (packages/services/setup/logic.ts, APP_NEEDS). */}
      <SetupStatusSection />
      <AppearanceSection />
      <UpdatesSection />
      <PrivacySection />
      <AboutSection />
    </Screen>
  );
}

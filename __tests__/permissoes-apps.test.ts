// Permissões das apps autónomas (plugins/permissoes.js, plugins/withSolo.js).
// A parte "prebuild" corre o `expo prebuild` verdadeiro numa cópia do repositório (nunca na árvore de trabalho) e lê o
// AndroidManifest.xml gerado: é esse ficheiro, com as entradas tools:node="remove", que o Gradle junta ao manifesto do
// módulo nativo. Assim o teste verifica o resultado real e não um manifesto inventado.
/* eslint-disable @typescript-eslint/no-var-requires */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, execSync } from 'child_process';

const ROOT = path.join(__dirname, '..');
const { GRUPOS, MODULOS, LAUNCHER, BASE, PREFIXO_SAUDE, geridas, planoDaApp } = require('../plugins/permissoes');
const { APP_NEEDS, runtimePermissions, NO_FACTS } = require('@nothing/services/setup/logic');

const A = (n: string) => `android.permission.${n}`;
const apps = fs.readdirSync(path.join(ROOT, 'apps')).filter((a) => fs.existsSync(path.join(ROOT, 'apps', a, 'package.json')));
const modulosDe = (app: string): string[] => JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', app, 'package.json'), 'utf8')).nothing?.modulos ?? [];

type Perm = { name: string; remove: boolean };
function permsOf(xml: string): Perm[] {
  return [...xml.matchAll(/<uses-permission\b([^>]*)\/?>/g)].map((m) => ({
    name: /android:name="([^"]+)"/.exec(m[1])![1],
    remove: /tools:node="remove"/.test(m[1]),
  }));
}
const kept = (ps: Perm[]) => new Set(ps.filter((p) => !p.remove).map((p) => p.name));
const removed = (ps: Perm[]) => new Set(ps.filter((p) => p.remove).map((p) => p.name));

describe('mapa de permissões por módulo', () => {
  test('cada permissão do manifesto do módulo nativo está classificada (grupo, só launcher ou base)', () => {
    const xml = fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/AndroidManifest.xml'), 'utf8');
    const conhecidas = new Set<string>([...geridas(), ...BASE]);
    const soltas = permsOf(xml).map((p) => p.name).filter((n) => !conhecidas.has(n));
    expect(soltas).toEqual([]);
  });

  test('as permissões do Health Connect do mapa são as do módulo nativo', () => {
    const xml = fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/AndroidManifest.xml'), 'utf8');
    const nativo = permsOf(xml).map((p) => p.name).filter((n) => n.startsWith(PREFIXO_SAUDE)).sort();
    expect([...GRUPOS.saude_connect.permissoes].sort()).toEqual(nativo);
  });

  test('cada módulo do mapa existe numa app e cada grupo tem razão', () => {
    const todos = new Set(apps.flatMap(modulosDe));
    for (const m of Object.keys(MODULOS)) expect(todos.has(m)).toBe(true);
    for (const [nome, g] of Object.entries<any>(GRUPOS)) {
      expect(g.motivo.length).toBeGreaterThan(20);
      expect(g.permissoes.length).toBeGreaterThan(0);
      for (const gs of Object.values<string[]>(MODULOS)) for (const x of gs) expect(GRUPOS[x]).toBeDefined();
      expect(nome).toMatch(/^[a-z_]+$/);
    }
  });

  test('nenhuma permissão base é gerida', () => {
    const g = geridas();
    for (const p of BASE) expect(g.has(p)).toBe(false);
  });

  test('os passos da configuração de cada app têm as autorizações no manifesto', () => {
    // instalar_apps: a Store autónoma não instala sozinha (decisão anterior, docs/auditoria); o passo não aparece
    // porque o Android não a declara (installDeclared falso). notificacoes: POST_NOTIFICATIONS é base.
    const facts = { ...NO_FACTS, android: true, sdk: 34, hasGms: true };
    const PASSO_PARA_GRUPO: Record<string, string> = { alarmes: 'alarmes_exactos', bateria: 'bateria', ecra_completo: 'relogio', vpn: 'adblock', saude_connect: 'saude_connect' };
    for (const [app, passos] of Object.entries<string[]>(APP_NEEDS)) {
      const plano = planoDaApp(modulosDe(app));
      const manter = new Set(plano.manter);
      for (const passo of passos) {
        if (passo === 'instalar_apps' || passo === 'notificacoes') continue;
        if (PASSO_PARA_GRUPO[passo]) { expect({ app, passo, ok: plano.grupos.includes(PASSO_PARA_GRUPO[passo]) }).toEqual({ app, passo, ok: true }); continue; }
        for (const p of runtimePermissions(passo, facts)) {
          if (BASE.includes(p)) continue;
          expect({ app, passo, p, ok: manter.has(p) }).toEqual({ app, passo, p, ok: true });
        }
      }
    }
  });

  test('por app: Saúde com Health Connect, Conversas com microfone e Bluetooth, Bíblia sem nada gerido', () => {
    const saude = planoDaApp(modulosDe('saude'));
    expect(saude.manter).toEqual(expect.arrayContaining([A('health.READ_STEPS'), A('ACTIVITY_RECOGNITION'), A('CAMERA'), A('READ_CALENDAR'), A('SCHEDULE_EXACT_ALARM')]));
    expect(saude.retirar).toEqual(expect.arrayContaining([A('RECORD_AUDIO'), A('BLUETOOTH_SCAN'), A('ACCESS_FINE_LOCATION')]));
    const chat = planoDaApp(modulosDe('chat'));
    expect(chat.manter).toEqual(expect.arrayContaining([A('RECORD_AUDIO'), A('BLUETOOTH_SCAN'), A('NEARBY_WIFI_DEVICES'), A('CAMERA'), A('ACCESS_FINE_LOCATION')]));
    expect(chat.retirar).toEqual(expect.arrayContaining([A('health.READ_STEPS'), A('READ_CALENDAR'), A('SCHEDULE_EXACT_ALARM')]));
    expect(planoDaApp(modulosDe('biblia')).manter).toEqual([]);
    expect(planoDaApp(modulosDe('academia')).manter).toEqual([A('RECORD_AUDIO')]);
    // RECORD_AUDIO é do launcher, mas fica onde um módulo o pede.
    expect(LAUNCHER).toContain(A('RECORD_AUDIO'));
  });
});

describe('microfone (H3)', () => {
  test('app.json não bloqueia o RECORD_AUDIO pelo expo-image-picker', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    const picker = cfg.expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-image-picker');
    // false faz o plugin escrever tools:node="remove" para o RECORD_AUDIO em todas as compilações.
    expect(picker[1].microphonePermission).not.toBe(false);
    expect(typeof picker[1].microphonePermission).toBe('string');
  });
});

// expo prebuild numa cópia: cerca de 3 s por app.
describe('prebuild verdadeiro (AndroidManifest.xml gerado)', () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fdaie-prebuild-'));
  const copia = (nome: string) => {
    const dir = path.join(work, nome);
    fs.mkdirSync(dir);
    execSync(`tar --exclude=./node_modules --exclude=./android --exclude=./ios --exclude=./.git -cf - . | tar -xf - -C "${dir}"`, { cwd: ROOT, stdio: 'pipe' });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'));
    return dir;
  };
  const prebuild = (app: string | null): Perm[] => {
    const dir = copia(app ?? 'launcher');
    const env: NodeJS.ProcessEnv = { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1' };
    delete env.NOTHING_APP;
    delete env.NOTHING_CANAL;
    if (app) env.NOTHING_APP = app;
    execFileSync(path.join(ROOT, 'node_modules/.bin/expo'), ['prebuild', '--platform', 'android', '--no-install'], { cwd: dir, env, stdio: 'pipe' });
    return permsOf(fs.readFileSync(path.join(dir, 'android/app/src/main/AndroidManifest.xml'), 'utf8'));
  };
  const xmlOf = (nome: string) => fs.readFileSync(path.join(work, nome, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  const results: Record<string, Perm[]> = {};
  beforeAll(() => {
    for (const app of ['biblia', 'chat', 'saude', 'radio', null]) results[app ?? 'launcher'] = prebuild(app);
  }, 300000);
  afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

  test('Bíblia: cada permissão gerida tem tools:node="remove", nenhuma fica', () => {
    const r = removed(results.biblia);
    for (const p of geridas()) expect({ p, removida: r.has(p) }).toEqual({ p, removida: true });
    const k = kept(results.biblia);
    for (const p of geridas()) expect(k.has(p)).toBe(false);
    for (const p of [A('health.READ_STEPS'), A('READ_CALENDAR'), A('ACCESS_FINE_LOCATION'), A('BLUETOOTH_SCAN'), A('RECORD_AUDIO'), A('SCHEDULE_EXACT_ALARM'), A('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS')]) expect(r.has(p)).toBe(true);
    expect(k.has(A('INTERNET'))).toBe(true);
  });

  test('Conversas: mantém microfone, câmara, Bluetooth e localização; retira Health Connect e calendário', () => {
    const r = removed(results.chat);
    expect(kept(results.chat).has(A('RECORD_AUDIO'))).toBe(true);
    for (const p of [A('RECORD_AUDIO'), A('CAMERA'), A('BLUETOOTH_SCAN'), A('NEARBY_WIFI_DEVICES'), A('ACCESS_FINE_LOCATION')]) expect(r.has(p)).toBe(false);
    for (const p of [A('health.READ_STEPS'), A('health.WRITE_WEIGHT'), A('READ_CALENDAR'), A('WRITE_CALENDAR'), A('SCHEDULE_EXACT_ALARM'), A('ACTIVITY_RECOGNITION')]) expect(r.has(p)).toBe(true);
  });

  test('Saúde: mantém Health Connect, actividade, câmara e calendário; retira microfone, Bluetooth e localização', () => {
    const r = removed(results.saude);
    for (const p of GRUPOS.saude_connect.permissoes) expect(r.has(p)).toBe(false);
    for (const p of [A('ACTIVITY_RECOGNITION'), A('CAMERA'), A('READ_CALENDAR'), A('SCHEDULE_EXACT_ALARM')]) expect(r.has(p)).toBe(false);
    for (const p of [A('RECORD_AUDIO'), A('BLUETOOTH_SCAN'), A('BLUETOOTH_CONNECT'), A('ACCESS_FINE_LOCATION'), A('READ_MEDIA_IMAGES')]) expect(r.has(p)).toBe(true);
    // A actividade de privacidade do Health Connect vem do módulo nativo: na Saúde não pode ter remoção.
    expect(xmlOf('saude')).not.toMatch(/expo\.modules\.ponto\.HealthPrivacyActivity"\s+tools:node="remove"/);
    expect(xmlOf('biblia')).toMatch(/expo\.modules\.ponto\.HealthPrivacyActivity"\s+tools:node="remove"/);
  });

  // Tráfego http (auditoria M1): configuração de segurança de rede por app, nunca usesCleartextTraffic.
  const rede = (nome: string) => fs.readFileSync(path.join(work, nome, 'android/app/src/main/res/xml/network_security_config.xml'), 'utf8');
  const base = (nome: string) => /<base-config cleartextTrafficPermitted="(true|false)"/.exec(rede(nome))![1];
  test('http: só https na Bíblia, nas Conversas e na Saúde; Rádio e launcher aceitam http pela razão escrita', () => {
    for (const n of ['biblia', 'chat', 'saude']) expect({ n, http: base(n) }).toEqual({ n, http: 'false' });
    expect(base('radio')).toBe('true');
    expect(rede('radio')).toMatch(/Radio Browser só emitem por http/);
    expect(base('launcher')).toBe('true');
    for (const n of ['biblia', 'chat', 'saude', 'radio', 'launcher']) {
      const man = xmlOf(n);
      expect(man).toMatch(/android:networkSecurityConfig="@xml\/network_security_config"/);
      expect(man).not.toMatch(/usesCleartextTraffic="true"/);
      expect(rede(n)).toMatch(/<domain includeSubdomains="false">localhost<\/domain>/);
    }
  });

  test('launcher: conjunto completo, sem nenhuma remoção de permissão gerida, com microfone', () => {
    const r = removed(results.launcher);
    for (const p of geridas()) expect({ p, removida: r.has(p) }).toEqual({ p, removida: false });
    const k = kept(results.launcher);
    for (const p of [A('RECORD_AUDIO'), A('READ_CALENDAR'), A('ACCESS_FINE_LOCATION'), A('ACCESS_BACKGROUND_LOCATION')]) expect(k.has(p)).toBe(true);
  });
});

describe('mapa de rede (plugins/rede.js)', () => {
  const { QUALQUER, planoRede, xmlRede } = require('../plugins/rede');
  test('cada módulo com http existe numa app e tem razão; as outras apps só https', () => {
    const todos = new Set(apps.flatMap(modulosDe));
    for (const [m, motivo] of Object.entries<string>(QUALQUER)) { expect(todos.has(m)).toBe(true); expect(motivo.length).toBeGreaterThan(30); }
    const comHttp = apps.filter((a) => planoRede(modulosDe(a)).qualquer).sort();
    expect(comHttp).toEqual(['musica', 'navegador', 'noticias', 'radio']);
    expect(planoRede(null).qualquer).toBe(true);
    expect(xmlRede(planoRede([]))).toMatch(/<base-config cleartextTrafficPermitted="false">/);
  });
  test('app.json não liga o http a toda a app', () => {
    expect(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).not.toMatch(/usesCleartextTraffic/);
  });
});

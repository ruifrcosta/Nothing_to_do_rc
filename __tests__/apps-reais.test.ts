/* Apps do NOTHING como apps verdadeiras do Android (docs/APPS-REAIS.md): lógica pura e plugins de configuração. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  RESERVED_HOSTS, buildHomeLink, buildTaskLink, decideOpen, iconChanges, iconPlan, normaliseTable, ownersOf, parseHomeLink,
  parseTaskLink, rootModuleOf, taskColour, type TaskApp,
} from '../packages/core/appTasks';

const tasks = require('../plugins/appTasks.js');
const icons = require('../plugins/withModuleIcons.js');

const TABLE: TaskApp[] = [
  { app: 'notas', nome: 'Notas', modules: ['notes'], android: 'com.osam.nothing.notas' },
  { app: 'ficheiros', nome: 'Ficheiros', modules: ['files', 'gallery'], android: 'com.osam.nothing.ficheiros' },
  { app: 'saude', nome: 'Saúde', modules: ['health-today', 'health'], android: 'com.osam.nothing.saude' },
];
const OWNERS = ownersOf(TABLE);
const KNOWN = new Set(['notes', 'files', 'gallery', 'health-today', 'health', 'assistant', 'web', 'pdfnativo']);
const HIDDEN = new Set(['web', 'pdfnativo']);
const open = (from: string | null, moduleId: string | null, native = true) =>
  decideOpen({ from, moduleId, owners: OWNERS, native, known: (id) => KNOWN.has(id), hidden: (id) => HIDDEN.has(id) });

describe('tabela das apps com tarefa própria', () => {
  it('valida e tira repetidos', () => {
    const t = normaliseTable([
      ...TABLE,
      { app: 'notas', nome: 'Outra', modules: ['x'], android: 'com.a.b' },
      { app: 'Mau', nome: 'X', modules: ['y'], android: 'com.a.b' },
      { app: 'vazia', nome: 'Vazia', modules: [], android: 'com.a.b' },
      { app: 'semnome', nome: ' ', modules: ['z'], android: 'com.a.b' },
      { app: 'repete', nome: 'Repete', modules: ['notes'], android: 'com.a.b' },
      { app: 'pacote', nome: 'Pacote', modules: ['p'], android: 'sem-ponto' },
      null, 3,
    ]);
    expect(t.map((x) => x.app)).toEqual(['notas', 'ficheiros', 'saude']);
    expect(normaliseTable(undefined)).toEqual([]);
    expect(OWNERS).toMatchObject({ notes: 'notas', files: 'ficheiros', gallery: 'ficheiros', health: 'saude' });
  });

  it('primeiro módulo registado abre ao tocar no ícone', () => {
    expect(rootModuleOf(TABLE[2], (id) => id === 'health')).toBe('health');
    expect(rootModuleOf(TABLE[1], (id) => KNOWN.has(id))).toBe('files');
    expect(rootModuleOf(null, () => true)).toBeNull();
  });
});

describe('onde abre cada destino', () => {
  it('sem o módulo nativo tudo fica onde está, como antes', () => {
    expect(open(null, 'notes', false)).toEqual({ kind: 'here' });
    expect(open('notas', 'assistant', false)).toEqual({ kind: 'here' });
  });

  it('no launcher: apps com tarefa vão para a tarefa, o resto fica no launcher', () => {
    expect(open(null, 'notes')).toEqual({ kind: 'task', app: 'notas' });
    expect(open(null, 'gallery')).toEqual({ kind: 'task', app: 'ficheiros' });
    expect(open(null, 'assistant')).toEqual({ kind: 'here' });
    expect(open(null, null)).toEqual({ kind: 'here' });
  });

  it('numa tarefa: a própria app e os internos ficam, outra app abre a dela, o launcher abre no launcher', () => {
    expect(open('ficheiros', 'files')).toEqual({ kind: 'here' });
    expect(open('ficheiros', 'gallery')).toEqual({ kind: 'here' });
    expect(open('notas', 'web')).toEqual({ kind: 'here' });
    expect(open('notas', 'pdfnativo')).toEqual({ kind: 'here' });
    expect(open('notas', 'files')).toEqual({ kind: 'task', app: 'ficheiros' });
    expect(open('notas', 'assistant')).toEqual({ kind: 'launcher' });
    expect(open('notas', null)).toEqual({ kind: 'launcher' });
    // Destino desconhecido: fica, e a tarefa mostra o aviso de destino em falta.
    expect(open('notas', 'naoexiste')).toEqual({ kind: 'here' });
  });
});

describe('ligações nothingapp://', () => {
  it('constrói e lê a forma longa com parâmetros', () => {
    expect(buildTaskLink('notes')).toBe('nothingapp://m/notes');
    expect(buildTaskLink('notes', 'edit', { id: 'a b' })).toBe(`nothingapp://m/notes/edit?p=${encodeURIComponent('{"id":"a b"}')}`);
    expect(parseTaskLink(buildTaskLink('notes', 'edit', { id: 'a b', n: 2 }))).toEqual({ moduleId: 'notes', screen: 'edit', params: { id: 'a b', n: 2 } });
    expect(parseTaskLink('nothingapp://m/health-today')).toEqual({ moduleId: 'health-today', screen: 'index', params: {} });
    expect(buildTaskLink('Mau')).toBeNull();
  });

  it('parâmetros grandes não viajam, o ecrã abre na mesma', () => {
    const big = { t: 'x'.repeat(5000) };
    expect(buildTaskLink('notes', 'edit', big)).toBe('nothingapp://m/notes/edit');
  });

  it('lê a forma curta só para módulos, nunca para central, api ou home', () => {
    const isModule = (id: string) => KNOWN.has(id);
    expect(parseTaskLink('nothingapp://notes/edit', isModule)).toEqual({ moduleId: 'notes', screen: 'edit', params: {} });
    for (const host of RESERVED_HOSTS) if (host !== 'm') expect(parseTaskLink(`nothingapp://${host}`, () => true)).toBeNull();
    expect(parseTaskLink('nothingapp://desconhecido', isModule)).toBeNull();
    expect(parseTaskLink('https://notes', isModule)).toBeNull();
    expect(parseTaskLink('nothingapp://m/notes?p=%7Bmau', isModule)).toEqual({ moduleId: 'notes', screen: 'index', params: {} });
    expect(parseTaskLink('nothingapp://m/notes?p=%5B1%5D', isModule)?.params).toEqual({});
    expect(parseTaskLink(null)).toBeNull();
  });

  it('ecrãs do launcher pedidos de uma tarefa', () => {
    expect(buildHomeLink('settings')).toBe('nothingapp://home/settings');
    expect(buildHomeLink('index')).toBe('nothingapp://home/home');
    expect(parseHomeLink(buildHomeLink('search', { q: 'olá' }))).toEqual({ screen: 'search', params: { q: 'olá' } });
    expect(parseHomeLink('nothingapp://home')).toEqual({ screen: 'home', params: {} });
    expect(parseHomeLink('nothingapp://m/notes')).toBeNull();
  });
});

describe('ícones na gaveta do telefone', () => {
  const aliasIds = ['notes', 'files', 'gallery', 'health', 'assistant'];
  it('ligados por omissão, só para módulos de apps com tarefa', () => {
    expect(iconPlan({ table: TABLE, aliasIds, global: true, user: {}, standalone: [] })).toEqual({ notes: true, files: true, gallery: true, health: true });
  });
  it('a escolha da pessoa, o interruptor geral e a versão autónoma escondem', () => {
    expect(iconPlan({ table: TABLE, aliasIds, global: true, user: { gallery: false }, standalone: ['notas'] }))
      .toEqual({ notes: false, files: true, gallery: false, health: true });
    expect(Object.values(iconPlan({ table: TABLE, aliasIds, global: false, user: {}, standalone: [] })).every((v) => !v)).toBe(true);
  });
  it('só muda o que é diferente e o que existe no telefone', () => {
    expect(iconChanges({ notes: true, files: false }, { notes: true, files: true, gallery: false })).toEqual([['files', true]]);
  });
});

describe('cor da tarefa nos Recentes', () => {
  it('aceita cores opacas e tira a transparência', () => {
    expect(taskColour('#0a0a0a')).toBe('#0A0A0A');
    expect(taskColour('#fff')).toBe('#FFFFFF');
    expect(taskColour('#11223380')).toBe('#112233');
    expect(taskColour('red')).toBeNull();
    expect(taskColour(null)).toBeNull();
  });
});

describe('plugins: actividades, alias e Kotlin gerados', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apps-reais-'));
  const mk = (app: string, nothing: Record<string, unknown>) => {
    fs.mkdirSync(path.join(tmp, app), { recursive: true });
    fs.writeFileSync(path.join(tmp, app, 'package.json'), JSON.stringify({ name: `@nothing/app-${app}`, nothing }));
  };
  mk('notas', { nome: 'Notas', modulos: ['notes'], android: 'com.osam.nothing.notas', autonoma: true });
  mk('saude', { nome: 'Saúde', modulos: ['health-today', 'health'], android: 'com.osam.nothing.saude', autonoma: true });
  mk('fora', { nome: 'Fora', modulos: ['fora'], android: 'com.osam.nothing.fora', autonoma: true, tarefa: false });
  mk('launcher', { nome: 'Só launcher', modulos: ['x'], android: 'com.osam.nothing.x' });
  mk('repete', { nome: 'Repete', modulos: ['notes'], android: 'com.osam.nothing.repete', autonoma: true });

  it('lê a tabela dos package.json', () => {
    expect(tasks.readTaskTable(tmp)).toEqual([
      { app: 'notas', nome: 'Notas', modules: ['notes'], android: 'com.osam.nothing.notas' },
      { app: 'saude', nome: 'Saúde', modules: ['health-today', 'health'], android: 'com.osam.nothing.saude' },
    ]);
    expect(tasks.readTaskTable(path.join(tmp, 'nada'))).toEqual([]);
  });

  it('a tabela do repositório: todas as apps autónomas, cada uma com pacote próprio', () => {
    const real = tasks.readTaskTable() as TaskApp[];
    expect(real.length).toBeGreaterThanOrEqual(20);
    expect(new Set(real.map((t) => t.android)).size).toBe(real.length);
    expect(normaliseTable(real)).toEqual(real);
  });

  it('nomes, afinidades e actividade com metadados', () => {
    expect(tasks.activityName('notas')).toBe('.apps.AppNotas');
    expect(tasks.activityClass('com.osam.nothingapp', 'notas')).toBe('com.osam.nothingapp.apps.AppNotas');
    expect(tasks.taskAffinity('com.osam.nothingapp', 'notas')).toBe('com.osam.nothingapp.app.notas');
    const main = { $: { 'android:configChanges': 'keyboard|orientation', 'android:windowSoftInputMode': 'adjustResize' } };
    const e = tasks.activityEntry(TABLE[2], { pkg: 'com.osam.nothingapp', iconIds: new Set(['health']), main });
    expect(e.$).toMatchObject({
      'android:name': '.apps.AppSaude', 'android:label': 'Saúde', 'android:icon': '@mipmap/ic_m_health',
      'android:taskAffinity': 'com.osam.nothingapp.app.saude', 'android:launchMode': 'singleTask', 'android:exported': 'false',
      'android:theme': '@style/AppTaskTheme', 'android:autoRemoveFromRecents': 'false',
    });
    // Junta as da MainActivity às do launcher: mudar a escala de texto ou o idioma não recria a superfície.
    expect(e.$['android:configChanges'].split('|')).toEqual(expect.arrayContaining(['keyboard', 'orientation', 'fontScale', 'locale', 'density', 'uiMode']));
    expect(e['meta-data'].map((m: any) => [m.$['android:name'], m.$['android:value']])).toEqual([
      ['nothing.app', 'saude'], ['nothing.modules', 'health-today,health'], ['nothing.standalone', 'com.osam.nothing.saude'],
    ]);
    // Sem ícone gerado, o do launcher.
    expect(tasks.activityEntry(TABLE[0], { pkg: 'p.q' }).$['android:icon']).toBe('@mipmap/ic_launcher');
  });

  it('junta as actividades sem mexer nas outras e substitui as antigas', () => {
    const app = { activity: [{ $: { 'android:name': '.MainActivity' } }, { $: { 'android:name': '.apps.AppVelha' } }] };
    tasks.applyActivities(app, TABLE, { pkg: 'com.osam.nothingapp' });
    expect(app.activity.map((a: any) => a.$['android:name'])).toEqual(['.MainActivity', '.apps.AppNotas', '.apps.AppFicheiros', '.apps.AppSaude']);
  });

  it('tema opaco das tarefas', () => {
    const res = tasks.applyTaskStyle({ style: [{ $: { name: 'AppTheme' } }, { $: { name: 'AppTaskTheme' } }] });
    const st = res.style.filter((s: any) => s.$.name === 'AppTaskTheme');
    expect(st).toHaveLength(1);
    expect(st[0].$.parent).toBe('AppTheme');
    expect(st[0].item).toContainEqual({ $: { name: 'android:windowShowWallpaper' }, _: 'false' });
  });

  it('alias .m.<módulo>: apps com tarefa abrem a tarefa e vêm ligadas; as outras abrem o launcher desligadas', () => {
    const manifest: any = { manifest: { application: [{ $: { 'android:name': '.MainApplication' }, activity: [{ $: { 'android:name': '.MainActivity' } }] }] } };
    icons.applyAliases(manifest, [{ id: 'notes', label: 'Notas' }, { id: 'assistant', label: 'FDAIE' }], new Set(['notes']), { notes: 'notas' });
    const aliases = manifest.manifest.application[0]['activity-alias'] as any[];
    expect(aliases[0].$).toMatchObject({ 'android:name': '.m.notes', 'android:targetActivity': '.apps.AppNotas', 'android:enabled': 'true' });
    expect(aliases[1].$).toMatchObject({ 'android:name': '.m.assistant', 'android:targetActivity': '.MainActivity', 'android:enabled': 'false' });
  });

  it('Kotlin: classe base com a superfície NothingApp e uma subclasse por app', () => {
    const base = tasks.kotlinBase('com.osam.nothingapp');
    expect(base).toContain('package com.osam.nothingapp.apps');
    expect(base).toContain('abstract class AppTaskActivity : ReactActivity()');
    expect(base).toContain('override fun getMainComponentName(): String = "NothingApp"');
    expect(base).toContain('import com.osam.nothingapp.BuildConfig');
    expect(base).toContain('moveTaskToBack(true)');
    expect(tasks.kotlinApp('com.osam.nothingapp', TABLE[0])).toContain('class AppNotas : AppTaskActivity()');
  });

  it('a app autónoma não leva as actividades das tarefas', () => {
    const appConfig = require('../app.config.js');
    const base = require('../app.json').expo;
    const prev = process.env.NOTHING_APP;
    try {
      process.env.NOTHING_APP = 'notas';
      const solo = appConfig({ config: base });
      const names = (solo.plugins as unknown[]).map((p) => (Array.isArray(p) ? p[0] : p));
      expect(names).not.toContain('./plugins/withModuleIcons');
      expect(solo.extra.nothingTasks).toBeUndefined();
      delete process.env.NOTHING_APP;
      const launcher = appConfig({ config: base });
      expect(launcher.extra.nothingTasks.length).toBeGreaterThanOrEqual(20);
    } finally {
      if (prev === undefined) delete process.env.NOTHING_APP; else process.env.NOTHING_APP = prev;
    }
  });
});

describe('endereços abertos dentro do NOTHING com várias superfícies', () => {
  it('abrem na superfície da frente; sem ela, no launcher', () => {
    const { setInsideOpener, setInsideFront, openInside } = require('../packages/core/openInside');
    const got: string[] = [];
    setInsideOpener((u: string) => got.push(`launcher:${u}`));
    setInsideOpener((u: string) => got.push(`notas:${u}`), 'notas');
    let front: string | null = 'notas';
    setInsideFront(() => front);
    expect(openInside('https://a.pt')).toBe(true);
    front = null;
    openInside('https://b.pt');
    front = 'mapas';
    openInside('https://c.pt');
    setInsideOpener(null, 'notas');
    front = 'notas';
    openInside('https://d.pt');
    expect(got).toEqual(['notas:https://a.pt', 'launcher:https://b.pt', 'launcher:https://c.pt', 'launcher:https://d.pt']);
    setInsideOpener(null);
    expect(openInside('https://e.pt')).toBe(false);
    setInsideFront(() => null);
  });
});

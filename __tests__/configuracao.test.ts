import {
  APP_NEEDS, EMPTY_MEMORY, ITEMS, NO_FACTS, ORDER, bannerVisible, bluetoothPermissions, deviceHints, finishMemory, health,
  importanceOf, itemsFor, markConfirmed, markSkipped, markTried, needsForApp, normalizeMemory, restrictedGuide, runtimePermissions,
  shouldAutoRun, stateOf, statesFor, supported, wizardSteps, type Facts, type StatusInput,
} from '../packages/services/setup/logic';

/** Galaxy S24 Ultra (One UI 8, Android 16), APK instalado pelo gestor de ficheiros. */
const S24: Facts = {
  ...NO_FACTS, android: true, sdk: 36, samsung: true, hasGms: true, sideloaded: true, canal: 'github',
  listenerComponent: true, accessibilityComponent: true, vpnComponent: true, installDeclared: true,
  bluetoothFeature: true, gps: true, stepSensor: true, healthConnect: true, autoBlockerHint: true, providers: ['modelo'],
};
/** Huawei P40 Pro (EMUI, Android 10, sem serviços Google). */
const P40: Facts = {
  ...NO_FACTS, android: true, sdk: 29, huawei: true, hasGms: false, sideloaded: true, canal: 'github',
  listenerComponent: true, accessibilityComponent: true, vpnComponent: true, installDeclared: true,
  bluetoothFeature: true, gps: true, stepSensor: true, healthConnect: false, providers: ['modelo'],
};
/** Mate 60 ALN-AL00 (versão chinesa): não deixa escolher outro ecrã inicial. */
const MATE60: Facts = { ...P40, sdk: 31, huaweiChina: true };

const NOTHING_DONE: StatusInput = {
  home: false, notifications: false, listener: false, accessibility: false, restricted: 'unknown', battery: false, usage: false,
  exact: false, location: false, calendar: false, activity: false, bluetooth: false, health: false, install: false, vpn: false, model: false,
};
const ALL_DONE: StatusInput = {
  home: true, notifications: true, listener: true, accessibility: true, restricted: 'allowed', battery: true, usage: true,
  exact: true, location: true, calendar: true, activity: true, bluetooth: true, health: true, install: true, vpn: true, model: true,
};

describe('configuração: passos por telefone', () => {
  test('a ordem cobre todos os passos e cada passo tem texto', () => {
    expect(new Set(ORDER).size).toBe(Object.keys(ITEMS).length);
    for (const id of ORDER) {
      expect(ITEMS[id].title.length).toBeGreaterThan(2);
      expect(ITEMS[id].reason.length).toBeGreaterThan(10);
      expect(ITEMS[id].action.length).toBeGreaterThan(3);
    }
  });

  test('S24 Ultra instalado fora da loja: definições restritas antes do acesso às notificações e da acessibilidade', () => {
    const items = itemsFor('launcher', S24);
    expect(items.slice(0, 5)).toEqual(['ecra_inicial', 'notificacoes', 'definicoes_restritas', 'acesso_notificacoes', 'acessibilidade']);
    expect(items).not.toContain('arranque');
    // Não declarados no manifesto: não aparecem.
    expect(items).not.toContain('utilizacao');
    expect(items).not.toContain('alarmes');
    expect(items).toContain('vpn');
    expect(items).toContain('modelo');
  });

  test('instalado pela Play Store, ou Android 12: sem definições restritas', () => {
    expect(itemsFor('launcher', { ...S24, sideloaded: false })).not.toContain('definicoes_restritas');
    expect(itemsFor('launcher', { ...S24, sdk: 32 })).not.toContain('definicoes_restritas');
  });

  test('P40 Pro: Arranque de apps, sem Health Connect nem definições restritas, Bluetooth junto da localização', () => {
    const items = itemsFor('launcher', P40);
    expect(items).toContain('arranque');
    expect(items).not.toContain('saude_connect');
    expect(items).not.toContain('definicoes_restritas');
    // Android 10: o Bluetooth do Perto de mim usa a autorização de localização, que já está na lista.
    expect(items).toContain('localizacao');
    expect(items).not.toContain('bluetooth');
  });

  test('Mate 60 da versão chinesa: sem o passo do ecrã inicial', () => {
    expect(itemsFor('launcher', MATE60)).not.toContain('ecra_inicial');
  });

  test('versão da Play Store: sem VPN nem instalar apps', () => {
    const items = itemsFor('launcher', { ...S24, canal: 'play', sideloaded: false });
    expect(items).not.toContain('vpn');
    expect(items).not.toContain('instalar_apps');
  });

  test('fora do Android não há passos', () => {
    expect(itemsFor('launcher', NO_FACTS)).toEqual([]);
    expect(supported('notificacoes', NO_FACTS)).toBe(false);
  });

  test('alarmes exactos só no Android 12 ou superior e com a autorização declarada', () => {
    expect(supported('alarmes', { ...S24, exactDeclared: true })).toBe(true);
    expect(supported('alarmes', { ...P40, exactDeclared: true })).toBe(false);
  });
});

describe('configuração: estado de cada passo', () => {
  test('tudo por fazer e tudo feito', () => {
    const items = itemsFor('launcher', S24);
    const none = statesFor(items, NOTHING_DONE, S24, EMPTY_MEMORY);
    expect(Object.values(none).every((s) => s !== 'ok')).toBe(true);
    const all = statesFor(items, ALL_DONE, S24, EMPTY_MEMORY);
    expect(Object.values(all).every((s) => s === 'ok')).toBe(true);
  });

  test('definições restritas: por confirmar até a pessoa tentar, depois falta, e pronto quando confirmadas', () => {
    expect(stateOf('definicoes_restritas', NOTHING_DONE, S24, EMPTY_MEMORY)).toBe('confirmar');
    const tried = markTried(EMPTY_MEMORY, 'acessibilidade');
    expect(stateOf('definicoes_restritas', NOTHING_DONE, S24, tried)).toBe('falta');
    expect(stateOf('definicoes_restritas', NOTHING_DONE, S24, markConfirmed(tried, 'definicoes_restritas'))).toBe('ok');
  });

  test('definições restritas lidas no Android 13 e 14', () => {
    expect(stateOf('definicoes_restritas', { ...NOTHING_DONE, restricted: 'restricted' }, S24, markConfirmed(EMPTY_MEMORY, 'definicoes_restritas'))).toBe('falta');
    expect(stateOf('definicoes_restritas', { ...NOTHING_DONE, restricted: 'allowed' }, S24, EMPTY_MEMORY)).toBe('ok');
  });

  test('definições restritas ficam prontas quando os dois serviços já estão ligados', () => {
    expect(stateOf('definicoes_restritas', { ...NOTHING_DONE, listener: true, accessibility: true }, S24, EMPTY_MEMORY)).toBe('ok');
  });

  test('Arranque de apps não se lê: por confirmar até a pessoa dizer que fez', () => {
    expect(stateOf('arranque', ALL_DONE, P40, EMPTY_MEMORY)).toBe('confirmar');
    expect(stateOf('arranque', ALL_DONE, P40, markConfirmed(EMPTY_MEMORY, 'arranque'))).toBe('ok');
  });

  test('Bluetooth antes do Android 12 depende da localização', () => {
    expect(stateOf('bluetooth', { ...NOTHING_DONE, location: true }, P40, EMPTY_MEMORY)).toBe('ok');
    expect(stateOf('bluetooth', { ...NOTHING_DONE, location: true }, S24, EMPTY_MEMORY)).toBe('falta');
  });
});

describe('configuração: assistente, saúde e aviso', () => {
  const items = itemsFor('launcher', S24);

  test('passos do assistente pela ordem, sem os prontos, e sem os opcionais saltados no arranque', () => {
    const states = statesFor(items, { ...NOTHING_DONE, home: true }, S24, EMPTY_MEMORY);
    const steps = wizardSteps(items, states, EMPTY_MEMORY, true);
    expect(steps[0]).toBe('notificacoes');
    expect(steps).not.toContain('ecra_inicial');
    const m = markSkipped(EMPTY_MEMORY, 'vpn');
    expect(wizardSteps(items, states, m, true)).not.toContain('vpn');
    expect(wizardSteps(items, states, m, false)).toContain('vpn');
  });

  test('saúde: x de y prontas e o essencial que falta', () => {
    const states = statesFor(items, { ...ALL_DONE, listener: false, accessibility: false, restricted: 'unknown' }, S24, EMPTY_MEMORY);
    const h = health(items, states);
    expect(h.total).toBe(items.length);
    expect(h.ready).toBe(items.length - 3);
    expect(h.missingEssential).toEqual(['definicoes_restritas', 'acesso_notificacoes']);
  });

  test('abre sozinho na primeira vez e depois só com passos novos', () => {
    const states = statesFor(items, NOTHING_DONE, S24, EMPTY_MEMORY);
    expect(shouldAutoRun(items, states, EMPTY_MEMORY)).toBe(true);
    const seen = finishMemory(EMPTY_MEMORY, items);
    expect(shouldAutoRun(items, states, seen)).toBe(false);
    // Uma actualização traz o passo dos alarmes exactos.
    const newer = itemsFor('launcher', { ...S24, exactDeclared: true });
    expect(shouldAutoRun(newer, statesFor(newer, NOTHING_DONE, S24, seen), seen)).toBe(true);
  });

  test('não abre sozinho quando só faltam opcionais', () => {
    const states = statesFor(items, { ...ALL_DONE, vpn: false, model: false }, S24, EMPTY_MEMORY);
    expect(shouldAutoRun(items, states, EMPTY_MEMORY)).toBe(false);
  });

  test('aviso do início: só com essencial em falta e volta passados 7 dias', () => {
    const now = 1_800_000_000_000;
    const missing = health(items, statesFor(items, NOTHING_DONE, S24, EMPTY_MEMORY));
    expect(bannerVisible(missing, EMPTY_MEMORY, now)).toBe(true);
    const dismissed = { ...EMPTY_MEMORY, bannerDismissedAt: now - 2 * 86400000 };
    expect(bannerVisible(missing, dismissed, now)).toBe(false);
    expect(bannerVisible(missing, { ...dismissed, bannerDismissedAt: now - 8 * 86400000 }, now)).toBe(true);
    const fine = health(items, statesFor(items, { ...ALL_DONE, vpn: false }, S24, EMPTY_MEMORY));
    expect(bannerVisible(fine, EMPTY_MEMORY, now)).toBe(false);
  });

  test('memória estragada ou antiga volta aos valores por defeito', () => {
    expect(normalizeMemory(null)).toEqual(EMPTY_MEMORY);
    expect(normalizeMemory({ done: true, seen: ['notificacoes', 'inexistente', 3], bannerDismissedAt: 'x' })).toEqual({ ...EMPTY_MEMORY, done: true, seen: ['notificacoes'] });
  });
});

describe('configuração: apps autónomas', () => {
  test('cada app da lista existe em apps/', () => {
    const fs = require('fs');
    const path = require('path');
    for (const app of Object.keys(APP_NEEDS)) expect(fs.existsSync(path.join(__dirname, '..', 'apps', app, 'package.json'))).toBe(true);
  });

  test('Saúde: notificações, actividade e Health Connect; Bluetooth só com serviços Google', () => {
    const solo = { ...S24, listenerComponent: false, accessibilityComponent: false, vpnComponent: false, installDeclared: false, providers: [] };
    const withGms = needsForApp('saude', solo);
    expect(withGms).toEqual(['notificacoes', 'actividade', 'bluetooth', 'saude_connect']);
    const huawei = { ...P40, listenerComponent: false, accessibilityComponent: false, vpnComponent: false, installDeclared: false, providers: [] };
    expect(needsForApp('saude', huawei)).toEqual(['notificacoes', 'actividade']);
    expect(importanceOf('bluetooth', 'saude')).toBe('opcional');
    expect(importanceOf('bluetooth', 'chat')).toBe('recomendado');
  });

  test('Navegador só a VPN; Store notificações e instalar apps; apps sem pedidos ficam vazias', () => {
    const solo = { ...S24, listenerComponent: false, accessibilityComponent: false, providers: [] };
    expect(needsForApp('navegador', solo)).toEqual(['vpn']);
    expect(needsForApp('store', solo)).toEqual(['notificacoes', 'instalar_apps']);
    expect(needsForApp('biblia', solo)).toEqual([]);
  });

  test('nenhuma app autónoma pede ecrã inicial, modelo, acessibilidade ou definições restritas', () => {
    const solo = { ...S24, listenerComponent: false, accessibilityComponent: false };
    for (const app of Object.keys(APP_NEEDS)) {
      const list = needsForApp(app, solo);
      for (const id of ['ecra_inicial', 'modelo', 'acessibilidade', 'definicoes_restritas', 'acesso_notificacoes'] as const) expect(list).not.toContain(id);
    }
  });
});

describe('configuração: autorizações e textos', () => {
  test('autorizações de execução por passo e por Android', () => {
    expect(runtimePermissions('notificacoes', S24)).toEqual(['android.permission.POST_NOTIFICATIONS']);
    expect(runtimePermissions('notificacoes', P40)).toEqual([]);
    expect(runtimePermissions('actividade', P40)).toEqual(['android.permission.ACTIVITY_RECOGNITION']);
    expect(runtimePermissions('acessibilidade', S24)).toEqual([]);
    expect(bluetoothPermissions(36, true)).toContain('android.permission.NEARBY_WIFI_DEVICES');
    expect(bluetoothPermissions(36, false)).toContain('android.permission.ACCESS_FINE_LOCATION');
    expect(bluetoothPermissions(29, false)).toEqual(['android.permission.ACCESS_FINE_LOCATION']);
  });

  test('Samsung fala do Bloqueio automático; Huawei do Arranque de apps e da falta dos serviços Google', () => {
    expect(deviceHints('definicoes_restritas', S24).join(' ')).toMatch(/Bloqueio automático/);
    expect(deviceHints('acessibilidade', S24).join(' ')).toMatch(/Aplicações instaladas/);
    expect(deviceHints('bateria', P40).join(' ')).toMatch(/Arranque de apps/);
    expect(deviceHints('localizacao', P40).join(' ')).toMatch(/Sem serviços Google/);
  });

  test('sequência ilustrada: Aplicações, NOTHING, três pontos, Permitir definições restritas, Acessibilidade', () => {
    const taps = restrictedGuide(S24).map((s) => s.tap);
    expect(taps).toEqual(['NOTHING', 'Aplicações', 'NOTHING', 'Três pontos, no canto de cima', 'Permitir definições restritas', 'Ligar o NOTHING']);
    expect(restrictedGuide(S24)[5].screen).toBe('Acessibilidade');
  });

  test('textos sem travessões, ponto médio, aspas angulares nem palavras do acordo de 1990', () => {
    const all = [
      ...Object.values(ITEMS).flatMap((i) => [i.title, i.reason, i.action]),
      ...ORDER.flatMap((id) => [...deviceHints(id, S24), ...deviceHints(id, P40)]),
      ...restrictedGuide(S24).flatMap((s) => [s.screen, s.tap, s.note ?? '']),
    ].join('\n');
    expect(all).not.toMatch(/[\u2013\u2014\u00b7\u00ab\u00bb]/);
    expect(all).not.toMatch(/\b(ação|ações|direção|ótimo|atualizar|atividade|atual)\b/i);
  });
});

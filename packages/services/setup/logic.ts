/*
 * Configuração inicial e Estado das autorizações: regras puras, sem módulos nativos.
 * Decidem que passos existem neste telefone e nesta compilação, por que ordem aparecem, em que estado está
 * cada um, o que cada app autónoma precisa, quando o assistente abre sozinho e quando o aviso do início aparece.
 * A leitura do telefone fica em native.ts; os ecrãs em ui.tsx.
 */
import { tSetup, type SetupKey } from './i18n';

export type SetupId =
  | 'ecra_inicial' | 'notificacoes' | 'definicoes_restritas' | 'acesso_notificacoes' | 'acessibilidade'
  | 'bateria' | 'arranque' | 'utilizacao' | 'alarmes' | 'localizacao' | 'calendario' | 'actividade'
  | 'bluetooth' | 'saude_connect' | 'instalar_apps' | 'vpn' | 'modelo'
  | 'multimedia' | 'camara' | 'ecra_completo' | 'centro_proprio';

/**
 * Ordem do assistente, da mais importante para a opcional. As definições restritas vêm antes do acesso às
 * notificações e da acessibilidade porque, numa app instalada fora da loja, o Android bloqueia os dois.
 */
export const ORDER: SetupId[] = [
  'ecra_inicial', 'notificacoes', 'definicoes_restritas', 'acesso_notificacoes', 'acessibilidade',
  'bateria', 'arranque', 'utilizacao', 'alarmes', 'ecra_completo', 'localizacao', 'calendario', 'multimedia', 'camara', 'actividade',
  'bluetooth', 'saude_connect', 'instalar_apps', 'vpn', 'centro_proprio', 'modelo',
];

/** Steps of the wizard: the setup steps plus the language, which comes first on the first run. */
export type WizardStep = SetupId | 'lingua';

export type Importance = 'essencial' | 'recomendado' | 'opcional';
/** ok: pronto. falta: por fazer. confirmar: o Android não deixa ler; a pessoa confirma que fez. */
export type ItemState = 'ok' | 'falta' | 'confirmar';

export type ItemDef = { id: SetupId; readonly title: string; readonly reason: string; importance: Importance; readonly action: string };

/** Text of a step in the current language (catalogue keys item.<id>.titulo, .motivo, .accao). */
function itemDef(id: SetupId, importance: Importance): ItemDef {
  return {
    id, importance,
    get title() { return tSetup(`item.${id}.titulo` as SetupKey); },
    get reason() { return tSetup(`item.${id}.motivo` as SetupKey); },
    get action() { return tSetup(`item.${id}.accao` as SetupKey); },
  };
}

export const ITEMS: Record<SetupId, ItemDef> = {
  ecra_inicial: itemDef('ecra_inicial', 'essencial'),
  notificacoes: itemDef('notificacoes', 'essencial'),
  definicoes_restritas: itemDef('definicoes_restritas', 'essencial'),
  acesso_notificacoes: itemDef('acesso_notificacoes', 'essencial'),
  acessibilidade: itemDef('acessibilidade', 'recomendado'),
  bateria: itemDef('bateria', 'recomendado'),
  arranque: itemDef('arranque', 'recomendado'),
  utilizacao: itemDef('utilizacao', 'opcional'),
  alarmes: itemDef('alarmes', 'recomendado'),
  localizacao: itemDef('localizacao', 'recomendado'),
  calendario: itemDef('calendario', 'recomendado'),
  actividade: itemDef('actividade', 'recomendado'),
  bluetooth: itemDef('bluetooth', 'recomendado'),
  saude_connect: itemDef('saude_connect', 'opcional'),
  instalar_apps: itemDef('instalar_apps', 'recomendado'),
  vpn: itemDef('vpn', 'opcional'),
  ecra_completo: itemDef('ecra_completo', 'recomendado'),
  multimedia: itemDef('multimedia', 'recomendado'),
  camara: itemDef('camara', 'opcional'),
  centro_proprio: itemDef('centro_proprio', 'opcional'),
  modelo: itemDef('modelo', 'opcional'),
};

/** O que se sabe do telefone e da compilação para decidir que passos existem. */
export type Facts = {
  android: boolean;
  sdk: number;
  samsung: boolean;
  huawei: boolean;
  /** Huawei ou Honor da versão chinesa: não deixa escolher outro ecrã inicial. */
  huaweiChina: boolean;
  hasGms: boolean;
  /** Instalado fora de uma loja (ficheiro APK, navegador, adb). */
  sideloaded: boolean;
  /** App autónoma (NOTHING_APP); null no launcher. */
  soloApp: string | null;
  canal: 'github' | 'play';
  listenerComponent: boolean;
  accessibilityComponent: boolean;
  vpnComponent: boolean;
  usageDeclared: boolean;
  exactDeclared: boolean;
  installDeclared: boolean;
  bluetoothFeature: boolean;
  gps: boolean;
  stepSensor: boolean;
  healthConnect: boolean;
  /** Samsung com One UI 6 ou seguinte: o Bloqueio automático pode impedir as definições restritas. */
  autoBlockerHint: boolean;
  /** Passos que o launcher acrescenta por fora (por exemplo o modelo do FDAIE). */
  providers: SetupId[];
};

export const NO_FACTS: Facts = {
  android: false, sdk: 0, samsung: false, huawei: false, huaweiChina: false, hasGms: false, sideloaded: false, soloApp: null,
  canal: 'github', listenerComponent: false, accessibilityComponent: false, vpnComponent: false, usageDeclared: false,
  exactDeclared: false, installDeclared: false, bluetoothFeature: false, gps: false, stepSensor: false, healthConnect: false,
  autoBlockerHint: false, providers: [],
};

/** O passo existe neste telefone e nesta compilação? */
export function supported(id: SetupId, f: Facts): boolean {
  if (!f.android) return false;
  switch (id) {
    case 'ecra_inicial': return !f.soloApp && !f.huaweiChina;
    case 'notificacoes': return true;
    case 'definicoes_restritas': return f.sdk >= 33 && f.sideloaded && (f.listenerComponent || f.accessibilityComponent);
    case 'acesso_notificacoes': return f.listenerComponent;
    case 'acessibilidade': return f.accessibilityComponent;
    case 'bateria': return true;
    case 'arranque': return f.huawei;
    case 'utilizacao': return f.usageDeclared;
    case 'alarmes': return f.sdk >= 31 && f.exactDeclared;
    case 'localizacao': return f.gps;
    case 'calendario': return true;
    case 'actividade': return f.sdk >= 29 && f.stepSensor;
    case 'bluetooth': return f.bluetoothFeature;
    case 'saude_connect': return f.healthConnect;
    case 'instalar_apps': return f.installDeclared && f.canal === 'github';
    case 'vpn': return f.vpnComponent && f.canal === 'github';
    case 'modelo': return !f.soloApp && f.providers.includes('modelo');
    // Passos trazidos pelas apps que os usam (Relógio, Ficheiros, câmara do NOTHING), com registerSetupProvider.
    case 'ecra_completo': return f.sdk >= 34 && f.providers.includes('ecra_completo');
    case 'multimedia': return f.providers.includes('multimedia');
    case 'camara': return f.providers.includes('camara');
    // Centro próprio: só no launcher fora da Play Store (o serviço sai do manifesto nas outras versões).
    case 'centro_proprio': return !f.soloApp && f.providers.includes('centro_proprio');
    default: return false;
  }
}

/** O que cada app autónoma precisa (pasta em apps/<nome>). As apps fora da lista não pedem nada. */
export const APP_NEEDS: Record<string, SetupId[]> = {
  agenda: ['calendario', 'alarmes'],
  tarefas: ['calendario', 'alarmes'],
  chat: ['notificacoes', 'bluetooth'],
  mapas: ['localizacao'],
  musica: ['notificacoes'],
  radio: ['notificacoes'],
  navegador: ['vpn'],
  relogio: ['notificacoes', 'alarmes', 'ecra_completo', 'bateria'],
  ficheiros: ['multimedia'],
  // Sem Bluetooth: o relógio Wear OS liga pela Data Layer dos serviços Google, que não pede autorização à app.
  saude: ['notificacoes', 'actividade', 'alarmes', 'saude_connect'],
  treino: ['notificacoes'],
  store: ['notificacoes', 'instalar_apps'],
};

/** Passos que numa app concreta são opcionais (por exemplo o Health Connect na Saúde). */
const OPTIONAL_IN_APP: Record<string, SetupId[]> = { saude: ['saude_connect'], chat: ['notificacoes'], treino: ['notificacoes'] };

export function importanceOf(id: SetupId, app: string | null = null): Importance {
  if (app && OPTIONAL_IN_APP[app]?.includes(id)) return 'opcional';
  return ITEMS[id].importance;
}

/**
 * Passos de uma app autónoma, já filtrados pelo telefone. As autorizações de cada passo têm de estar no manifesto da
 * app (plugins/permissoes.js); __tests__/permissoes-apps.test.ts confirma.
 */
export function needsForApp(app: string, f: Facts): SetupId[] {
  return itemsFor(APP_NEEDS[app] ?? [], { ...f, soloApp: app });
}

export type Scope = 'launcher' | SetupId[];

/**
 * Passos a mostrar, por ordem. O launcher mostra todos os que o telefone tem; uma app autónoma só os seus.
 * As definições restritas entram sempre que a acessibilidade ou o acesso às notificações entram e se aplicam.
 * Antes do Android 12, o Bluetooth do Perto de mim usa a autorização de localização: se a localização já está
 * na lista, o passo Bluetooth sai para não pedir o mesmo duas vezes.
 */
export function itemsFor(scope: Scope, f: Facts): SetupId[] {
  const wanted = new Set<SetupId>(scope === 'launcher' ? ORDER : scope);
  if (wanted.has('acessibilidade') || wanted.has('acesso_notificacoes') || wanted.has('centro_proprio')) wanted.add('definicoes_restritas');
  if (f.sdk > 0 && f.sdk < 31 && wanted.has('localizacao')) wanted.delete('bluetooth');
  return ORDER.filter((id) => wanted.has(id) && supported(id, f));
}

/** Leitura do telefone, já reduzida a sim ou não por autorização. */
export type StatusInput = {
  home: boolean; notifications: boolean; listener: boolean; accessibility: boolean;
  restricted: 'allowed' | 'restricted' | 'unknown';
  battery: boolean; usage: boolean; exact: boolean; location: boolean; calendar: boolean; activity: boolean;
  bluetooth: boolean; health: boolean; install: boolean; vpn: boolean; model: boolean;
  /** Passos trazidos pelas apps (lidos pelos seus fornecedores); em falta contam como por fazer. */
  fullScreen?: boolean; media?: boolean; camera?: boolean;
  /** Centro próprio ligado no NOTHING e na acessibilidade. */
  shade?: boolean;
};

/** O que o NOTHING se lembra da configuração (guardado no telefone). */
export type Memory = {
  /** O assistente já correu até ao fim ou foi dispensado. */
  done: boolean;
  /** Passos que a pessoa já viu no assistente (um passo novo numa actualização volta a abri-lo). */
  seen: SetupId[];
  /** Passos que o Android não deixa ler e a pessoa confirmou. */
  confirmed: SetupId[];
  /** Passos cujo ecrã a pessoa abriu e de onde voltou sem o ligar. */
  tried: SetupId[];
  /** Passos opcionais saltados (não voltam no arranque). */
  skipped: SetupId[];
  bannerDismissedAt: number | null;
};

export const EMPTY_MEMORY: Memory = { done: false, seen: [], confirmed: [], tried: [], skipped: [], bannerDismissedAt: null };

/** Junta o que veio guardado com os valores por defeito (versões antigas ou dados estragados). */
export function normalizeMemory(raw: unknown): Memory {
  const r = raw && typeof raw === 'object' ? (raw as Partial<Memory>) : {};
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is SetupId => typeof x === 'string' && x in ITEMS) : []);
  return {
    done: r.done === true,
    seen: ids(r.seen),
    confirmed: ids(r.confirmed),
    tried: ids(r.tried),
    skipped: ids(r.skipped),
    bannerDismissedAt: typeof r.bannerDismissedAt === 'number' ? r.bannerDismissedAt : null,
  };
}

/**
 * Estado das definições restritas. Quando o Android não deixa ler (Android 15 e seguintes), deduz-se:
 * se a pessoa já abriu a acessibilidade ou o acesso às notificações e voltou sem os ligar, é quase certo
 * que o Android os bloqueou; antes disso fica por confirmar.
 */
export function restrictedState(s: StatusInput, f: Facts, m: Memory): ItemState {
  const listenerOk = !f.listenerComponent || s.listener;
  const accessOk = !f.accessibilityComponent || s.accessibility;
  if (listenerOk && accessOk) return 'ok';
  if (s.restricted === 'allowed') return 'ok';
  if (s.restricted === 'restricted') return 'falta';
  if (m.confirmed.includes('definicoes_restritas')) return 'ok';
  if (m.tried.includes('acessibilidade') || m.tried.includes('acesso_notificacoes')) return 'falta';
  return 'confirmar';
}

export function stateOf(id: SetupId, s: StatusInput, f: Facts, m: Memory): ItemState {
  const b = (v: boolean): ItemState => (v ? 'ok' : 'falta');
  switch (id) {
    case 'ecra_inicial': return b(s.home);
    case 'notificacoes': return b(s.notifications);
    case 'definicoes_restritas': return restrictedState(s, f, m);
    case 'acesso_notificacoes': return b(s.listener);
    case 'acessibilidade': return b(s.accessibility);
    case 'bateria': return b(s.battery);
    case 'arranque': return m.confirmed.includes('arranque') ? 'ok' : 'confirmar';
    case 'utilizacao': return b(s.usage);
    case 'alarmes': return b(s.exact);
    case 'localizacao': return b(s.location);
    case 'calendario': return b(s.calendar);
    case 'actividade': return b(s.activity);
    // Antes do Android 12, o Bluetooth do Perto de mim depende só da localização.
    case 'bluetooth': return b(f.sdk > 0 && f.sdk < 31 ? s.location : s.bluetooth);
    case 'saude_connect': return b(s.health);
    case 'instalar_apps': return b(s.install);
    case 'vpn': return b(s.vpn);
    case 'modelo': return b(s.model);
    case 'ecra_completo': return b(!!s.fullScreen);
    case 'multimedia': return b(!!s.media);
    case 'camara': return b(!!s.camera);
    case 'centro_proprio': return b(!!s.shade);
    default: return 'falta';
  }
}

export function statesFor(items: SetupId[], s: StatusInput, f: Facts, m: Memory): Record<SetupId, ItemState> {
  const out = {} as Record<SetupId, ItemState>;
  for (const id of items) out[id] = stateOf(id, s, f, m);
  return out;
}

/**
 * Passos do assistente: os que não estão prontos, pela ordem. No arranque (auto true) ficam de fora os
 * opcionais que a pessoa já saltou; aberto pelas Definições mostra todos os que faltam.
 */
export function wizardSteps(items: SetupId[], states: Partial<Record<SetupId, ItemState>>, m: Memory, auto = false, app: string | null = null): SetupId[] {
  return items.filter((id) => {
    if ((states[id] ?? 'falta') === 'ok') return false;
    if (auto && importanceOf(id, app) === 'opcional' && m.skipped.includes(id)) return false;
    return true;
  });
}

export type Health = { ready: number; total: number; missingEssential: SetupId[]; missing: SetupId[] };

export function health(items: SetupId[], states: Partial<Record<SetupId, ItemState>>, app: string | null = null): Health {
  const missing = items.filter((id) => (states[id] ?? 'falta') !== 'ok');
  return {
    ready: items.length - missing.length,
    total: items.length,
    missing,
    missingEssential: missing.filter((id) => importanceOf(id, app) === 'essencial'),
  };
}

/**
 * O assistente abre sozinho na primeira vez (se falta algum passo que não é opcional) e, depois, só quando
 * uma actualização traz um passo novo que falta.
 */
export function shouldAutoRun(items: SetupId[], states: Partial<Record<SetupId, ItemState>>, m: Memory, app: string | null = null): boolean {
  const pending = items.filter((id) => (states[id] ?? 'falta') !== 'ok' && importanceOf(id, app) !== 'opcional');
  if (!m.done) return pending.length > 0;
  return pending.some((id) => !m.seen.includes(id));
}

/** Memória depois de o assistente fechar (no fim ou em Mais tarde): todos os passos actuais ficam vistos. */
export function finishMemory(m: Memory, items: SetupId[]): Memory {
  return { ...m, done: true, seen: Array.from(new Set([...m.seen, ...items])) };
}

const add = (list: SetupId[], id: SetupId) => (list.includes(id) ? list : [...list, id]);
export const markTried = (m: Memory, id: SetupId): Memory => ({ ...m, tried: add(m.tried, id) });
export const markConfirmed = (m: Memory, id: SetupId): Memory => ({ ...m, confirmed: add(m.confirmed, id) });
export const markSkipped = (m: Memory, id: SetupId): Memory => ({ ...m, skipped: add(m.skipped, id) });

export const BANNER_PAUSE_MS = 7 * 24 * 3600 * 1000;

/** Aviso discreto no início: só quando falta algo essencial e não foi dispensado nos últimos 7 dias. */
export function bannerVisible(h: Health, m: Memory, now = Date.now()): boolean {
  if (h.missingEssential.length === 0) return false;
  return m.bannerDismissedAt === null || now - m.bannerDismissedAt >= BANNER_PAUSE_MS;
}

/** Texto do estado, para as listas. */
export function stateLabel(s: ItemState): string {
  return s === 'ok' ? tSetup('estado.pronto') : s === 'confirmar' ? tSetup('estado.por_confirmar') : tSetup('estado.falta');
}

/** Autorizações de execução do Perto de mim, iguais às de apps/chat/nearbyProto.ts (sem Google, o modo Bluetooth). */
export function bluetoothPermissions(sdk: number, hasGms: boolean): string[] {
  const BT = ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_ADVERTISE', 'android.permission.BLUETOOTH_CONNECT'];
  if (sdk >= 33) return hasGms ? [...BT, 'android.permission.NEARBY_WIFI_DEVICES'] : [...BT, 'android.permission.ACCESS_FINE_LOCATION'];
  if (sdk >= 31) return [...BT, 'android.permission.ACCESS_FINE_LOCATION'];
  return ['android.permission.ACCESS_FINE_LOCATION'];
}

/** Fotografias, vídeos e áudio: Android 13 ou seguinte por tipo; antes, a leitura do armazenamento. */
export function mediaPermissions(sdk: number): string[] {
  if (sdk >= 33) return ['android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_AUDIO'];
  return ['android.permission.READ_EXTERNAL_STORAGE'];
}

/** Autorizações de execução pedidas pela janela do Android em cada passo (vazio: o passo abre um ecrã das definições). */
export function runtimePermissions(id: SetupId, f: Facts): string[] {
  switch (id) {
    case 'notificacoes': return f.sdk >= 33 ? ['android.permission.POST_NOTIFICATIONS'] : [];
    case 'localizacao': return ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION'];
    case 'calendario': return ['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR'];
    case 'actividade': return f.sdk >= 29 ? ['android.permission.ACTIVITY_RECOGNITION'] : [];
    case 'bluetooth': return bluetoothPermissions(f.sdk, f.hasGms);
    case 'multimedia': return mediaPermissions(f.sdk);
    case 'camara': return ['android.permission.CAMERA'];
    default: return [];
  }
}

/** Uma ou duas linhas próprias da marca do telefone (Samsung, Huawei). */
export function deviceHints(id: SetupId, f: Facts): string[] {
  const out: string[] = [];
  switch (id) {
    case 'ecra_inicial':
      if (f.huawei) out.push(tSetup('dica.huawei_ecra_inicial'));
      if (f.samsung) out.push(tSetup('dica.samsung_ecra_inicial'));
      break;
    case 'definicoes_restritas':
      if (f.autoBlockerHint) out.push(tSetup('dica.bloqueio_automatico'));
      break;
    case 'acesso_notificacoes':
      if (f.samsung) out.push(tSetup('dica.samsung_acesso_notificacoes'));
      break;
    case 'acessibilidade':
      if (f.samsung) out.push(tSetup('dica.samsung_acessibilidade'));
      else if (f.huawei) out.push(tSetup('dica.huawei_acessibilidade'));
      break;
    case 'centro_proprio':
      if (f.samsung) out.push(tSetup('dica.samsung_centro'));
      else if (f.huawei) out.push(tSetup('dica.huawei_centro'));
      break;
    case 'bateria':
      if (f.samsung) out.push(tSetup('dica.samsung_bateria'));
      if (f.huawei) out.push(tSetup('dica.huawei_bateria'));
      break;
    case 'arranque':
      out.push(tSetup('dica.arranque'));
      break;
    case 'localizacao':
      if (!f.hasGms) out.push(tSetup('dica.sem_google_localizacao'));
      break;
    case 'bluetooth':
      if (!f.hasGms) out.push(tSetup('dica.sem_google_bluetooth'));
      break;
    case 'notificacoes':
      if (!f.hasGms && f.android) out.push(tSetup('dica.sem_google_avisos'));
      break;
    default:
      break;
  }
  return out;
}

/** Sequência ilustrada das definições restritas: onde tocar, ecrã a ecrã. */
export type GuideStep = { screen: string; tap: string; note?: string; /** The step is the three-dot menu (drawn as dots). */ dots?: boolean };

/** Screens are named as Android names them in the language the person chose (most phones match it). */
export function restrictedGuide(f: Facts): GuideStep[] {
  const service = f.accessibilityComponent ? tSetup('guia.acessibilidade') : tSetup('guia.acesso_notificacoes');
  return [
    { screen: service, tap: 'NOTHING', note: tSetup('guia.tente_ligar') },
    { screen: tSetup('guia.definicoes'), tap: tSetup('guia.aplicacoes') },
    { screen: tSetup('guia.aplicacoes'), tap: 'NOTHING' },
    { screen: 'NOTHING', tap: tSetup('guia.tres_pontos'), dots: true },
    { screen: tSetup('guia.menu'), tap: tSetup('guia.permitir_restritas'), note: tSetup('guia.confirme_pin') },
    { screen: service, tap: tSetup('guia.ligar_nothing') },
  ];
}

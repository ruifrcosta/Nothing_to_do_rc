/*
 * Configuração inicial e Estado das autorizações: regras puras, sem módulos nativos.
 * Decidem que passos existem neste telefone e nesta compilação, por que ordem aparecem, em que estado está
 * cada um, o que cada app autónoma precisa, quando o assistente abre sozinho e quando o aviso do início aparece.
 * A leitura do telefone fica em native.ts; os ecrãs em ui.tsx.
 */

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

export type Importance = 'essencial' | 'recomendado' | 'opcional';
/** ok: pronto. falta: por fazer. confirmar: o Android não deixa ler; a pessoa confirma que fez. */
export type ItemState = 'ok' | 'falta' | 'confirmar';

export type ItemDef = { id: SetupId; title: string; reason: string; importance: Importance; action: string };

export const ITEMS: Record<SetupId, ItemDef> = {
  ecra_inicial: { id: 'ecra_inicial', title: 'Ecrã inicial', reason: 'O botão de início do telefone passa a abrir o NOTHING.', importance: 'essencial', action: 'Escolher o NOTHING' },
  notificacoes: { id: 'notificacoes', title: 'Notificações', reason: 'Para os avisos do NOTHING e os controlos da música no ecrã de bloqueio.', importance: 'essencial', action: 'Permitir notificações' },
  definicoes_restritas: { id: 'definicoes_restritas', title: 'Definições restritas', reason: 'O Android bloqueia a acessibilidade e o acesso às notificações nas apps instaladas fora da loja até as permitir.', importance: 'essencial', action: 'Abrir informações da app' },
  acesso_notificacoes: { id: 'acesso_notificacoes', title: 'Acesso às notificações', reason: 'Para a Central mostrar as notificações e controlar a música de outras apps.', importance: 'essencial', action: 'Abrir Acesso às notificações' },
  acessibilidade: { id: 'acessibilidade', title: 'Controlo do telefone', reason: 'Para o FDAIE tocar, deslizar e escrever nas apps quando lhe pedir.', importance: 'recomendado', action: 'Abrir Acessibilidade' },
  bateria: { id: 'bateria', title: 'Bateria sem restrições', reason: 'Para o sistema não fechar o NOTHING em segundo plano.', importance: 'recomendado', action: 'Tirar as restrições' },
  arranque: { id: 'arranque', title: 'Arranque de apps', reason: 'Na Huawei, o gestor de arranque fecha o NOTHING se não o deixar correr sozinho.', importance: 'recomendado', action: 'Abrir Arranque de apps' },
  utilizacao: { id: 'utilizacao', title: 'Acesso de utilização', reason: 'Para sugerir apps conforme o uso que faz do telefone.', importance: 'opcional', action: 'Abrir Acesso de utilização' },
  alarmes: { id: 'alarmes', title: 'Alarmes e lembretes', reason: 'Para os avisos do jejum, das tarefas e da agenda chegarem à hora certa.', importance: 'recomendado', action: 'Permitir alarmes' },
  localizacao: { id: 'localizacao', title: 'Localização', reason: 'Para o tempo, os mapas e os lugares perto de si.', importance: 'recomendado', action: 'Permitir localização' },
  calendario: { id: 'calendario', title: 'Calendário', reason: 'Para ver e criar eventos na agenda e no widget do início.', importance: 'recomendado', action: 'Permitir calendário' },
  actividade: { id: 'actividade', title: 'Actividade física', reason: 'Para contar os passos com o sensor do telefone.', importance: 'recomendado', action: 'Permitir actividade física' },
  bluetooth: { id: 'bluetooth', title: 'Dispositivos próximos', reason: 'Para o Perto de mim encontrar telefones ao lado sem Internet.', importance: 'recomendado', action: 'Permitir dispositivos próximos' },
  saude_connect: { id: 'saude_connect', title: 'Health Connect', reason: 'Para ler passos, sono e ritmo cardíaco do relógio ou da pulseira.', importance: 'opcional', action: 'Abrir Health Connect' },
  instalar_apps: { id: 'instalar_apps', title: 'Instalar apps', reason: 'Para a NOTHING Store e as actualizações instalarem apps.', importance: 'recomendado', action: 'Permitir instalar apps' },
  vpn: { id: 'vpn', title: 'VPN do bloqueio de anúncios', reason: 'Autoriza a VPN local que bloqueia anúncios em todo o telefone. Nada sai do telefone.', importance: 'opcional', action: 'Autorizar a VPN' },
  ecra_completo: { id: 'ecra_completo', title: 'Alarme em ecrã completo', reason: 'Para o alarme do Relógio aparecer por cima do ecrã de bloqueio, com Adiar e Parar.', importance: 'recomendado', action: 'Permitir ecrã completo' },
  multimedia: { id: 'multimedia', title: 'Fotografias, vídeos e áudio', reason: 'Para os Ficheiros e a Galeria mostrarem o que está guardado no telefone.', importance: 'recomendado', action: 'Permitir acesso' },
  camara: { id: 'camara', title: 'Câmara', reason: 'Para fotografar refeições nas Calorias e juntar fotografias às Notas, com a câmara do próprio NOTHING.', importance: 'opcional', action: 'Permitir a câmara' },
  centro_proprio: { id: 'centro_proprio', title: 'Centro do NOTHING', reason: 'Puxar do topo do ecrã, em qualquer app, abre o centro de notificações e controlo com as cores do seu tema, em vez do painel do telefone.', importance: 'opcional', action: 'Ligar o centro' },
  modelo: { id: 'modelo', title: 'Modelo do FDAIE', reason: 'Descarregue um modelo para o FDAIE responder sem Internet.', importance: 'opcional', action: 'Escolher o modelo' },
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
  return s === 'ok' ? 'Pronto' : s === 'confirmar' ? 'Por confirmar' : 'Falta';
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
      if (f.huawei) out.push('Na Huawei: Definições, Apps, Apps predefinidas, Iniciador, e escolha NOTHING.');
      if (f.samsung) out.push('Na Samsung: Definições, Aplicações, Aplicações predefinidas, Aplicação inicial, e escolha NOTHING.');
      break;
    case 'definicoes_restritas':
      if (f.autoBlockerHint) out.push('Se não aparecer Permitir definições restritas, desligue o Bloqueio automático em Definições, Segurança e privacidade, Bloqueio automático, e tente de novo. Pode voltar a ligá-lo no fim.');
      break;
    case 'acesso_notificacoes':
      if (f.samsung) out.push('Na Samsung, ligue NOTHING na lista e confirme em Permitir.');
      break;
    case 'acessibilidade':
      if (f.samsung) out.push('Na Samsung: Acessibilidade, Aplicações instaladas, NOTHING, controlo do telefone pelo FDAIE, e ligue o interruptor.');
      else if (f.huawei) out.push('Na Huawei, procure NOTHING na lista de serviços instalados e ligue o interruptor.');
      break;
    case 'centro_proprio':
      if (f.samsung) out.push('Na Samsung: Acessibilidade, Aplicações instaladas, NOTHING, centro de notificações e controlo, e ligue o interruptor.');
      else if (f.huawei) out.push('Na Huawei: Acessibilidade, NOTHING, centro de notificações e controlo, e ligue o interruptor.');
      break;
    case 'bateria':
      if (f.samsung) out.push('Na Samsung: Aplicações, NOTHING, Bateria, e escolha Sem restrições.');
      if (f.huawei) out.push('Na Huawei, faça também o passo Arranque de apps.');
      break;
    case 'arranque':
      out.push('Em Arranque de apps, toque em NOTHING, desligue Gerir automaticamente e ligue as três opções.');
      break;
    case 'localizacao':
      if (!f.hasGms) out.push('Sem serviços Google, a posição vem do GPS e da rede do próprio telefone e pode demorar mais.');
      break;
    case 'bluetooth':
      if (!f.hasGms) out.push('Sem serviços Google, o Perto de mim usa o Bluetooth do telefone e só encontra telefones no mesmo modo.');
      break;
    case 'notificacoes':
      if (!f.hasGms && f.android) out.push('Os avisos do NOTHING são criados no próprio telefone e funcionam sem serviços Google.');
      break;
    default:
      break;
  }
  return out;
}

/** Sequência ilustrada das definições restritas: onde tocar, ecrã a ecrã. */
export type GuideStep = { screen: string; tap: string; note?: string };

export function restrictedGuide(f: Facts): GuideStep[] {
  const service = f.accessibilityComponent ? 'Acessibilidade' : 'Acesso às notificações';
  return [
    { screen: service, tap: 'NOTHING', note: 'Tente ligar. O Android mostra Definição restrita: toque em OK.' },
    { screen: 'Definições', tap: 'Aplicações' },
    { screen: 'Aplicações', tap: 'NOTHING' },
    { screen: 'NOTHING', tap: 'Três pontos, no canto de cima' },
    { screen: 'Menu', tap: 'Permitir definições restritas', note: 'Confirme com o PIN ou a impressão digital.' },
    { screen: service, tap: 'Ligar o NOTHING' },
  ];
}

// Permissões Android por módulo: o único sítio que diz o que cada app autónoma (NOTHING_APP=<nome>) pode declarar.
//
// Porque existe: o módulo nativo partilhado (modules/ponto) declara no seu manifesto tudo o que o launcher usa
// (Health Connect, calendário, localização, Bluetooth, câmara, alarmes...). Ao compilar, o Gradle junta esse manifesto
// ao da app, por isso retirar uma permissão só do manifesto da app não chega. A forma do Android para a tirar do
// resultado final é uma entrada <uses-permission android:name="..." tools:node="remove"/> no manifesto da app:
// plugins/withSolo.js escreve-a para cada permissão gerida que os módulos da app não precisam.
//
// Como ler:
//   GRUPOS     conjunto de permissões (e componentes nativos) de uma capacidade, com a razão;
//   MODULOS    id do módulo (apps/<app>/package.json, nothing.modulos) para os grupos que usa;
//   LAUNCHER   permissões que só o launcher usa: saem sempre das apps autónomas, excepto se um grupo as pedir;
//   BASE       permissões normais que todas as apps mantêm (não são geridas aqui).
// Uma permissão gerida (em GRUPOS ou LAUNCHER) só fica numa app autónoma se um dos seus módulos a pedir.
// Um módulo fora de MODULOS não pede nada. O launcher (sem NOTHING_APP) não passa por aqui e mantém tudo.
// Ao acrescentar uma permissão ao manifesto de modules/ponto, classifique-a aqui: o teste
// __tests__/permissoes-apps.test.ts falha enquanto não estiver num grupo, em LAUNCHER ou em BASE.

const A = (n) => `android.permission.${n}`;

const PREFIXO_SAUDE = 'android.permission.health.';

const GRUPOS = {
  localizacao: {
    motivo: 'Posição para os Mapas, a Família e o Perto de mim das Conversas (o Android 12 ou anterior exige-a para procurar telefones).',
    permissoes: [A('ACCESS_COARSE_LOCATION'), A('ACCESS_FINE_LOCATION')],
  },
  calendario: {
    motivo: 'Ler e criar eventos: Agenda, lembretes das Tarefas e do Bem-estar, estreias do Anime.',
    permissoes: [A('READ_CALENDAR'), A('WRITE_CALENDAR')],
  },
  alarmes_exactos: {
    motivo: 'Avisos à hora certa: Relógio, Agenda, Tarefas e Jejum (passo Alarmes e lembretes da configuração).',
    permissoes: [A('SCHEDULE_EXACT_ALARM')],
  },
  bateria: {
    motivo: 'Pedir para não ser fechada em segundo plano: alarmes do Relógio e partilha da Família.',
    permissoes: [A('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS')],
  },
  relogio: {
    motivo: 'Alarme do Relógio em ecrã completo, com serviço próprio e reposição depois de reiniciar.',
    permissoes: [A('USE_FULL_SCREEN_INTENT'), A('FOREGROUND_SERVICE_SYSTEM_EXEMPTED'), A('USE_EXACT_ALARM')],
    componentes: [['activity', 'relogio.AlarmActivity'], ['service', 'relogio.AlarmService'], ['receiver', 'relogio.ClockReceiver'], ['receiver', 'relogio.ClockBootReceiver']],
  },
  camara: {
    motivo: 'Fotografar com a câmara do NOTHING: refeições nas Calorias, fotografias nas Notas, nas Conversas e nos preços dos Mapas.',
    permissoes: [A('CAMERA')],
    componentes: [['activity', 'camara.CamaraActivity']],
  },
  microfone: {
    motivo: 'Notas de voz nas Conversas e ditado na Academia (reconhecimento de fala do telefone).',
    permissoes: [A('RECORD_AUDIO')],
  },
  multimedia: {
    motivo: 'Mostrar as fotografias, os vídeos e o áudio guardados no telefone: Ficheiros e Galeria.',
    permissoes: [A('READ_MEDIA_IMAGES'), A('READ_MEDIA_VIDEO'), A('READ_MEDIA_AUDIO'), A('READ_MEDIA_VISUAL_USER_SELECTED')],
  },
  perto: {
    motivo: 'Perto de mim das Conversas: encontrar telefones ao lado sem Internet (Nearby Connections por Bluetooth e Wi-Fi).',
    permissoes: [
      A('BLUETOOTH'), A('BLUETOOTH_ADMIN'), A('BLUETOOTH_SCAN'), A('BLUETOOTH_ADVERTISE'), A('BLUETOOTH_CONNECT'),
      A('NEARBY_WIFI_DEVICES'), A('CHANGE_WIFI_STATE'),
    ],
  },
  actividade: {
    motivo: 'Contar os passos com o sensor do telefone (Bem-estar da Saúde).',
    permissoes: [A('ACTIVITY_RECOGNITION')],
  },
  saude_connect: {
    motivo: 'Ler e escrever dados do Health Connect (relógios e pulseiras) na Saúde. A Play exige declaração para estas permissões.',
    permissoes: [
      'READ_STEPS', 'READ_HEART_RATE', 'READ_RESTING_HEART_RATE', 'READ_SLEEP', 'READ_EXERCISE', 'READ_TOTAL_CALORIES_BURNED',
      'READ_WEIGHT', 'READ_HYDRATION', 'WRITE_HYDRATION', 'WRITE_WEIGHT', 'WRITE_EXERCISE',
    ].map((n) => PREFIXO_SAUDE + n),
    prefixo: PREFIXO_SAUDE,
    componentes: [['activity', 'HealthPrivacyActivity'], ['activity', 'HealthPermissionUsage']],
  },
  familia: {
    motivo: 'Família com consentimento: localização em segundo plano com notificação visível, tempo de ecrã e ecrã de limite por cima das apps.',
    permissoes: [A('FOREGROUND_SERVICE_LOCATION'), A('ACCESS_BACKGROUND_LOCATION'), A('PACKAGE_USAGE_STATS'), A('SYSTEM_ALERT_WINDOW')],
    componentes: [['service', 'familia.FamiliaServico'], ['service', 'familia.FamiliaGuarda'], ['receiver', 'familia.FamiliaArranque']],
  },
  adblock: {
    motivo: 'Bloqueio de anúncios por DNS (VPN local e mosaico): Navegador e filtro da Família.',
    permissoes: [A('FOREGROUND_SERVICE_SPECIAL_USE')],
    componentes: [['service', 'AdBlockVpnService'], ['service', 'AdBlockTile']],
  },
};

/** Grupos por módulo. Evidência no código: ver a coluna de comentários. */
const MODULOS = {
  academy: ['microfone'], // apps/academia/voz.ts (ditado)
  calendar: ['calendario', 'alarmes_exactos'], // apps/agenda (expo-calendar)
  anime: ['calendario'], // apps/anime/lists.ts (estreias no calendário)
  chat: ['microfone', 'camara', 'perto', 'localizacao'], // apps/chat/voz.tsx, conversa.tsx (takePhoto), nearbyProto.ts
  family: ['localizacao', 'familia', 'adblock', 'bateria'], // apps/familia/partilha.tsx, packages/services/familia
  files: ['multimedia'], // apps/ficheiros
  gallery: ['multimedia'],
  maps: ['localizacao', 'camara'], // packages/services/geo/location.ts, apps/mapas/ecras/Comprar.tsx (takePhoto)
  browser: ['adblock'], // apps/navegador/tools.ts
  notes: ['camara'], // apps/notas/index.tsx (takePhoto)
  clock: ['relogio', 'alarmes_exactos', 'bateria'], // apps/relogio, packages/services/relogio
  health: ['saude_connect'], // apps/saude/health/connect.ts
  wellbeing: ['actividade', 'calendario'], // apps/saude/wellbeing/steps.tsx, reminders.ts
  fasting: ['alarmes_exactos'], // apps/saude/fasting/notify.ts
  calories: ['camara'], // apps/saude/calorias/index.tsx (takePhoto)
  tasks: ['calendario', 'alarmes_exactos'], // apps/tarefas/store.ts (lembretes como eventos com alarme)
};

/** Só o launcher: instalar e remover apps, fundo, painel, definições do sistema, acessibilidade. */
const LAUNCHER = [
  A('REQUEST_INSTALL_PACKAGES'), A('REQUEST_DELETE_PACKAGES'), A('UPDATE_PACKAGES_WITHOUT_USER_ACTION'),
  A('SET_WALLPAPER'), A('SET_WALLPAPER_HINTS'), A('EXPAND_STATUS_BAR'), A('WRITE_SETTINGS'), A('ACCESS_NOTIFICATION_POLICY'),
  'com.android.alarm.permission.SET_ALARM', A('SYSTEM_ALERT_WINDOW'), A('QUERY_ALL_PACKAGES'), A('BIND_ACCESSIBILITY_SERVICE'),
  A('RECORD_AUDIO'),
];

/** Permissões normais que todas as apps mantêm (rede, vibração, notificações, reprodução em segundo plano, bloqueio). */
const BASE = [
  A('INTERNET'), A('ACCESS_NETWORK_STATE'), A('ACCESS_WIFI_STATE'), A('MODIFY_AUDIO_SETTINGS'), A('RECEIVE_BOOT_COMPLETED'),
  A('WAKE_LOCK'), A('VIBRATE'), A('FOREGROUND_SERVICE'), A('FOREGROUND_SERVICE_MEDIA_PLAYBACK'), A('USE_BIOMETRIC'),
  A('POST_NOTIFICATIONS'), A('READ_EXTERNAL_STORAGE'), A('WRITE_EXTERNAL_STORAGE'),
];

/** Todas as permissões que este ficheiro controla. */
function geridas() {
  const s = new Set(LAUNCHER);
  for (const g of Object.values(GRUPOS)) for (const p of g.permissoes) s.add(p);
  return s;
}

/** Grupos de uma lista de módulos (ordem de GRUPOS, sem repetidos). extra junta grupos à mão; sem tira-os. */
function gruposDe(modulos = [], extra = [], sem = []) {
  const quer = new Set(extra);
  for (const m of modulos) for (const g of MODULOS[m] || []) quer.add(g);
  return Object.keys(GRUPOS).filter((g) => quer.has(g) && !sem.includes(g));
}

/**
 * O que uma app autónoma mantém e o que retira. Devolve:
 *   grupos       grupos mantidos;
 *   manter       permissões geridas que ficam;
 *   retirar      permissões geridas que saem (recebem tools:node="remove");
 *   componentes  componentes nativos de grupos que a app não usa (também saem).
 */
function planoDaApp(modulos = [], extra = [], sem = []) {
  const grupos = gruposDe(modulos, extra, sem);
  const manter = new Set();
  for (const g of grupos) for (const p of GRUPOS[g].permissoes) manter.add(p);
  const retirar = [...geridas()].filter((p) => !manter.has(p)).sort();
  const componentes = [];
  for (const [nome, g] of Object.entries(GRUPOS)) if (!grupos.includes(nome)) componentes.push(...(g.componentes || []));
  return { grupos, manter: [...manter].sort(), retirar, componentes, prefixosRetirar: grupos.includes('saude_connect') ? [] : [PREFIXO_SAUDE] };
}

module.exports = { GRUPOS, MODULOS, LAUNCHER, BASE, PREFIXO_SAUDE, geridas, gruposDe, planoDaApp };

/* Preparação comum: armazenamento em memória e módulo nativo do NOTHING ausente (como fora do Android). */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@nothing/native', () => ({ Ponto: null }));
// Módulos nativos de som e vídeo: os testes não tocam média.
jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioPlayer: jest.fn(() => ({})),
  useAudioPlayerStatus: jest.fn(() => ({})),
  createAudioPlayer: jest.fn(() => ({ play: jest.fn(), pause: jest.fn(), remove: jest.fn() })),
}));
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(() => ({})), VideoView: 'VideoView' }));
// motion.ts mede os fotogramas 4 s depois de carregar; nos testes esse temporizador fica num relógio falso e nunca corre.
jest.mock('@nothing/ui/motion', () => {
  jest.useFakeTimers();
  const actual = jest.requireActual('@nothing/ui/motion');
  jest.useRealTimers();
  return actual;
});
// SQLite (packages/core/db.ts): base vazia em memória, sem módulo nativo. Escritas não falham, leituras devolvem vazio.
// Um teste que precise de dados próprios pode substituir este mock com jest.mock('expo-sqlite', ...).
jest.mock('expo-sqlite', () => {
  const makeDb = () => ({
    execAsync: jest.fn(async () => {}),
    runAsync: jest.fn(async () => ({ lastInsertRowId: 0, changes: 0 })),
    getAllAsync: jest.fn(async () => []),
    getFirstAsync: jest.fn(async () => null),
    withTransactionAsync: jest.fn(async (fn) => { await fn(); }),
    closeAsync: jest.fn(async () => {}),
  });
  return { openDatabaseAsync: jest.fn(async () => makeDb()), openDatabaseSync: jest.fn(() => makeDb()) };
});

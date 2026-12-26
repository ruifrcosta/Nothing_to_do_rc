/** Testes unitários do NOTHING: só lógica pura, sem módulos nativos. */
module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  setupFiles: ['<rootDir>/__tests__/setup.js'],
  clearMocks: true,
};

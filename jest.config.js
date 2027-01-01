/** Testes unitários do NOTHING: só lógica pura, sem módulos nativos. */
const expoPreset = require('jest-expo/jest-preset');

module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  setupFiles: ['<rootDir>/__tests__/setup.js'],
  clearMocks: true,
  // As bibliotecas de criptografia do círculo FDAIE (@noble, @scure) só são publicadas como módulos ES:
  // o Babel do jest-expo tem de as transformar, como já faz ao React Native e ao Expo.
  transformIgnorePatterns: expoPreset.transformIgnorePatterns.map((p) => p.replace('(?!(.pnpm|', '(?!(.pnpm|@noble|@scure|')),
};

/*
 * Mantém o APK pequeno:
 * - só processadores de telefone e tablet (ARM de 32 e 64 bits);
 * - motor do modelo do FDAIE (llama.rn) só com três variantes: genérica, ARMv8 e ARMv8.2 com dotprod
 *   (a maioria dos telefones dos últimos anos). O llama.rn escolhe a melhor que existir no aparelho.
 */
const { withGradleProperties } = require('expo/config-plugins');

const PROPS = {
  reactNativeArchitectures: 'armeabi-v7a,arm64-v8a',
  rnllamaVariants: 'rnllama,rnllama_v8,rnllama_v8_2_dotprod',
};

module.exports = function withBuildSize(config) {
  return withGradleProperties(config, (c) => {
    for (const [key, value] of Object.entries(PROPS)) {
      c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === key));
      c.modResults.push({ type: 'property', key, value });
    }
    return c;
  });
};

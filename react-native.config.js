// Nas apps NOTHING autónomas (NOTHING_APP=<nome>) o modelo local (llama.rn) fica de fora: só o launcher o usa,
// e as bibliotecas nativas dele são a maior parte do tamanho do APK.
module.exports = {
  dependencies: process.env.NOTHING_APP ? { 'llama.rn': { platforms: { android: null, ios: null } } } : {},
};

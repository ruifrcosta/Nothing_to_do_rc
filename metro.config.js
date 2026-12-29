// Configuração do Metro. Sem NOTHING_APP é a do Expo, sem mudanças (launcher).
// Com NOTHING_APP=<nome> (app NOTHING autónoma), duas trocas fazem o pacote levar só essa app:
//   ./launcher/shell, importado por App.tsx, passa a ./solo/shell (moldura sem ecrã inicial nem camadas do launcher);
//   nothing-solo-app, importado por solo/shell.tsx, passa a apps/<nome> (a app e os seus módulos).
// scripts/verificar-autonomas.mjs segue as importações com as mesmas regras.
const path = require('path');
const fs = require('fs');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// expo-sqlite na pré-visualização web carrega o motor em WebAssembly (wa-sqlite.wasm) como recurso.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');
const app = process.env.NOTHING_APP;

if (app) {
  if (!/^[a-z]{2,20}$/.test(app)) throw new Error(`NOTHING_APP inválido: ${app}`);
  const dir = path.join(__dirname, 'apps', app);
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const entry = path.join(dir, pj.main || 'index.tsx');
  const appFile = path.join(__dirname, 'App.tsx');
  const upstream = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (moduleName === 'nothing-solo-app') return { type: 'sourceFile', filePath: entry };
    if (moduleName === './launcher/shell' && context.originModulePath === appFile) {
      return { type: 'sourceFile', filePath: path.join(__dirname, 'solo', 'shell.tsx') };
    }
    return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
  };
}

module.exports = config;

#!/usr/bin/env node
// Actualiza o pacote de factos do jogo Compatibilidades (apps/academia/conteudo/compatibilidades.json).
//
// O que faz sozinho:
//   1. lê os package.json instalados (expo, react-native, react, @supabase/supabase-js) e acerta a secção engines
//      e a linha do Expo SDK instalado (React Native, React, Node.js mínimo);
//   2. com --rede, lê o sdk-compatibility.json do repositório do Expo e o engines do pacote next no npm, e mostra
//      as diferenças para a tabela (não as escreve sem --escrever);
//   3. com --escrever, grava as mudanças, sobe a versão do pacote (AAAA.MM.n) e a data de verificação.
// O que fica para uma pessoa: confirmar as datas de fim do Node.js, as versões do Python do Django e as regras do
// Android nas páginas oficiais listadas em "fontes" (ou pelo Context7), porque não têm uma fonte em JSON estável.
//
// Uso: node scripts/academia/actualizar-compatibilidades.mjs [--rede] [--escrever]
// Mudar a versão do pacote invalida as rondas oficiais por terminar: o servidor recusa versões diferentes.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FICHEIRO = join(RAIZ, 'apps/academia/conteudo/compatibilidades.json');
const args = new Set(process.argv.slice(2));
const pacote = JSON.parse(readFileSync(FICHEIRO, 'utf8'));
const mudancas = [];

const lerPj = (nome) => {
  const f = join(RAIZ, 'node_modules', nome, 'package.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
};
const minimo = (range) => (/(\d+\.\d+\.\d+)/.exec(range ?? '') ?? [])[1] ?? null;

function acertar(alvo, campo, valor, onde) {
  if (valor == null || alvo[campo] === valor) return;
  mudancas.push(`${onde}.${campo}: ${alvo[campo] ?? '(vazio)'} -> ${valor}`);
  alvo[campo] = valor;
}

// 1. Pacotes instalados.
for (const nome of ['expo', 'react-native', '@supabase/supabase-js']) {
  const pj = lerPj(nome);
  if (!pj) continue;
  let e = pacote.engines.find((x) => x.pacote === nome);
  if (!e) { e = { pacote: nome, fonte: 'repo-instalado' }; pacote.engines.push(e); }
  acertar(e, 'versao', pj.version, `engines[${nome}]`);
  acertar(e, 'node', pj.engines?.node ?? null, `engines[${nome}]`);
  acertar(e, 'nodeMin', minimo(pj.engines?.node), `engines[${nome}]`);
}
const expo = lerPj('expo');
const rn = lerPj('react-native');
const react = lerPj('react');
if (expo && rn && react) {
  const sdk = Number(expo.version.split('.')[0]);
  const linha = pacote.expo.find((x) => x.sdk === sdk);
  if (!linha) console.log(`Aviso: o Expo SDK ${sdk} instalado não está na tabela. Junte a linha a partir do sdk-compatibility.json.`);
  else {
    acertar(linha, 'rn', rn.version.split('.').slice(0, 2).join('.'), `expo[${sdk}]`);
    acertar(linha, 'react', react.version, `expo[${sdk}]`);
  }
}

// 2. Fontes na rede (opcional).
if (args.has('--rede')) {
  try {
    const r = await fetch('https://raw.githubusercontent.com/expo/expo/main/packages/%40expo/sdk-compatibility/src/sdk-compatibility.json');
    const lista = await r.json();
    const entradas = Array.isArray(lista) ? lista : lista.versions ?? lista.sdks ?? [];
    for (const v of entradas) {
      const sdk = Number(String(v.sdk ?? '').split('.')[0]);
      const linha = pacote.expo.find((x) => x.sdk === sdk);
      if (!linha) { console.log(`Novo na fonte: Expo SDK ${sdk} (React Native ${v.runtime?.reactNative}, React ${v.runtime?.react}).`); continue; }
      acertar(linha, 'rn', v.runtime?.reactNative ?? null, `expo[${sdk}]`);
      acertar(linha, 'react', v.runtime?.react ?? null, `expo[${sdk}]`);
      acertar(linha, 'node', v.node?.minimumVersion ?? null, `expo[${sdk}]`);
    }
  } catch (e) { console.log(`Não consegui ler o sdk-compatibility.json: ${e.message}`); }
  try {
    const r = await fetch('https://registry.npmjs.org/next/latest');
    const n = await r.json();
    const major = Number(String(n.version).split('.')[0]);
    const linha = pacote.next.find((x) => x.versao === major);
    if (!linha) console.log(`Novo na fonte: Next.js ${major} (Node.js ${n.engines?.node}).`);
    else acertar(linha, 'node', minimo(n.engines?.node), `next[${major}]`);
  } catch (e) { console.log(`Não consegui ler o pacote next no npm: ${e.message}`); }
}

if (!mudancas.length) { console.log('Sem mudanças nos factos automáticos.'); process.exit(0); }
console.log(mudancas.map((m) => `  ${m}`).join('\n'));
if (!args.has('--escrever')) { console.log('Nada gravado. Repita com --escrever para gravar.'); process.exit(0); }
const hoje = new Date().toISOString().slice(0, 10);
const [a, m] = hoje.split('-');
const [va, vm, vn] = String(pacote.versao).split('.');
pacote.versao = va === a && vm === m ? `${a}.${m}.${Number(vn) + 1}` : `${a}.${m}.1`;
pacote.verificado = hoje;
writeFileSync(FICHEIRO, `${JSON.stringify(pacote, null, 2)}\n`);
console.log(`Gravado: versão ${pacote.versao}, verificado a ${hoje}. Corra os testes (npx jest academia) e confirme à mão os factos sem fonte em JSON.`);

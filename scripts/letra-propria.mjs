#!/usr/bin/env node
/*
 * Regista a letra própria do FDAIE. Ponha os ficheiros em assets/fonts com estes nomes (TTF de preferência, porque
 * o centro e o teclado nativos lêem TTF; OTF também serve para os ecrãs):
 *
 *   Propria-Regular.ttf   texto (obrigatório, ou o Display)
 *   Propria-Medium.ttf    texto médio: botões e linhas (opcional)
 *   Propria-Bold.ttf      texto a negrito e títulos leves (opcional)
 *   Propria-Display.ttf   títulos e números grandes (opcional)
 *   Propria-Italic.ttf    palavras de destaque em itálico estreito (opcional)
 *   Propria-Mono.ttf      etiquetas, datas e metadados (opcional)
 *
 * e corra `node scripts/letra-propria.mjs`. O guião lê o nome da família dentro do ficheiro e escreve
 * packages/core/temas/letraPropria.ts e packages/core/temas/letraPropriaFicheiros.ts. Sem ficheiros, volta a
 * deixar os dois vazios. `--verificar` só confirma que os ficheiros gerados batem certo com assets/fonts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(raiz, 'assets', 'fonts');
const PAPEIS = [['regular', 'Propria-Regular'], ['medio', 'Propria-Medium'], ['negrito', 'Propria-Bold'], ['display', 'Propria-Display'], ['italico', 'Propria-Italic'], ['mono', 'Propria-Mono']];

/** Nome da família na tabela "name" de um TTF ou OTF (16: família tipográfica; 1: família). */
export function nomeDaFamilia(buf) {
  try {
    const n = buf.readUInt16BE(4);
    for (let i = 0; i < n; i++) {
      const rec = 12 + i * 16;
      if (buf.toString('latin1', rec, rec + 4) !== 'name') continue;
      const off = buf.readUInt32BE(rec + 8);
      const count = buf.readUInt16BE(off + 2), strings = off + buf.readUInt16BE(off + 4);
      const achados = {};
      for (let j = 0; j < count; j++) {
        const r = off + 6 + j * 12;
        const plat = buf.readUInt16BE(r), id = buf.readUInt16BE(r + 6), len = buf.readUInt16BE(r + 8), o = buf.readUInt16BE(r + 10);
        if (id !== 1 && id !== 16) continue;
        const bytes = buf.subarray(strings + o, strings + o + len);
        let txt = '';
        if (plat === 3 || plat === 0) { for (let k = 0; k + 1 < bytes.length; k += 2) txt += String.fromCharCode(bytes.readUInt16BE(k)); }
        else txt = bytes.toString('latin1');
        if (txt.trim() && !achados[id]) achados[id] = txt.trim();
      }
      return achados[16] ?? achados[1] ?? null;
    }
  } catch {}
  return null;
}

function encontrar() {
  const out = {};
  for (const [papel, base] of PAPEIS) {
    for (const ext of ['ttf', 'otf']) {
      const f = path.join(dir, `${base}.${ext}`);
      if (fs.existsSync(f)) { out[papel] = { base, ficheiro: `${base}.${ext}`, ext }; break; }
    }
  }
  return out;
}

function gerar(achados) {
  const tem = (p) => !!achados[p];
  const fonte = achados.regular ?? achados.display;
  const nome = fonte ? (nomeDaFamilia(fs.readFileSync(path.join(dir, fonte.ficheiro))) ?? 'Letra própria').slice(0, 40) : null;
  const meta = fonte
    ? `{ nome: ${JSON.stringify(nome)}, regular: ${tem('regular')}, medio: ${tem('medio')}, negrito: ${tem('negrito')}, display: ${tem('display')}, italico: ${tem('italico')}, mono: ${tem('mono')} } as LetraPropria | null`
    : 'null as LetraPropria | null';
  const cab = fs.readFileSync(path.join(raiz, 'packages/core/temas/letraPropria.ts'), 'utf8').split('export const LETRA_PROPRIA')[0];
  const a = `${cab}export const LETRA_PROPRIA = ${meta};\n`;
  const linhas = fonte ? PAPEIS.filter(([p]) => tem(p)).map(([p]) => `  '${achados[p].base}': require('../../../assets/fonts/${achados[p].ficheiro}'),`) : [];
  const b = `/*
 * Ficheiros da letra própria, registados em App.tsx com os mesmos nomes que o React Native e o Kotlin procuram.
 * Escrito por \`node scripts/letra-propria.mjs\` (docs/PERSONALIZAR.md, secção Letra própria). Não editar à mão.
 * Vazio enquanto não houver ficheiros Propria-*.ttf ou Propria-*.otf em assets/fonts.
 */

export const FICHEIROS_LETRA_PROPRIA: Record<string, number> = {${linhas.length ? `\n${linhas.join('\n')}\n` : ''}};
`;
  return { a, b, nome, fonte, achados };
}

const r = gerar(encontrar());
const fa = path.join(raiz, 'packages/core/temas/letraPropria.ts');
const fb = path.join(raiz, 'packages/core/temas/letraPropriaFicheiros.ts');
if (process.argv.includes('--verificar')) {
  const ok = fs.readFileSync(fa, 'utf8') === r.a && fs.readFileSync(fb, 'utf8') === r.b;
  console.log(ok ? 'Letra própria: ficheiros gerados em dia.' : 'Letra própria: corra node scripts/letra-propria.mjs.');
  process.exit(ok ? 0 : 1);
}
fs.writeFileSync(fa, r.a);
fs.writeFileSync(fb, r.b);
if (!r.fonte) console.log('Sem ficheiros Propria-* em assets/fonts. A letra própria fica desligada.');
else {
  console.log(`Letra própria registada: ${r.nome}.`);
  for (const [p, base] of PAPEIS) console.log(`  ${base}: ${r.achados[p] ? r.achados[p].ficheiro : 'em falta'}`);
  if (Object.values(r.achados).some((x) => x.ext === 'otf')) console.log('Aviso: o centro e o teclado nativos preferem TTF; os ecrãs aceitam OTF.');
  if (!fs.readdirSync(dir).some((f) => /^(OFL|LICEN[CS]A)-Propria/i.test(f))) console.log('Aviso: junte a licença da letra em assets/fonts/LICENCA-Propria.txt.');
}

// Decide que apps NOTHING autónomas compilar (GitHub Actions, workflow apps-nothing.yml).
// Pedido manual (PEDIDO="notas pdf"): essas apps. Automático: apps com "publicar": true cuja versão ainda
// não tem lançamento (etiqueta <app>-v<versão>). Escreve apps=["..."] para $GITHUB_OUTPUT.
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const apps = readdirSync('apps').filter((a) => /^[a-z]{2,20}$/.test(a));
const meta = Object.fromEntries(apps.map((a) => [a, JSON.parse(readFileSync(`apps/${a}/package.json`, 'utf8'))]));
const tags = new Set(execFileSync('git', ['tag', '--list'], { encoding: 'utf8' }).split('\n').filter(Boolean));
const pedido = (process.env.PEDIDO || '').split(/[\s,]+/).filter(Boolean);

let out;
if (pedido.length) {
  const bad = pedido.filter((a) => !meta[a]);
  if (bad.length) { console.error(`Apps desconhecidas: ${bad.join(', ')}`); process.exit(1); }
  out = pedido;
} else {
  out = apps.filter((a) => meta[a].nothing?.publicar === true && !tags.has(`${a}-v${meta[a].version}`));
}
console.error(`A compilar: ${out.length ? out.join(', ') : 'nenhuma'}`);
console.log(`apps=${JSON.stringify(out)}`);

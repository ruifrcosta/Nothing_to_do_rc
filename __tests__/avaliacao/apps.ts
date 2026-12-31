import fs from 'fs';
import path from 'path';

/**
 * Carrega todas as apps NOTHING (cada uma regista as suas ferramentas). Uma app nova ainda sem ligação em
 * node_modules carrega pela pasta e, se ainda estiver a meio de ser criada, fica de fora.
 */
export function carregarApps() {
  const root = path.resolve(__dirname, '..', '..');
  for (const a of fs.readdirSync(path.join(root, 'apps')).filter((x) => fs.existsSync(path.join(root, 'apps', x, 'package.json')))) {
    const main = JSON.parse(fs.readFileSync(path.join(root, 'apps', a, 'package.json'), 'utf8')).main ?? 'index.tsx';
    if (!fs.existsSync(path.join(root, 'apps', a, main))) continue;
    const ligada = fs.existsSync(path.join(root, 'node_modules', '@nothing', `app-${a}`));
    // Uma app ligada tem de carregar (um erro é um erro); uma app nova, ainda por ligar, pode estar a meio.
    if (ligada) { require(`@nothing/app-${a}`); continue; }
    try { require(path.join(root, 'apps', a)); } catch { /* app em construção: fica de fora */ }
  }
}

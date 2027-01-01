// Gera licencas/NPM.md: licença e avisos de cada pacote npm de produção (package-lock.json, sem os de
// desenvolvimento), a partir dos ficheiros LICENSE e NOTICE de node_modules. Inclui ferramentas de compilação que não
// seguem no APK: a lista é mais larga do que o necessário, nunca mais curta. Pacotes com o mesmo texto de licença
// (tirando as linhas de copyright) ficam agrupados, com as linhas de copyright de cada um.
// Uso: node scripts/avisos-npm.mjs [--verificar]. Com --verificar sai com 1 se o ficheiro estiver desactualizado.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'licencas/NPM.md');

function textoDe(dir, re) {
  if (!existsSync(dir)) return '';
  const f = readdirSync(dir).find((n) => re.test(n));
  return f ? readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim() : '';
}

export function gerar() {
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
  const pkgs = Object.entries(lock.packages)
    .filter(([k, v]) => k.startsWith('node_modules/') && !v.dev && !v.devOptional && !v.link && !k.startsWith('node_modules/@nothing/'))
    .map(([k, v]) => {
      const dir = join(ROOT, k);
      return { nome: k.replace(/^.*node_modules\//, ''), versao: v.version ?? '', licenca: v.license ?? 'sem licença declarada', texto: textoDe(dir, /^(licen[cs]e|copying)(\.(md|txt))?$/i), aviso: textoDe(dir, /^notice(\.(md|txt))?$/i) };
    })
    .sort((a, b) => (a.nome + a.versao).localeCompare(b.nome + b.versao));
  const grupos = new Map();
  for (const p of pkgs) {
    const copyright = p.texto.split('\n').filter((l) => /^\s*(copyright\b|\(c\)|©)/i.test(l)).map((l) => l.trim());
    const corpo = p.texto.split('\n').filter((l) => !/^\s*(copyright\b|\(c\)|©)/i.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const chave = `${p.licenca}\n${corpo}`;
    if (!grupos.has(chave)) grupos.set(chave, { licenca: p.licenca, corpo, pacotes: [] });
    grupos.get(chave).pacotes.push({ ...p, copyright });
  }
  const linhas = ['# Licenças dos pacotes npm', '', 'Gerado por `node scripts/avisos-npm.mjs`. Não editar à mão.', '', `${pkgs.length} pacotes de produção do package-lock.json, em ${grupos.size} grupos com o mesmo texto de licença.`, ''];
  let n = 0;
  for (const g of grupos.values()) {
    n++;
    linhas.push(`## ${n}. ${g.licenca}`, '');
    for (const p of g.pacotes) {
      linhas.push(`- ${p.nome} ${p.versao}${p.copyright.length ? `: ${p.copyright.join(' ')}` : ''}`);
    }
    linhas.push('', g.corpo ? '```\n' + g.corpo.replace(/```/g, "'''") + '\n```' : 'O pacote não traz ficheiro de licença; vale a licença declarada no seu package.json.', '');
    for (const p of g.pacotes.filter((x) => x.aviso)) linhas.push(`Aviso (NOTICE) de ${p.nome}:`, '', '```\n' + p.aviso.replace(/```/g, "'''") + '\n```', '');
  }
  return linhas.join('\n') + '\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const novo = gerar();
  if (process.argv.includes('--verificar')) {
    const actual = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (actual !== novo) { console.error('licencas/NPM.md desactualizado. Correr node scripts/avisos-npm.mjs'); process.exit(1); }
    console.error('Licenças npm em dia.');
  } else {
    writeFileSync(OUT, novo);
    console.error(`licencas/NPM.md: ${novo.length} caracteres.`);
  }
}

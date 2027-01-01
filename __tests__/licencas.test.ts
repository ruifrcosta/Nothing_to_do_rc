/// <reference types="jest" />
// Avisos de terceiros (auditoria M10): JavaMail, OpenLayers, ol-mapbox-style, pdf.js e os pacotes npm.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { OL_VERSION, OLMS_VERSION } from '@nothing/app-mapas/vendor/openlayers';
import { PDFJS_VERSION } from '@nothing/app-pdf/viewer';

const ROOT = path.join(__dirname, '..');
const ler = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');

describe('avisos de terceiros', () => {
  const avisos = ler('THIRD_PARTY_NOTICES.md');
  test('JavaMail: licença dupla, aviso e textos integrais; o jar leva-os num caminho próprio', () => {
    expect(avisos).toMatch(/EPL-2\.0 OR GPL-2\.0 WITH Classpath-exception-2\.0/);
    expect(ler('licencas/javamail/LICENSE.md')).toMatch(/Eclipse Public License - v 2\.0/);
    expect(ler('licencas/javamail/NOTICE.md')).toMatch(/Notices for Jakarta Mail/);
    expect(ler('modules/ponto/android/build.gradle')).toMatch(/include 'META-INF\/LICENSE\.md', 'META-INF\/NOTICE\.md'\s*\n\s*eachFile \{ it\.path = "META-INF\/licencas\/jakarta-mail\//);
  });
  test('OpenLayers e ol-mapbox-style: versões iguais às embutidas e textos BSD-2 iguais aos dos pacotes', () => {
    expect(avisos).toContain(`OpenLayers ${OL_VERSION}`);
    expect(avisos).toContain(`ol-mapbox-style ${OLMS_VERSION}`);
    const ol = fs.readFileSync(path.join(ROOT, 'node_modules/ol/LICENSE.md'), 'utf8').trim();
    const olms = fs.readFileSync(path.join(ROOT, 'node_modules/ol-mapbox-style/LICENSE'), 'utf8').trim();
    expect(avisos).toContain(ol);
    expect(avisos).toContain(olms);
  });
  test('pdf.js: versão e licenças guardadas', () => {
    expect(avisos).toContain(`pdf.js ${PDFJS_VERSION}`);
    for (const f of ['LICENSE', 'cmaps-LICENSE', 'LICENSE_FOXIT', 'LICENSE_LIBERATION']) expect(fs.existsSync(path.join(ROOT, 'licencas/pdfjs', f))).toBe(true);
    expect(ler('licencas/pdfjs/LICENSE')).toMatch(/Apache License\s+Version 2\.0/);
  });
  test('licencas/NPM.md está em dia com o package-lock.json', () => {
    expect(() => execFileSync(process.execPath, ['scripts/avisos-npm.mjs', '--verificar'], { cwd: ROOT, stdio: 'pipe' })).not.toThrow();
    expect(ler('licencas/NPM.md')).toMatch(/- llama\.rn \d/);
  });
});

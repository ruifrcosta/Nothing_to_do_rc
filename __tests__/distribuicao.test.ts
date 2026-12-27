import { codeOf, latestNothingApps, nothingStatus } from '@nothing/app-store/nothingApps';
import { digestOf } from '../launcher/system';

const D = 'sha256:' + 'a'.repeat(64);
const asset = (app: string, digest = D) => ({ name: `nothing-${app}.apk`, digest, size: 1234, browser_download_url: `https://github.com/ruifrcosta/Nothing_to_do_rc/releases/download/${app}-v1/nothing-${app}.apk` });

describe('distribuição das apps NOTHING', () => {
  it('versionCode sobe com a versão (igual a app.config.js)', () => {
    expect(codeOf('1.0.0')).toBe(1000000);
    expect(codeOf('1.2.3')).toBe(1002003);
    expect(codeOf('2.0.0')).toBeGreaterThan(codeOf('1.999.999'));
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    expect(require('../app.config.js').codeOf('1.2.3')).toBe(1002003);
  });

  it('escolhe a última versão estável de cada app e ignora o resto', () => {
    const list = latestNothingApps([
      { tag_name: 'notas-v1.0.0', name: 'NOTHING Notas 1.0.0', assets: [asset('notas')] },
      { tag_name: 'notas-v1.2.0', name: 'NOTHING Notas 1.2.0', body: 'Pastas novas.\nOutro', assets: [asset('notas')] },
      { tag_name: 'notas-v2.0.0', prerelease: true, assets: [asset('notas')] },
      { tag_name: 'saude-v1.0.1', name: 'NOTHING Saúde 1.0.1', assets: [asset('saude', 'sem-resumo')] },
      { tag_name: 'v1.0.27', assets: [{ name: 'nothing.apk' }] },
      { tag_name: 'pdf-v1.0.0', assets: [{ ...asset('pdf'), browser_download_url: 'https://exemplo.com/nothing-pdf.apk' }] },
    ]);
    expect(list.map((r) => `${r.app}@${r.version}`)).toEqual(['notas@1.2.0']);
    expect(list[0]).toMatchObject({ pkg: 'com.osam.nothing.notas', name: 'NOTHING Notas', notes: 'Pastas novas.', sha256: 'a'.repeat(64) });
  });

  it('estado de instalação', () => {
    const [r] = latestNothingApps([{ tag_name: 'notas-v1.2.0', assets: [asset('notas')] }]);
    expect(nothingStatus(r, null).kind).toBe('not-installed');
    expect(nothingStatus(r, { vc: 1000000, v: '1.0.0' })).toEqual({ kind: 'update', from: '1.0.0' });
    expect(nothingStatus(r, { vc: 1002000, v: '1.2.0' }).kind).toBe('installed');
  });

  it('o launcher só aceita resumos SHA-256 válidos do GitHub', () => {
    expect(digestOf({ digest: D })).toBe('a'.repeat(64));
    expect(digestOf({ digest: 'md5:abc' })).toBeNull();
    expect(digestOf(null)).toBeNull();
  });
});

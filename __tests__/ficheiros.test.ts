/// <reference types="jest" />
/**
 * Ficheiros e Galeria do NOTHING (apps/ficheiros): ordenação natural (igual a ficheiros/FileRules.kt), nomes válidos,
 * grupos por dia, tamanhos, para onde abre cada ficheiro, limites da ampliação e as ferramentas sem módulo nativo.
 */
import {
  TABS, clampPan, clampScale, cleanName, containSize, dayTitle, extension, fmtDuration, fmtSize, folderName, groupByDay, itemLine, mediaSort,
  naturalCompare, openTarget, rows, sortEntries, utf8Length,
} from '@nothing/app-ficheiros/logic';
import { getTool, runTool } from '@nothing/services/agente/tools';
import '@nothing/app-ficheiros/tools';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));

const e = (name: string, size = 0, modified = 0, dir = false) => ({ name, size, modified, dir });

describe('ficheiros: ordenação', () => {
  const list = [e('foto 10.jpg', 300, 3), e('Foto 2.jpg', 100, 5), e('ávila.pdf', 50, 1), e('Documentos', 0, 9, true), e('zebra.txt', 10, 2), e('Avião', 0, 4, true)];

  it('pastas primeiro e ordem natural sem acentos nem maiúsculas (como no Android)', () => {
    expect(sortEntries(list, 'nome', true).map((x) => x.name)).toEqual(['Avião', 'Documentos', 'ávila.pdf', 'Foto 2.jpg', 'foto 10.jpg', 'zebra.txt']);
    const desc = sortEntries(list, 'nome', false).map((x) => x.name);
    expect(desc.slice(0, 2)).toEqual(['Documentos', 'Avião']);
    expect(desc[desc.length - 1]).toBe('ávila.pdf');
  });

  it('por tamanho e por data', () => {
    expect(sortEntries(list, 'tamanho', false).filter((x) => !x.dir).map((x) => x.name)).toEqual(['foto 10.jpg', 'Foto 2.jpg', 'ávila.pdf', 'zebra.txt']);
    expect(sortEntries(list, 'data', false).filter((x) => !x.dir)[0].name).toBe('Foto 2.jpg');
    expect(naturalCompare('img007', 'img10')).toBeLessThan(0);
    expect(naturalCompare('a2', 'a2')).toBe(0);
  });

  it('ordem pedida ao MediaStore', () => {
    expect(mediaSort('data', false)).toBe('data');
    expect(mediaSort('data', true)).toBe('data-asc');
    expect(mediaSort('nome', true)).toBe('nome');
    expect(mediaSort('nome', false)).toBe('nome-desc');
    expect(mediaSort('tamanho', false)).toBe('tamanho');
  });
});

describe('ficheiros: nomes', () => {
  it('mantém a extensão, tira barras e recusa nomes impossíveis', () => {
    expect(cleanName('Férias', 'IMG_001.jpg')).toBe('Férias.jpg');
    expect(cleanName('notas.txt', 'a.md')).toBe('notas.txt');
    expect(cleanName('a/b\\c\u0007', 'x.png')).toBe('abc.png');
    expect(cleanName('   ', 'x')).toBeNull();
    expect(cleanName('..', 'x')).toBeNull();
    expect(cleanName('é'.repeat(200), 'x.jpg')).toBeNull();
    expect(utf8Length('é')).toBe(2);
    expect(extension('Relatório.Final.PDF')).toBe('pdf');
    expect(extension('.bashrc')).toBe('');
  });

  it('pastas do NOTHING', () => {
    expect(folderName('Viagem a Benguela!')).toBe('Viagem a Benguela');
    expect(folderName('///')).toBeNull();
  });
});

describe('ficheiros: apresentação', () => {
  const now = new Date(2026, 11, 29, 15).getTime();

  it('tamanhos e durações', () => {
    expect(fmtSize(0)).toBe('0 B');
    expect(fmtSize(812)).toBe('812 B');
    expect(fmtSize(4300)).toBe('4,2 KB');
    expect(fmtSize(13 * 1024 * 1024)).toBe('13 MB');
    expect(fmtSize(1.5 * 1024 ** 3)).toBe('1,5 GB');
    expect(fmtDuration(7000)).toBe('0:07');
    expect(fmtDuration(185000)).toBe('3:05');
    expect(fmtDuration(3729000)).toBe('1:02:09');
  });

  it('títulos dos dias e grupos da galeria', () => {
    expect(dayTitle(now - 3600000, now)).toBe('Hoje');
    expect(dayTitle(now - 86400000, now)).toBe('Ontem');
    expect(dayTitle(new Date(2026, 11, 26).getTime(), now)).toBe('Sábado');
    expect(dayTitle(new Date(2026, 4, 3).getTime(), now)).toBe('3 de maio');
    expect(dayTitle(new Date(2025, 4, 3).getTime(), now)).toBe('Maio de 2025');
    const items = [
      { id: 'a', taken: now - 1000, modified: 0 },
      { id: 'b', taken: 0, modified: now - 2000 },
      { id: 'c', taken: now - 86400000, modified: now },
    ];
    expect(groupByDay(items, now).map((g) => [g.title, g.items.map((x) => x.id)])).toEqual([['Hoje', ['a', 'b']], ['Ontem', ['c']]]);
    expect(rows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('linha de cada ficheiro', () => {
    expect(itemLine({ size: 2048, modified: now, duration: 185000, width: 0, height: 0, mime: 'audio/mpeg' }, now)).toBe('2,0 KB, hoje, 3:05');
    expect(itemLine({ size: 10, modified: now, duration: 0, width: 4000, height: 3000, mime: 'image/jpeg' }, now)).toBe('10 B, hoje, 4000 x 3000');
  });

  it('separadores', () => {
    expect(TABS.map((t) => t.id)).toEqual(['galeria', 'videos', 'audio', 'documentos', 'transferencias', 'pastas']);
  });
});

describe('ficheiros: onde abre cada ficheiro (sempre dentro do NOTHING)', () => {
  const all = () => true;
  const none = () => false;
  it('no launcher: PDF na app PDF, áudio na Música', () => {
    expect(openTarget({ mime: 'image/jpeg', name: 'a.jpg' }, all)).toBe('imagem');
    expect(openTarget({ mime: 'video/mp4', name: 'a.mp4' }, all)).toBe('video');
    expect(openTarget({ mime: 'application/pdf', name: 'a.pdf' }, all)).toBe('pdf-app');
    expect(openTarget({ mime: 'audio/mpeg', name: 'a.mp3' }, all)).toBe('musica');
    expect(openTarget({ mime: '', name: 'b.PDF' }, all)).toBe('pdf-app');
    expect(openTarget({ mime: 'application/zip', name: 'a.zip' }, all)).toBe('partilhar');
  });
  it('na app autónoma: leitor de PDF nativo e leitor de áudio do NOTHING', () => {
    expect(openTarget({ mime: 'application/pdf', name: 'a.pdf' }, none)).toBe('pdf-interno');
    expect(openTarget({ mime: 'audio/ogg', name: 'a.ogg' }, none)).toBe('audio-interno');
  });
});

describe('ficheiros: ampliação das fotografias', () => {
  it('contain e limites do deslocamento', () => {
    expect(containSize(4000, 3000, 400, 800)).toEqual({ w: 400, h: 300 });
    expect(containSize(0, 0, 400, 800)).toEqual({ w: 400, h: 800 });
    // Sem ampliação não se move.
    expect(clampPan(1, 50, 50, 400, 300, 400, 800)).toEqual({ x: 0, y: 0 });
    // Ampliada 2x: pode mover até metade do excesso.
    expect(clampPan(2, 999, -999, 400, 300, 400, 800)).toEqual({ x: 200, y: 0 });
    expect(clampPan(4, -999, 999, 400, 300, 400, 800)).toEqual({ x: -600, y: 200 });
    expect(clampScale(0.5)).toBe(1);
    expect(clampScale(9)).toBe(5);
  });
});

describe('ficheiros: ferramentas do FDAIE sem módulo nativo', () => {
  it('lê as frases e responde sem lançar erro', async () => {
    expect(getTool('ficheiros.recentes.listar')!.match!('últimas fotografias')).toEqual({ tipo: 'fotografias' });
    expect(getTool('ficheiros.recentes.listar')!.match!('downloads recentes')).toEqual({ tipo: 'transferencias' });
    expect(getTool('ficheiros.ficheiro.procurar')!.match!('procura o ficheiro contrato')).toEqual({ pesquisa: 'contrato' });
    const r = await runTool('ficheiros.recentes.listar', {});
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/app instalada no Android/);
    expect((await runTool('ficheiros.ficheiro.procurar', { pesquisa: 'a' })).text).toMatch(/duas letras/);
  });
});

describe('ficheiros: configuração inicial', () => {
  const { NO_FACTS, needsForApp, mediaPermissions, runtimePermissions } = require('@nothing/services/setup/logic');
  it('pede fotografias, vídeos e áudio pela janela do Android, por tipo no Android 13 ou seguinte', () => {
    expect(mediaPermissions(34)).toEqual(['android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_AUDIO']);
    expect(mediaPermissions(29)).toEqual(['android.permission.READ_EXTERNAL_STORAGE']);
    const f = { ...NO_FACTS, android: true, sdk: 34, soloApp: 'ficheiros', providers: ['multimedia'] };
    expect(needsForApp('ficheiros', f)).toEqual(['multimedia']);
    expect(runtimePermissions('multimedia', f)).toEqual(mediaPermissions(34));
    expect(runtimePermissions('camara', f)).toEqual(['android.permission.CAMERA']);
    // Nunca o acesso a todos os ficheiros.
    expect(JSON.stringify([mediaPermissions(34), mediaPermissions(29)])).not.toMatch(/MANAGE_EXTERNAL_STORAGE/);
  });
});

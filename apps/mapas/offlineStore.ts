/*
 * Pacotes sem rede no telefone. Mosaicos vectoriais do OpenFreeMap num ficheiro SQLite por pacote (tabela como a
 * do MBTiles, linha em esquema XYZ), descarregados por partes dentro dos termos do OpenFreeMap (offline.ts), e, para
 * zonas do tamanho de uma cidade, o índice de pesquisa e o grafo de estradas (Overpass) em ficheiros JSON.
 * Nada disto corre na pré-visualização web.
 */
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import * as FS from 'expo-file-system/legacy';
import { getJson } from '@nothing/core/http';
import { bytesParaBase64 } from '@nothing/services/mapas/base64';
import { mosaicosDaParte, PARALELO_MAX, planear, type Parte, type PacoteGuardado } from '@nothing/services/mapas/offline';
import { criarIndice, perguntaOverpass, type Indice } from '@nothing/services/mapas/pesquisaLocal';
import { grafoDeElementos, perguntaGrafo } from '@nothing/services/mapas/grafoOsm';
import type { GrafoJson } from '@nothing/services/mapas/grafo';
import type { Caixa } from '@nothing/services/mapas/geo';
import { VECTOR } from '@nothing/services/mapas/fontes';
import { armazem } from './estado';
import { overpassJson } from './rede';

const AGENTE = 'NOTHING-Mapas/2.0 (Android; https://github.com/ruifrcosta/Nothing_to_do_rc)';
export const disponivel = Platform.OS !== 'web';
const DIR = (FS.documentDirectory ?? '') + 'mapas/';
const nomeDb = (id: string) => `mapas-${id}.db`;

export const pacotes = armazem<PacoteGuardado[]>('maps:pacotes', [], (v) => (Array.isArray(v) ? (v as PacoteGuardado[]) : []));
const dbs = new Map<string, Promise<SQLite.SQLiteDatabase>>();

function abrir(id: string) {
  let p = dbs.get(id);
  if (!p) {
    p = SQLite.openDatabaseAsync(nomeDb(id)).then(async (d) => {
      await d.execAsync('create table if not exists tiles (z integer, x integer, y integer, data blob, primary key (z, x, y))');
      return d;
    });
    dbs.set(id, p);
  }
  return p;
}

let modelo: string | null = null;
/** Modelo dos endereços dos mosaicos, lido do TileJSON do OpenFreeMap (muda a cada versão do planeta). */
async function modeloMosaicos(): Promise<string> {
  if (modelo) return modelo;
  const tj = await getJson<{ tiles?: string[] }>(VECTOR.url, { ttlMs: 6 * 3600_000, headers: { 'User-Agent': AGENTE } });
  if (!tj.tiles?.[0]) throw new Error('TileJSON sem mosaicos');
  modelo = tj.tiles[0];
  return modelo;
}

export type Progresso = { feitos: number; total: number; bytes: number };

/** Cria o registo de um pacote novo com as partes já planeadas. */
export function novoPacote(nome: string, caixa: Caixa, zMin: number, zMax: number): { pacote: PacoteGuardado; partes: Parte[] } {
  const partes = planear(caixa, zMin, zMax);
  const area = (caixa[2] - caixa[0]) * (caixa[3] - caixa[1]);
  const pacote: PacoteGuardado = {
    id: `${Date.now().toString(36)}`, nome, caixa, zMin, zMax, mosaicos: partes.reduce((s, p) => s + p.mosaicos, 0), bytes: 0, criado: Date.now(),
    partesFeitas: 0, partesTotal: partes.length, comPesquisa: area <= 0.25, comRotas: area <= 0.09,
  };
  pacotes.escrever([pacote, ...pacotes.agora()]);
  return { pacote, partes };
}

const actualizar = (id: string, patch: Partial<PacoteGuardado>) => pacotes.escrever(pacotes.agora().map((p) => (p.id === id ? { ...p, ...patch } : p)));

/**
 * Descarrega uma parte (cada parte é um toque da pessoa). Até 4 pedidos ao mesmo tempo, com o agente da app.
 * Os mosaicos que já existem não se pedem outra vez.
 */
export async function descarregarParte(p: PacoteGuardado, parte: Parte, aoProgresso: (x: Progresso) => void, cancelado: () => boolean): Promise<Progresso> {
  const d = await abrir(p.id);
  const url = await modeloMosaicos();
  const lista = [...mosaicosDaParte(parte)];
  const prog: Progresso = { feitos: 0, total: lista.length, bytes: 0 };
  let i = 0;
  const trabalhador = async () => {
    while (i < lista.length && !cancelado()) {
      const [z, x, y] = lista[i++];
      const ja = await d.getFirstAsync<{ n: number }>('select length(data) as n from tiles where z = ? and x = ? and y = ?', [z, x, y]);
      if (!ja) {
        try {
          const r = await fetch(url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { headers: { 'User-Agent': AGENTE } });
          if (r.ok) {
            const b = new Uint8Array(await r.arrayBuffer());
            await d.runAsync('insert or replace into tiles (z, x, y, data) values (?, ?, ?, ?)', [z, x, y, b]);
            prog.bytes += b.length;
          }
        } catch {}
      }
      prog.feitos++;
      if (prog.feitos % 10 === 0 || prog.feitos === prog.total) aoProgresso({ ...prog });
    }
  };
  await Promise.all(Array.from({ length: PARALELO_MAX }, trabalhador));
  if (!cancelado()) {
    const actual = pacotes.agora().find((x) => x.id === p.id) ?? p;
    actualizar(p.id, { partesFeitas: Math.min(actual.partesTotal, actual.partesFeitas + 1), bytes: actual.bytes + prog.bytes });
  }
  return prog;
}

const ficheiro = (id: string, tipo: 'indice' | 'grafo') => `${DIR}${id}-${tipo}.json`;

/** Índice de pesquisa e grafo de estradas (Overpass), para zonas pequenas. */
export async function descarregarExtras(p: PacoteGuardado): Promise<{ lugares: number; nos: number }> {
  await FS.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
  let lugares = 0, nos = 0;
  if (p.comPesquisa) {
    const r = await overpassJson<{ elements?: any[] }>(perguntaOverpass(p.caixa), 0, 95000);
    const ind = criarIndice(r.elements ?? [], p.caixa);
    lugares = ind.lugares.length;
    await FS.writeAsStringAsync(ficheiro(p.id, 'indice'), JSON.stringify(ind));
  }
  if (p.comRotas) {
    const r = await overpassJson<{ elements?: any[] }>(perguntaGrafo(p.caixa, 'carro'), 0, 125000);
    const g = grafoDeElementos(r.elements ?? [], 'carro');
    nos = g.nos.length;
    await FS.writeAsStringAsync(ficheiro(p.id, 'grafo'), JSON.stringify(g));
  }
  return { lugares, nos };
}

async function lerJson<T>(caminho: string): Promise<T | null> {
  try { return JSON.parse(await FS.readAsStringAsync(caminho)) as T; } catch { return null; }
}
export const lerIndice = (id: string) => lerJson<Indice>(ficheiro(id, 'indice'));
export const lerGrafo = (id: string) => lerJson<GrafoJson>(ficheiro(id, 'grafo'));

/** Mosaico guardado em base64, do primeiro pacote completo que o tem, ou null. */
export async function lerMosaico(z: number, x: number, y: number): Promise<string | null> {
  if (!disponivel) return null;
  for (const p of pacotes.agora()) {
    if (z < p.zMin || z > p.zMax) continue;
    try {
      const d = await abrir(p.id);
      const r = await d.getFirstAsync<{ data: Uint8Array }>('select data from tiles where z = ? and x = ? and y = ?', [z, x, y]);
      if (r?.data) return bytesParaBase64(r.data);
    } catch {}
  }
  return null;
}

export async function apagarPacote(id: string) {
  const d = dbs.get(id);
  dbs.delete(id);
  if (d) await (await d).closeAsync().catch(() => {});
  await SQLite.deleteDatabaseAsync(nomeDb(id)).catch(() => {});
  await FS.deleteAsync(ficheiro(id, 'indice'), { idempotent: true }).catch(() => {});
  await FS.deleteAsync(ficheiro(id, 'grafo'), { idempotent: true }).catch(() => {});
  pacotes.escrever(pacotes.agora().filter((p) => p.id !== id));
}

export async function espacoLivre(): Promise<number | null> {
  if (!disponivel) return null;
  return FS.getFreeDiskStorageAsync().catch(() => null);
}

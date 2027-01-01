import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { load, save } from '@nothing/core/storage';
import type { InstalledApp } from '@nothing/native';
import { ARRUMACAO_ORIGEM, normalizarArrumacao, type Arrumacao } from './categorias';
import { PontoGaveta, type MetaApp } from './nativo';

/*
 * Estado guardado da gaveta por categorias: a arrumação (modo, mosaicos do topo, escolhas, nomes, categorias
 * escondidas e ordem) e os dados nativos das apps (categoria do Android e data de instalação), em cache no
 * telefone. Os dados nativos só são pedidos para pacotes novos: abrir a gaveta com 200 apps não volta a ler o
 * PackageManager, e instalar uma app lê só essa.
 */

const CHAVE = 'gaveta:arrumacao';
const CHAVE_META = 'gaveta:meta';

let arrumacao: Arrumacao | null = null;
const ouvintes = new Set<(a: Arrumacao) => void>();

export async function getArrumacao(): Promise<Arrumacao> {
  if (!arrumacao) arrumacao = normalizarArrumacao(await load<unknown>(CHAVE, ARRUMACAO_ORIGEM));
  return arrumacao;
}

/** Muda a arrumação (com um objecto parcial ou uma função) e avisa a gaveta e o Personalizar. */
export async function setArrumacao(p: Partial<Arrumacao> | ((a: Arrumacao) => Arrumacao)) {
  const cur = await getArrumacao();
  arrumacao = normalizarArrumacao(typeof p === 'function' ? p(cur) : { ...cur, ...p });
  await save(CHAVE, arrumacao);
  ouvintes.forEach((l) => l(arrumacao!));
}

export function useArrumacao(): Arrumacao {
  const [a, setA] = useState<Arrumacao>(arrumacao ?? ARRUMACAO_ORIGEM);
  useEffect(() => {
    ouvintes.add(setA);
    getArrumacao().then(setA).catch(() => {});
    return () => { ouvintes.delete(setA); };
  }, []);
  return a;
}

/* ---------------------------------------------------------------- dados nativos das apps */

/**
 * Junta os dados já guardados com os novos e tira os pacotes que já não estão instalados. Devolve o mesmo
 * objecto quando nada muda, para não redesenhar a gaveta.
 */
export function juntarMeta(guardada: Record<string, MetaApp>, nova: Record<string, MetaApp>, instalados: string[]): Record<string, MetaApp> {
  const ficam = new Set(instalados);
  let mudou = false;
  const out: Record<string, MetaApp> = {};
  for (const [k, v] of Object.entries(guardada)) { if (ficam.has(k)) out[k] = v; else mudou = true; }
  for (const [k, v] of Object.entries(nova)) {
    if (!v || typeof v.c !== 'number') continue;
    const o = out[k];
    if (!o || o.c !== v.c || o.i !== v.i || o.s !== v.s) { out[k] = { c: v.c, i: Number(v.i) || 0, s: !!v.s }; mudou = true; }
  }
  return mudou ? out : guardada;
}

/** Pacotes que ainda não têm dados. */
export const emFalta = (meta: Record<string, MetaApp>, pacotes: string[]) => [...new Set(pacotes)].filter((p) => !(p in meta));

let meta: Record<string, MetaApp> | null = null;
let aPedir: Promise<void> | null = null;
const ouvintesMeta = new Set<(m: Record<string, MetaApp>) => void>();

async function actualizarMeta(pacotes: string[]) {
  if (!meta) meta = await load<Record<string, MetaApp>>(CHAVE_META, {});
  const falta = emFalta(meta, pacotes);
  let nova: Record<string, MetaApp> = {};
  if (falta.length && PontoGaveta) { try { nova = await PontoGaveta.appMeta(falta); } catch { nova = {}; } }
  const junta = juntarMeta(meta, nova, pacotes);
  if (junta !== meta) {
    meta = junta;
    save(CHAVE_META, junta).catch(() => {});
    ouvintesMeta.forEach((l) => l(junta));
  }
}

/** Dados nativos das apps instaladas; pede os que faltam quando a lista de apps muda (instalar, remover). */
export function useMetaApps(apps: InstalledApp[]): Record<string, MetaApp> {
  const [m, setM] = useState<Record<string, MetaApp>>(meta ?? demoMeta() ?? {});
  const assinatura = apps.length ? `${apps.length}:${apps[0].package}:${apps[apps.length - 1].package}` : '0';
  useEffect(() => {
    ouvintesMeta.add(setM);
    const demo = demoMeta();
    if (demo) { setM(demo); return () => { ouvintesMeta.delete(setM); }; }
    if (apps.length || meta) {
      const run = () => actualizarMeta(apps.map((a) => a.package));
      aPedir = (aPedir ?? Promise.resolve()).then(run, run);
    }
    return () => { ouvintesMeta.delete(setM); };
  }, [assinatura]); // eslint-disable-line react-hooks/exhaustive-deps
  return m;
}

/* ---------------------------------------------------------------- pré-visualização web */

type Demo = { apps: InstalledApp[]; meta?: Record<string, MetaApp>; usage?: Record<string, number>; previstas?: string[] };
/**
 * Só na exportação web, para capturas e revisão: uma página pode pôr em window.__gavetaDemo uma lista de apps
 * a fingir de instaladas. No Android nunca é lido.
 */
export function demo(): Demo | null {
  if (Platform.OS !== 'web') return null;
  const d = (globalThis as { __gavetaDemo?: Demo }).__gavetaDemo;
  return d && Array.isArray(d.apps) ? d : null;
}
const demoMeta = () => demo()?.meta ?? null;

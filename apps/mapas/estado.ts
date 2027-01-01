/*
 * Estado dos Mapas guardado no telefone: preferências (camadas, voz, consentimento), lugares guardados com listas,
 * relatos feitos aqui, amostras da multidão à espera de envio e rotas guardadas para usar sem rede.
 * Cada peça é um pequeno armazém com subscrição, lido pelos ecrãs com useArmazem.
 */
import { useEffect, useState } from 'react';
import { load, save } from '@nothing/core/storage';
import { guardarRota, type RotaGuardada } from '@nothing/services/mapas/offline';
import { activo, novoToken, type Amostra, type Relato } from '@nothing/services/mapas/multidao';
import type { Rota } from '@nothing/services/mapas/rotas';
import { CUSTOS_OMISSAO, type ModoOrdem, type RelatoPreco } from '@nothing/services/mapas/precos';
import type { Anuncio } from '@nothing/services/mapas/imoveis';
import { limparGuardados, type Guardado } from './logica';

export function armazem<T>(chave: string, inicial: T, limpar: (v: unknown) => T = (v) => (v ?? inicial) as T) {
  let valor = inicial;
  let lido = false;
  const subs = new Set<(v: T) => void>();
  const ler = async (): Promise<T> => {
    if (!lido) { valor = limpar(await load<unknown>(chave, inicial)); lido = true; subs.forEach((f) => f(valor)); }
    return valor;
  };
  const escrever = (v: T) => { valor = v; lido = true; save(chave, v); subs.forEach((f) => f(v)); };
  const usar = (): T => {
    const [v, setV] = useState(valor);
    useEffect(() => { subs.add(setV); ler().then(setV).catch(() => {}); return () => { subs.delete(setV); }; }, []);
    return v;
  };
  return { ler, escrever, usar, agora: () => valor };
}

export type Prefs = {
  estilo: 'tema' | 'claro' | 'escuro';
  satelite: 'nenhum' | 'gibs' | 'eox';
  relevo: boolean;
  relatosNoMapa: boolean;
  transito: boolean;
  /** Amostras anónimas de velocidade. Desligado por omissão; só conta com o interruptor ligado pela pessoa. */
  partilharVelocidade: boolean;
  voz: boolean;
  evitar: { portagens: boolean; autoestradas: boolean; terraBatida: boolean; ferries: boolean };
  /** Procurar para comprar: ordem da lista e custo da deslocação por km (estimativa da pessoa, em kwanzas). */
  ordemComprar: ModoOrdem;
  custoKm: number;
};
export const PREFS_OMISSAO: Prefs = {
  estilo: 'tema', satelite: 'nenhum', relevo: false, relatosNoMapa: true, transito: true, partilharVelocidade: false, voz: true,
  evitar: { portagens: false, autoestradas: false, terraBatida: false, ferries: false },
  ordemComprar: 'valor', custoKm: CUSTOS_OMISSAO.custoKm,
};
export const prefs = armazem<Prefs>('maps:prefs', PREFS_OMISSAO, (v) => {
  const p = (v && typeof v === 'object' ? v : {}) as Partial<Prefs>;
  return { ...PREFS_OMISSAO, ...p, evitar: { ...PREFS_OMISSAO.evitar, ...(p.evitar ?? {}) }, partilharVelocidade: p.partilharVelocidade === true };
});
export const mudarPrefs = (patch: Partial<Prefs>) => prefs.escrever({ ...prefs.agora(), ...patch });

export const LISTAS = ['Favoritos', 'Casa', 'Trabalho', 'Quero ir'] as const;
export type GuardadoComLista = Guardado & { lista?: string };
export const guardados = armazem<GuardadoComLista[]>('maps:saved', [], (v) => limparGuardados(v) as GuardadoComLista[]);

export const relatos = armazem<Relato[]>('maps:relatos', [], (v) => (Array.isArray(v) ? (v as Relato[]).filter((r) => r && typeof r.lat === 'number' && activo(r)) : []));

/** Amostras à espera de envio (só existem com o consentimento ligado; apagadas ao desligar). */
export const pendentes = armazem<Amostra[]>('maps:amostras', [], (v) => (Array.isArray(v) ? (v as Amostra[]).slice(-2000) : []));

const tokenDia = armazem<{ dia: string; token: string } | null>('maps:token', null);
/** Token aleatório do dia (muda à meia-noite do telefone). */
export async function tokenDeHoje(): Promise<string> {
  const d = new Date();
  const dia = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const t = await tokenDia.ler();
  if (t && t.dia === dia) return t.token;
  const b = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  const novo = { dia, token: novoToken(b) };
  tokenDia.escrever(novo);
  return novo.token;
}

/** Desligar a partilha apaga o que estava por enviar e o token do dia. */
export function desligarPartilha() {
  mudarPrefs({ partilharVelocidade: false });
  pendentes.escrever([]);
  tokenDia.escrever(null);
}

export const rotasGuardadas = armazem<RotaGuardada<Rota>[]>('maps:rotas', [], (v) => (Array.isArray(v) ? v as RotaGuardada<Rota>[] : []));
export const guardarRotas = (chave: string, rs: Rota[]) => rotasGuardadas.escrever(guardarRota(rotasGuardadas.agora(), chave, rs));

/** Preços relatados neste telefone (e, nas capturas, dados de exemplo marcados). Até 180 dias e 1000 relatos. */
export const precosLocais = armazem<RelatoPreco[]>('maps:precos', [], (v) => (Array.isArray(v)
  ? (v as RelatoPreco[]).filter((r) => r && typeof r.preco === 'number' && typeof r.data === 'number' && Date.now() - r.data < 180 * 86_400_000).slice(0, 1000)
  : []));

/** Anúncios de imóveis escritos neste telefone (protótipo: sem servidor não saem daqui). */
export const anunciosLocais = armazem<Anuncio[]>('maps:imoveis', [], (v) => (Array.isArray(v) ? (v as Anuncio[]).filter((a) => a && typeof a.id === 'string').slice(0, 50) : []));

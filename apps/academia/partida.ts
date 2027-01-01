// Começar e terminar uma ronda. Com conta, perfil e rede, a semente vem do servidor e o resultado é validado lá
// (conta para o ranking); sem isso, a semente é local e a ronda fica como treino, com os mesmos pontos no telefone.
import { criarRonda, pontuar, type JogoRanking, type Resultado, type Ronda } from './logica/ronda';
import { registarRonda } from './logica/progresso';
import { sementeLocal } from './logica/rng';
import { aplicar, estadoActual, lerEstado } from './estado';
import { AcademiaErro, conta, enviarResultado, lerPerfil, pedirRonda, temRankings, type Perfil, type RondaOficial } from './servidor';

let perfilCache: { uid: string; perfil: Perfil | null } | null = null;

/** Perfil da Academia da conta actual (em memória durante a sessão da app). */
export async function perfilActual(forcar = false): Promise<Perfil | null> {
  const u = await conta();
  if (!u) { perfilCache = null; return null; }
  if (!forcar && perfilCache?.uid === u.id) return perfilCache.perfil;
  try { perfilCache = { uid: u.id, perfil: await lerPerfil() }; } catch { return perfilCache?.uid === u.id ? perfilCache.perfil : null; }
  return perfilCache.perfil;
}
export function definirPerfilCache(uid: string, p: Perfil | null) { perfilCache = { uid, perfil: p }; }

export type Preparada = { ronda: Ronda; oficial: RondaOficial | null; motivo: string | null; inicio: number };

/** Prepara uma ronda; nunca falha por falta de rede ou de conta (cai para treino e diz porquê). */
export async function preparar(jogo: JogoRanking, nivel: number, querOficial = true): Promise<Preparada> {
  await lerEstado();
  let motivo: string | null = null;
  if (querOficial && temRankings()) {
    try {
      const p = await perfilActual();
      if (!p) motivo = 'Treino: entre na conta e escolha uma alcunha para contar para o ranking.';
      else {
        const o = await pedirRonda(jogo, nivel);
        return { ronda: criarRonda(jogo, o.semente, o.nivel), oficial: o, motivo: null, inicio: Date.now() };
      }
    } catch (e) { motivo = `Treino: ${e instanceof AcademiaErro ? e.message : 'não foi possível falar com o servidor.'}`; }
  } else if (querOficial) motivo = 'Treino: os rankings ainda não estão ligados nesta versão.';
  return { ronda: criarRonda(jogo, sementeLocal(Date.now(), jogo), nivel), oficial: null, motivo, inicio: Date.now() };
}

export type Terminada = { resultado: Resultado; contou: boolean; aviso: string | null; classificacaoServidor: { r: number; rd: number } | null; xp: number; subiu: boolean; novas: string[] };

/** Pontua no telefone, envia ao servidor quando a ronda é oficial e junta ao progresso local. */
export async function terminar(p: Preparada, respostas: unknown, duracoes: number[] = []): Promise<Terminada> {
  const resultado = pontuar(p.ronda, respostas);
  let contou = false;
  let aviso = p.motivo;
  let classificacaoServidor: Terminada['classificacaoServidor'] = null;
  if (p.oficial) {
    try {
      const v = await enviarResultado(p.oficial.id, respostas);
      contou = true;
      aviso = null;
      classificacaoServidor = v.classificacao ?? null;
    } catch (e) { aviso = `Não contou para o ranking: ${e instanceof AcademiaErro ? e.message : 'o servidor não respondeu.'}`; }
  }
  await lerEstado();
  const g = await aplicar(registarRonda(estadoActual(), p.ronda, resultado, Date.now(), contou, duracoes));
  return { resultado, contou, aviso, classificacaoServidor, xp: g.xp, subiu: g.subiu, novas: g.novas };
}

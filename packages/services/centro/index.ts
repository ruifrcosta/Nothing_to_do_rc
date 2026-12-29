import { PontoSystem } from '@nothing/native';
import { shade } from '@nothing/native/centro';
import { aoMudarTema, temaActual } from '@nothing/core/temas/estado';
import { load, save } from '@nothing/core/storage';
import { chaveCentro, temaParaCentro } from './tema';

/*
 * Centro próprio do NOTHING, lado do JavaScript: envia o tema activo ao centro nativo sempre que muda, para o
 * centro aberto por cima das outras apps mudar de cor logo, e (opção) diz as cores ao fundo animado do NOTHING,
 * para a Paleta de cores da One UI e o Material You seguirem o tema sem trocar de fundo.
 * Lógica pura em tema.ts; ecrã das Definições em launcher/centroProprio.tsx.
 */

export { temaParaCentro, chaveCentro, resumoCentro, centroPronto, MODO_TEXTO } from './tema';

const PALETA_KEY = 'centro:paleta';
let ultima = '';
let ultimaPaleta = '';
let paleta = false;
let iniciado = false;

/**
 * A opção "a paleta do telefone acompanha o tema" (fundo animado do NOTHING). Ligada por defeito: só tem efeito
 * com o fundo animado do NOTHING activo, e aí a cor do fundo animado e a do sistema seguem o tema.
 */
export async function paletaSegueTema(): Promise<boolean> {
  return load<boolean>(PALETA_KEY, true);
}

export async function definirPaletaSegueTema(on: boolean): Promise<void> {
  paleta = on;
  ultimaPaleta = '';
  await save(PALETA_KEY, on);
  enviar();
}

function enviar() {
  const a = temaActual();
  if (!a) return;
  const p = temaParaCentro(a.tema, a.modo);
  if (shade.available()) {
    const k = chaveCentro(p);
    if (k !== ultima) { ultima = k; shade.setTheme(p); }
  }
  if (paleta) {
    const seed = a.tema.fundo?.semente || p.destaque;
    const k = `${p.fundo}|${seed}`;
    if (k !== ultimaPaleta) {
      ultimaPaleta = k;
      try { PontoSystem?.setLiveWallpaperColors?.(p.fundo, seed); } catch {}
    }
  }
}

/** Começa a seguir o tema (uma vez por arranque do launcher). */
export function iniciarTemaDoCentro(): void {
  if (iniciado) return;
  iniciado = true;
  paletaSegueTema().then((v) => { paleta = v; enviar(); }).catch(() => {});
  aoMudarTema(() => enviar());
  enviar();
}

/** Envia já o tema actual (por exemplo depois de ligar o centro). */
export function reenviarTemaDoCentro(): void {
  ultima = '';
  enviar();
}

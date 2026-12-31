import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { load, save } from '@nothing/core/storage';
import { resolveStyle, themeControl, type ThemePref } from '@nothing/core/theme';
import { comDestaque, type Modo, type Tema } from '@nothing/core/temas/modelo';
import { comAjustes, type TemaPersonalizado } from '@nothing/core/temas/personalizado';
import { comLetra, normalizarLetra } from '@nothing/core/temas/letra';
import { normalizarAjustes } from '@nothing/core/temas/personalizado';
import { paletaDe } from '@nothing/core/temas/tokens';
import { getPrefs, setMono, setPrefs } from '@nothing/core/launcher';
import { applyAssetImage, applyPicked, applySystemWallpaper, getWall, setWall } from '@nothing/core/wallpaper';
import { ligacaoDe, normalizarReceita, receitaDoTema } from '@nothing/core/fundos/modelo';
import { normalizarCena, cenaDoTema } from '@nothing/core/fundos/animado';
import { aplicarCena, aplicarReceita } from '@nothing/core/fundos/aplicar';
import {
  RASCUNHO_BASE, criarHistorico, desfazer as desfazerH, executarPlano, mudar, normalizarRascunho, planoAplicar, podeDesfazer, podeRefazer,
  refazer as refazerH, type Historico, type Rascunho, type ResultadoPlano, type Seccao,
} from '@nothing/core/personalizar';
import * as kb from '@nothing/native/keyboard';
import { Ponto } from '@nothing/native';
import { getIconPrefs, setIconPrefs } from '@nothing/ui/themedIcons';
import { getPages, setPages } from '../home/widgets';
import type { Placed } from '../home/widgetRegistry';
import { getLockLook, setLockLook } from '../system';
import { READY_THEMES } from '../themes';

/*
 * Estado do Personalizar no telefone: lê a configuração actual para um rascunho, guarda o histórico de
 * Desfazer e Refazer e aplica o rascunho passo a passo (packages/core/personalizar/rascunho.ts), com reposição se
 * um passo falhar e Desfazer depois de aplicar.
 */

/** Tema completo que o rascunho mostra, com ajustes, letra e cor. */
export function temaDoRascunho(r: Rascunho, meus: TemaPersonalizado[]): Tema {
  const t = comLetra(comAjustes(resolveStyle(r.tema, meus), r.ajustes), r.letra);
  return r.destaque ? comDestaque(t, r.destaque) : t;
}

export const modoDoRascunho = (r: Rascunho, sistema: 'light' | 'dark' | null | undefined): Modo => (r.modo === 'system' ? (sistema === 'dark' ? 'dark' : 'light') : r.modo);

/** Imagem incluída na app, guardada no rascunho como asset:<id do tema pronto>. */
export const imagemDeTema = (uri: string | null) => (uri?.startsWith('asset:') ? READY_THEMES.find((t) => `asset:${t.id}` === uri) ?? null : null);

/** Configuração actual do telefone como rascunho. */
export async function lerActual(): Promise<Rascunho> {
  const [pref, estilo, destaque, ajustes, letra, prefs, pages, wall, wallUri, lock, kbPrefs, alvo] = await Promise.all([
    load<ThemePref>('theme', 'system'), load<string | null>('tema:estilo', null), load<string | null>('tema:destaque', null),
    load<unknown>('tema:ajustes', null), load<unknown>('tema:letra', null), getPrefs(), getPages(), getWall(),
    load<string | null>('wallpaper:uri', null), getLockLook(), load<Partial<kb.KeyboardPrefs> | null>('keyboard:prefs', null),
    load<string>('fundo:alvo', 'both'),
  ]);
  const icons = getIconPrefs();
  const receita = wall.receita ? normalizarReceita(wall.receita) : null;
  const cena = wall.cena ? normalizarCena(wall.cena) : null;
  const tipo = !wall.enabled ? 'tema' : wall.source === 'gerado' ? 'gerado' : wall.source === 'animado' ? 'animado' : wall.source === 'imagem' ? 'imagem' : wall.source === 'sistema' ? 'sistema' : 'tema';
  return normalizarRascunho({
    tema: estilo ?? RASCUNHO_BASE.tema, destaque, modo: pref, ajustes: normalizarAjustes(ajustes), letra: normalizarLetra(letra),
    inicio: prefs, paginas: pages,
    icones: { forma: icons.shape, estilo: icons.style, pacote: icons.pack, pacoteNome: icons.packLabel },
    fundo: {
      tipo,
      gerado: receita ? { tipo: receita.tipo, densidade: receita.densidade, grao: receita.grao, semente: receita.semente } : RASCUNHO_BASE.fundo.gerado,
      animado: cena ? { tipo: cena.tipo, densidade: cena.densidade, velocidade: cena.velocidade, fps: cena.fps, toque: cena.toque } : RASCUNHO_BASE.fundo.animado,
      imagem: { uri: wallUri, escurecer: wall.dim ?? 0, desfocar: !!wall.blur },
      alvo, ligacao: ligacaoDe(!!receita?.segueTema || !!cena?.segueTema, !!wall.temaSegueFundo), local: !!wall.local,
    },
    bloqueio: { estilo: lock.style },
    teclado: { tema: kb.normalizeKeyboardPrefs(kbPrefs).theme },
  });
}

/** Escreve uma secção do rascunho no telefone. Devolve um aviso quando o passo correu só em parte. */
export async function escrever(s: Seccao, r: Rascunho, ctx: { meus: TemaPersonalizado[]; sistema: 'light' | 'dark' | null | undefined }): Promise<string | void> {
  const tema = temaDoRascunho(r, ctx.meus);
  const modo = modoDoRascunho(r, ctx.sistema);
  switch (s) {
    case 'tema': if (themeControl.setStyle) themeControl.setStyle(r.tema); else await save('tema:estilo', r.tema); return;
    case 'ajustes': if (themeControl.setAjustes) themeControl.setAjustes(r.ajustes); else await save('tema:ajustes', r.ajustes); return;
    case 'letra': if (themeControl.setLetra) themeControl.setLetra(r.letra); else await save('tema:letra', r.letra); return;
    case 'destaque': if (themeControl.setAccentHex) themeControl.setAccentHex(r.destaque); else await save('tema:destaque', r.destaque); return;
    case 'modo': if (themeControl.setPref) themeControl.setPref(r.modo); else await save('theme', r.modo); return;
    case 'inicio': await setPrefs({ ...r.inicio }); return;
    case 'paginas': setPages(r.paginas as Placed[][], { record: true }); return;
    case 'icones':
      setIconPrefs({ shape: r.icones.forma, style: r.icones.estilo, pack: r.icones.pacote, packLabel: r.icones.pacoteNome });
      if (r.icones.estilo === 'original') await setMono(false).catch(() => {});
      return;
    case 'bloqueio': {
      const look = { style: r.bloqueio.estilo, dark: modo === 'dark', accent: paletaDe(tema, modo).accent };
      if (Ponto) await setLockLook(look); else await save('lock:look', look);
      return;
    }
    case 'teclado': {
      const prefs = kb.normalizeKeyboardPrefs({ ...(await load<Partial<kb.KeyboardPrefs> | null>('keyboard:prefs', null)), theme: r.teclado.tema });
      await save('keyboard:prefs', prefs);
      try { kb.applyKeyboard(prefs, paletaDe(tema, modo).accent); } catch {}
      return;
    }
    case 'fundo': return escreverFundo(r, tema, modo);
  }
}

async function escreverFundo(r: Rascunho, tema: Tema, modo: Modo): Promise<string | void> {
  const f = r.fundo;
  const pal = paletaDe(tema, modo);
  await save('fundo:alvo', f.alvo);
  await save('fundo:soLocal', f.local);
  if (f.tipo === 'tema') { await setWall({ enabled: false, local: false, temaSegueFundo: false }); return; }
  if (f.tipo === 'gerado') {
    const receita = receitaDoTema(pal, modo, f.gerado.tipo, { densidade: f.gerado.densidade, grao: f.gerado.grao, semente: f.gerado.semente, segueTema: f.ligacao === 'fundo-segue-tema' });
    const res = await aplicarReceita(receita, f.alvo, { local: f.local || Platform.OS !== 'android' });
    await setWall({ temaSegueFundo: f.ligacao === 'tema-segue-fundo' });
    return res.ok ? undefined : res.texto;
  }
  if (f.tipo === 'animado') {
    const cena = cenaDoTema(pal, modo, f.animado.tipo, { densidade: f.animado.densidade, velocidade: f.animado.velocidade, fps: f.animado.fps, toque: f.animado.toque });
    const res = await aplicarCena({ ...cena, segueTema: f.ligacao === 'fundo-segue-tema' }, { local: f.local });
    return res.ok ? undefined : res.texto;
  }
  if (f.tipo === 'sistema') {
    const ok = await applySystemWallpaper().catch(() => false);
    return ok ? undefined : 'O FDAIE usa o fundo do Android, sem as cores dele neste telefone.';
  }
  // Fotografia ou imagem de um tema pronto, com os ajustes do início e do bloqueio.
  await setWall({ dim: f.imagem.escurecer, blur: f.imagem.desfocar, lockDim: f.imagem.escurecer, lockBlur: f.imagem.desfocar, temaSegueFundo: f.ligacao === 'tema-segue-fundo' });
  const asset = imagemDeTema(f.imagem.uri);
  if (!f.imagem.uri) return 'Escolha uma fotografia em Fundo.';
  const res = asset ? await applyAssetImage(asset.wallpaper, f.alvo) : await applyPicked(f.imagem.uri, f.alvo);
  if (res === 'unsupported') return 'A fotografia aplica-se na app instalada no telefone.';
  if (res === 'failed') return 'O Android não deixou aplicar esta imagem.';
}

export type EstadoPersonalizar = {
  pronto: boolean;
  rascunho: Rascunho;
  /** Configuração do telefone quando abriu ou depois do último Aplicar. */
  aplicado: Rascunho;
  mudar: (f: (r: Rascunho) => Rascunho, chave?: string) => void;
  desfazer: () => void;
  refazer: () => void;
  podeDesfazer: boolean;
  podeRefazer: boolean;
  aplicar: () => Promise<ResultadoPlano>;
  /** Volta o telefone ao que estava antes do último Aplicar. */
  desfazerAplicar: () => Promise<ResultadoPlano | null>;
  aplicando: boolean;
  pendentes: Seccao[];
};

export function usePersonalizar(meus: TemaPersonalizado[]): EstadoPersonalizar {
  const sistema = useColorScheme();
  const [h, setH] = useState<Historico<Rascunho>>(() => criarHistorico(RASCUNHO_BASE));
  const [aplicado, setAplicado] = useState<Rascunho>(RASCUNHO_BASE);
  const [pronto, setPronto] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const anterior = useRef<Rascunho | null>(null);
  const ctx = useRef({ meus, sistema });
  ctx.current = { meus, sistema };

  useEffect(() => {
    let vivo = true;
    lerActual().then((r) => { if (!vivo) return; setH(criarHistorico(r)); setAplicado(r); setPronto(true); }).catch(() => setPronto(true));
    return () => { vivo = false; };
  }, []);

  const mudarR = useCallback((f: (r: Rascunho) => Rascunho, chave?: string) => setH((x) => mudar(x, f(x.presente), { chave })), []);

  const correr = useCallback(async (antes: Rascunho, depois: Rascunho) => {
    setAplicando(true);
    try {
      return await executarPlano(planoAplicar(antes, depois), (s) => escrever(s, depois, ctx.current), async (s) => { await escrever(s, antes, ctx.current); });
    } finally { setAplicando(false); }
  }, []);

  const aplicar = useCallback(async () => {
    const antes = aplicado, depois = h.presente;
    const res = await correr(antes, depois);
    if (res.ok) { anterior.current = antes; setAplicado(depois); }
    return res;
  }, [aplicado, h.presente, correr]);

  const desfazerAplicar = useCallback(async () => {
    const antes = anterior.current;
    if (!antes) return null;
    const res = await correr(aplicado, antes);
    if (res.ok) { anterior.current = null; setAplicado(antes); setH((x) => mudar(x, antes)); }
    return res;
  }, [aplicado, correr]);

  const pendentes = useMemo(() => planoAplicar(aplicado, h.presente), [aplicado, h.presente]);
  return {
    pronto, rascunho: h.presente, aplicado, mudar: mudarR,
    desfazer: () => setH(desfazerH), refazer: () => setH(refazerH), podeDesfazer: podeDesfazer(h), podeRefazer: podeRefazer(h),
    aplicar, desfazerAplicar, aplicando, pendentes,
  };
}

/** Um estilo guardado (ambiente) no rascunho, por cima do actual: o que o ambiente não tem fica como está. */
export function rascunhoDeSetup(s: import('../home/profiles').Setup, actual: Rascunho): Rascunho {
  const w = s.wall;
  const fundo = !w ? actual.fundo : {
    ...actual.fundo,
    tipo: !w.enabled ? 'tema' : w.source === 'gerado' ? 'gerado' : w.source === 'animado' ? 'animado' : w.source === 'imagem' ? 'imagem' : w.source === 'sistema' ? 'sistema' : actual.fundo.tipo,
    ...(w.receita ? { gerado: { ...actual.fundo.gerado, ...normalizarReceita(w.receita) } } : {}),
    ...(w.cena ? { animado: { ...actual.fundo.animado, ...normalizarCena(w.cena) } } : {}),
    imagem: { uri: s.wallUri ?? actual.fundo.imagem.uri, escurecer: w.dim ?? 0, desfocar: !!w.blur },
  };
  return normalizarRascunho({
    ...actual,
    tema: s.estilo ?? actual.tema, destaque: s.destaque === undefined ? actual.destaque : s.destaque, modo: s.theme ?? actual.modo,
    ajustes: s.ajustes ?? actual.ajustes, letra: s.letra ?? actual.letra,
    inicio: s.prefs ? { ...actual.inicio, ...s.prefs } : actual.inicio, paginas: s.pages ?? actual.paginas,
    icones: s.icons ? { forma: s.icons.shape, estilo: s.icons.style, pacote: s.icons.pack, pacoteNome: s.icons.packLabel } : actual.icones,
    fundo, bloqueio: s.lock ? { estilo: s.lock.style } : actual.bloqueio,
  }, actual);
}

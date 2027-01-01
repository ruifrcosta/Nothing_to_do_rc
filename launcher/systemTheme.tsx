import React, { useEffect, useState } from 'react';
import { AppState, Platform, View, useColorScheme } from 'react-native';
import { Ponto, PontoSystem } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { ACCENTS, useTheme, type AccentName, type Theme } from '@nothing/core/theme';
import { applyImage } from '@nothing/core/wallpaper';
import { PontoFundos } from '@nothing/native/fundos';
import { paletaDe } from '@nothing/core/temas/tokens';
import { receitaDoTema } from '@nothing/core/fundos/modelo';
import { aplicarReceita } from '@nothing/core/fundos/aplicar';
import { Button, Chip, Chips, Row, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
import { isMuted, nearestAccent, phoneSeed } from './systemColors';

/*
 * Tema do NOTHING aplicado ao telefone, só com o que uma app normal pode fazer no Android e na One UI:
 * - o Android 12 ou superior tira as cores do sistema (painel, definições, teclado, outras apps) do fundo;
 *   o NOTHING gera um fundo com o tema e a cor de destaque e aplica-o ao início e ao bloqueio;
 * - com o fundo animado do NOTHING activo, basta dizer-lhe as cores (sem trocar de fundo);
 * - o modo escuro do telefone só o próprio Android muda: o NOTHING abre o ecrã certo;
 * - o desenho do painel da One UI só muda com o Galaxy Themes ou o Good Lock (QuickStar): o NOTHING abre-os.
 * No sentido inverso, "Usar as cores do telefone" escolhe a cor de destaque do NOTHING mais próxima
 * das cores do telefone. Explicação completa em docs/TEMA-SISTEMA.md.
 */

const SOURCE_KEY = 'accent:fonte';
type Source = 'nothing' | 'telefone';

const safe = <T,>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };

/** Cor de partida do telefone agora (cores dinâmicas ou, antes do Android 12, a cor viva do fundo). */
export function readPhoneSeed(): string | null {
  const dyn = safe(() => PontoSystem?.systemDynamicColors?.() ?? null, null);
  const wall = safe(() => (Ponto?.systemWallpaperColors?.() ?? null) as { vivid?: string; dominant?: string } | null, null);
  return phoneSeed(dyn, wall);
}

/** Com a fonte "telefone", ajusta a cor de destaque do NOTHING à do telefone. Devolve a cor escolhida. */
export async function syncPhoneAccent(current: AccentName, setAccent: (a: AccentName) => void): Promise<AccentName | null> {
  if ((await load<Source>(SOURCE_KEY, 'nothing')) !== 'telefone') return null;
  const seed = readPhoneSeed();
  if (!seed) return null;
  const a = nearestAccent(seed);
  if (a !== current) setAccent(a);
  return a;
}

/** Ecrã inicial: volta a ler as cores do telefone sempre que o NOTHING regressa à frente. */
export function usePhoneAccentSync() {
  const { accent, setAccent } = useTheme();
  useEffect(() => {
    syncPhoneAccent(accent, setAccent).catch(() => {});
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') syncPhoneAccent(accent, setAccent).catch(() => {}); });
    return () => sub.remove();
  }, [accent, setAccent]);
}

function mixHex(a: string, b: string, t: number) {
  const p = (h: string) => { const n = parseInt(h.replace('#', '').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v * (1 - t) + y[i] * t)).join(',')})`;
}

/** Miniatura do fundo que o NOTHING vai gerar (o mesmo desenho do SystemTheme.kt, em pequeno). */
function WallPreview({ theme, seed, width = 96 }: { theme: Theme; seed: string; width?: number }) {
  const w = width, h = width * 2;
  const disc = w * 0.96, ring = w * 1.24;
  return (
    <View accessibilityLabel="Pré-visualização do fundo do telefone" style={{ width: w, height: h, borderRadius: 16, overflow: 'hidden', backgroundColor: theme.solid, borderWidth: 1, borderColor: theme.line }}>
      <View style={{ position: 'absolute', left: w * 0.8 - ring / 2, top: h * 0.8 - ring / 2, width: ring, height: ring, borderRadius: ring / 2, borderWidth: w * 0.05, borderColor: mixHex(seed, theme.solid, 0.45) }} />
      <View style={{ position: 'absolute', left: w * 0.8 - disc / 2, top: h * 0.8 - disc / 2, width: disc, height: disc, borderRadius: disc / 2, backgroundColor: seed }} />
      <View style={{ position: 'absolute', left: w * 0.16 - w * 0.035, top: h * 0.22 - w * 0.035, width: w * 0.07, height: w * 0.07, borderRadius: w * 0.035, backgroundColor: seed }} />
    </View>
  );
}

type Target = 'both' | 'home';

export function SystemThemeSettings() {
  const { theme, tema, accent, setAccent, pref } = useTheme();
  const scheme = useColorScheme();
  const [target, setTarget] = useState<Target>('both');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [source, setSource] = useState<Source>('nothing');
  useEffect(() => { load<Source>(SOURCE_KEY, 'nothing').then(setSource).catch(() => {}); }, []);

  if (Platform.OS !== 'android' || !Ponto) return null;
  const sys = PontoSystem;
  const canApply = typeof sys?.applyThemeWallpaper === 'function' || typeof PontoFundos?.apply === 'function';
  const sdk = typeof Platform.Version === 'number' ? Platform.Version : 0;
  const samsung = safe(() => sys?.samsungThemeApps?.() ?? null, null);
  const seed = readPhoneSeed();
  // Receita do fundo do tema: a cor de destaque ou, se for pouco viva, a cor de partida viva do tema, para o
  // Android não a ignorar e escolher cores do sistema a condizer.
  const wallSeed = isMuted(theme.accent) ? theme.seed : theme.accent;

  const run = async (backup: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      const live = safe(() => !!Ponto?.isLiveWallpaperActive?.(), false);
      if (live && typeof sys?.setLiveWallpaperColors === 'function') {
        const ok = sys.setLiveWallpaperColors(theme.solid, wallSeed);
        setMsg(ok ? 'O fundo animado do NOTHING passou a dar a cor de destaque ao telefone. O painel e as definições mudam de cor em poucos segundos.' : 'O Android não aceitou as cores do fundo animado.');
        return;
      }
      // Caminho novo: o mesmo desenho (disco na cor de destaque) pintado ao tamanho real, com resultado detalhado,
      // e o ecrã inicial passa a mostrar o fundo (antes ficava tapado pela cor do tema).
      if (PontoFundos && typeof PontoFundos.apply === 'function') {
        // A cópia do fundo anterior só existe no caminho antigo: corre-o uma vez antes, se ainda não houver cópia.
        const info = safe(() => sys?.wallpaperBackupInfo?.() ?? null, null);
        if (backup && info?.readable && !info.hasBackup && typeof sys?.applyThemeWallpaper === 'function') {
          await sys.applyThemeWallpaper(theme.solid, wallSeed, theme.ink, target, true).catch(() => null);
        }
        const pal = { ...paletaDe(tema, theme.mode), accent: wallSeed };
        const res = await aplicarReceita(receitaDoTema(pal, theme.mode, 'disco'), target);
        if (res.ok) { tap('success'); await save('sistema:aplicado', { at: Date.now(), accent, backedUp: false }); }
        setMsg(res.ok ? `${res.texto}${sdk >= 31 ? ' O painel, as definições e o teclado mudam de cor em poucos segundos.' : ''}${samsung?.samsung ? ' Na Samsung, confirme em Definições, Fundo e estilo, Paleta de cores, a primeira paleta.' : ''}` : res.texto);
        return;
      }
      const r = await sys!.applyThemeWallpaper!(theme.solid, wallSeed, theme.ink, target, backup);
      if (!r?.ok) {
        setMsg(r?.reason === 'memoria' ? 'Faltou memória para gerar o fundo. Feche outras apps e tente de novo.' : 'O Android não deixou mudar o fundo.');
        return;
      }
      tap('success');
      await save('sistema:aplicado', { at: Date.now(), accent, backedUp: r.backedUp });
      setMsg(`${sdk >= 31 ? 'Fundo aplicado. O painel, as definições e o teclado mudam de cor em poucos segundos.' : 'Fundo aplicado. Este Android não muda as cores do sistema a partir do fundo.'}${samsung?.samsung ? ' Na Samsung, confirme em Definições, Fundo e estilo, Paleta de cores, a primeira paleta.' : ''}`);
    } catch {
      setMsg('O Android não deixou mudar o fundo.');
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!canApply) return;
    const info = safe(() => sys?.wallpaperBackupInfo?.() ?? null, null);
    const muted = isMuted(wallSeed);
    const warnings: string[] = [];
    if (info && !info.hasBackup && !info.readable) warnings.push(info.live
      ? 'O fundo actual é animado: o Android não deixa guardar uma cópia. Para o repor, escolha-o de novo nas definições do fundo.'
      : 'O Android não deixa guardar uma cópia do fundo actual. Ao repor, volta a imagem escolhida no NOTHING ou, sem ela, o fundo de origem do telefone.');
    if (muted) warnings.push('Esta cor de destaque é pouco viva: o Android pode escolher outra cor para o sistema. Uma cor viva dá melhor resultado.');
    if (!warnings.length) { run(true).catch(() => {}); return; }
    alerta('Aplicar ao telefone?', warnings.join('\n\n'), [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Aplicar', onPress: () => { run(true).catch(() => {}); } },
    ]);
  };

  const restore = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const info = safe(() => sys?.wallpaperBackupInfo?.() ?? null, null);
      if (!info?.hasBackup) {
        const uri = await load<string | null>('wallpaper:uri', null);
        if (uri) {
          const lockUri = await load<string | null>('wallpaper:lockUri', null);
          const ok = lockUri ? (await applyImage(uri, 'home')) && (await applyImage(lockUri, 'lock')) : await applyImage(uri, 'both');
          if (ok) { setMsg('Voltou a imagem de fundo escolhida no NOTHING.'); return; }
        }
      }
      const r = await sys?.restoreWallpaper?.();
      setMsg(!r?.ok ? 'O Android não deixou repor o fundo.' : r.how === 'copia' ? 'Voltou o fundo que tinha antes.' : 'Voltou o fundo de origem do telefone.');
    } catch {
      setMsg('O Android não deixou repor o fundo.');
    } finally {
      setBusy(false);
    }
  };

  const chooseSource = async (s: Source) => {
    tap('select');
    setSource(s);
    await save(SOURCE_KEY, s);
    if (s === 'telefone') {
      const a = await syncPhoneAccent(accent, setAccent);
      setMsg(a ? `A cor de destaque passou a ${a}, a mais próxima da cor do telefone.` : 'Este telefone não dá as suas cores. A cor de destaque fica como está.');
    }
  };

  const openSamsung = (which: 'themes' | 'goodLock' | 'quickStar') => {
    const r = safe(() => sys?.openSamsungThemeApp?.(which) ?? 'indisponivel', 'indisponivel');
    if (r !== 'aberta') setMsg('Não foi possível abrir. Procure a app na Galaxy Store.');
  };

  return (
    <>
      <SectionTitle>Aplicar ao telefone</SectionTitle>
      <T size={14} muted>{sdk >= 31
        ? 'O Android tira as cores do painel, das definições, do teclado e das outras apps do fundo do ecrã. O NOTHING cria um fundo com este tema e esta cor de destaque e aplica-o ao telefone.'
        : 'Este Android não tira as cores do sistema do fundo (isso começa no Android 12). O NOTHING pode aplicar o fundo do tema, mas o painel e as definições mantêm as cores do sistema.'}</T>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <WallPreview theme={theme} seed={wallSeed} />
        <View style={{ flex: 1, gap: 8 }}>
          <Chips>
            <Chip label="Início e bloqueio" active={target === 'both'} onPress={() => setTarget('both')} />
            <Chip label="Só o início" active={target === 'home'} onPress={() => setTarget('home')} />
          </Chips>
          {canApply
            ? <Button kind="accent" label={busy ? 'A aplicar' : 'Aplicar ao telefone'} onPress={() => { if (!busy) apply(); }} />
            : <T size={13} muted>Disponível na próxima versão da app instalada.</T>}
          {canApply && <Button kind="ghost" label="Repor o fundo anterior" onPress={() => { if (!busy) restore().catch(() => {}); }} />}
        </View>
      </View>

      <T size={14} muted weight="600">Cor de destaque do NOTHING</T>
      <Chips>
        <Chip label="Escolhida no NOTHING" active={source === 'nothing'} onPress={() => { chooseSource('nothing').catch(() => {}); }} />
        <Chip label="Usar as cores do telefone" active={source === 'telefone'} onPress={() => { chooseSource('telefone').catch(() => {}); }} />
      </Chips>
      {source === 'telefone' && seed && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: seed, borderWidth: 1, borderColor: theme.line }} />
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: ACCENTS[accent] }} />
          <T size={13} muted style={{ flex: 1 }}>Cor do telefone e a cor do NOTHING mais próxima. Muda sozinha quando o fundo do telefone muda.</T>
        </View>
      )}

      <T size={14} muted weight="600">Modo escuro</T>
      <T size={13} muted>{`O telefone está em modo ${scheme === 'dark' ? 'escuro' : 'claro'}.${pref === 'system' ? ' O NOTHING segue-o.' : ' Escolha Automático, acima, para o NOTHING o seguir.'} Só o Android muda o modo do telefone: uma app não tem essa permissão.`}</T>
      {typeof sys?.openDarkModeSettings === 'function' && <Row title="Abrir o modo escuro do telefone" onPress={() => { if (!sys.openDarkModeSettings!()) setMsg('O Android não abriu o ecrã do modo escuro.'); }} />}

      {samsung?.samsung && (
        <>
          <T size={14} muted weight="600">Painel da Samsung</T>
          <T size={13} muted>A cor do painel segue a Paleta de cores. A forma do painel e dos botões só muda com o Galaxy Themes ou com o Good Lock (módulo QuickStar), da Samsung.</T>
          <Row title="Galaxy Themes" subtitle={samsung.themes ? 'Abrir' : 'Abrir na Galaxy Store'} onPress={() => openSamsung('themes')} />
          <Row title="Good Lock" subtitle={samsung.goodLock ? (samsung.quickStar ? 'Abrir. O QuickStar já está instalado' : 'Abrir. Instale o módulo QuickStar dentro do Good Lock') : 'Abrir na Galaxy Store'} onPress={() => openSamsung('goodLock')} />
        </>
      )}
      {msg && <T size={13} muted>{msg}</T>}
    </>
  );
}

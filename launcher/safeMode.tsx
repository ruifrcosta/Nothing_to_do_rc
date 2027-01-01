import React, { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { load, save } from '@nothing/core/storage';
import { crashesWithin, onNativeCatchUp, recentNativeCrashes, type NativeCrashMark } from '@nothing/core/telemetry';
import { Button, Card, T, setBlur } from '@nothing/ui/componentes';
import { tLauncher } from './i18n';

/*
 * Modo seguro do NOTHING: depois de dois fechos nativos em 24 horas, o NOTHING desliga sozinho o que mais
 * pesa no desenho do Android (a desfocagem em vidro) e deixa de pré-carregar o modelo do FDAIE ao abrir.
 * A pessoa vê o aviso em Definições, Desempenho, e pode voltar a ligar tudo com um toque.
 * Os fechos vêm do diagnóstico local (telemetry.ts), mesmo com o envio de relatórios desligado.
 */

export const SAFE_KEY = 'safe:mode';
export type SafeMode = { at: number; count: number; screens: string[]; blurWasOn: boolean };

/** Fechos desde a última vez que o modo seguro entrou ou saiu, contados só nas últimas 24 horas. Função pura. */
export function shouldEnterSafeMode(crashes: NativeCrashMark[], now: number, lastChange: number, min = 2): boolean {
  return crashesWithin(crashes, now).filter((c) => c.at > lastChange).length >= min;
}

let active: SafeMode | null = null;
let loaded = false;
const subs = new Set<(m: SafeMode | null) => void>();
const emit = () => subs.forEach((f) => { try { f(active); } catch {} });

/** Modo seguro ligado agora (leitura rápida, depois de carregado). */
export const safeModeActive = () => !!active;

async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const v = await load<SafeMode | null>(SAFE_KEY, null);
  active = v && typeof v.at === 'number' ? v : null;
  emit();
}

/** Decide se o modo seguro entra, com os fechos lidos do diagnóstico. */
export async function checkSafeMode(now = Date.now()): Promise<SafeMode | null> {
  await ensureLoaded();
  const lastChange = await load<number>('safe:lastChange', 0);
  const crashes = await recentNativeCrashes();
  if (active || !shouldEnterSafeMode(crashes, now, lastChange)) return active;
  const blurWasOn = await load<boolean>('blur', true);
  if (blurWasOn) { setBlur(false); await save('blur', false); }
  const recent = crashesWithin(crashes, now).filter((c) => c.at > lastChange);
  active = { at: now, count: recent.length, screens: [...new Set(recent.map((c) => c.screen).filter((x): x is string => !!x))].slice(0, 4), blurWasOn };
  await save(SAFE_KEY, active);
  await save('safe:lastChange', now);
  emit();
  return active;
}

/** Sai do modo seguro: volta a ligar a desfocagem, se estava ligada antes. */
export async function leaveSafeMode(): Promise<boolean> {
  await ensureLoaded();
  const was = active;
  active = null;
  await save(SAFE_KEY, null);
  await save('safe:lastChange', Date.now());
  if (was?.blurWasOn) { setBlur(true); await save('blur', true); }
  emit();
  return !!was?.blurWasOn;
}

/** Vigia os fechos (chamado pelo ecrã inicial). Devolve a função que pára. */
export function startSafeModeWatch(): () => void {
  checkSafeMode().catch(() => {});
  const off = onNativeCatchUp(() => { checkSafeMode().catch(() => {}); });
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') checkSafeMode().catch(() => {}); });
  return () => { off(); sub.remove(); };
}

export function useSafeMode(): SafeMode | null {
  const [m, setM] = useState<SafeMode | null>(active);
  useEffect(() => { subs.add(setM); ensureLoaded().then(() => setM(active)).catch(() => {}); return () => { subs.delete(setM); }; }, []);
  return m;
}

/** Aviso em Definições, Desempenho, com o botão para sair do modo seguro. */
export function SafeModeNote({ onBlurChange }: { onBlurChange?: (on: boolean) => void }) {
  const m = useSafeMode();
  if (!m) return null;
  const where = m.screens.length ? tLauncher('modo_seguro.ultimo_ecra_aberto', { screens: m.screens.join(', ') }) : '';
  return (
    <Card>
      <T weight="600">{tLauncher('modo_seguro.modo_seguro_ligado')}</T>
      <T size={14} muted style={{ marginTop: 8 }}>{tLauncher('modo_seguro.nothing_fechou_vezes_erro', { mCount: m.count, where })}</T>
      <Button kind="ghost" label={tLauncher('modo_seguro.voltar_ao_normal')} onPress={() => { leaveSafeMode().then((blur) => onBlurChange?.(blur)).catch(() => {}); }} />
    </Card>
  );
}

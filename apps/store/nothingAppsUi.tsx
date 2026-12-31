import React, { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { PontoStore } from '@nothing/native';
import { getJson } from '@nothing/core/http';
import { useTheme } from '@nothing/core/theme';
import { HairIcon } from '@nothing/ui/icons';
import { Button, SectionTitle, T } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { RELEASES_URL, latestNothingApps, nothingStatus, type NothingRelease } from './nothingApps';
import { canConfirmInstall, confirmInstall, openApp, openInstallPermission, useInstallState } from './data';
import { formatSize, installMessage } from './logic';

/**
 * Apps NOTHING autónomas para instalar no telefone, cada uma com a sua versão. Aparecem como apps normais em
 * qualquer ecrã inicial. A Store mostra as novas versões e actualiza-as aqui.
 */
export function NothingAppsSection() {
  const { theme } = useTheme();
  const [list, setList] = useState<NothingRelease[] | null>(null);
  const [inst, setInst] = useState<Record<string, { vc: number; v: string }>>({});
  const [busyPkg, setBusyPkg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const job = useInstallState(busyPkg);

  const refresh = useCallback(async () => {
    try {
      const rels = latestNothingApps(await getJson<any[]>(RELEASES_URL, { ttlMs: 10 * 60 * 1000, retries: 1 }));
      setList(rels);
      const pkgs = rels.map((r) => r.pkg);
      const got = pkgs.length ? await PontoStore?.storeInstalled?.(pkgs) : null;
      setInst((got as any) ?? {});
    } catch { setList((l) => l ?? []); }
  }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  useEffect(() => { if (job.state === 'done') refresh(); }, [job.state, refresh]);

  if (!list || !list.length) return null;
  const install = (r: NothingRelease) => {
    setNote(null);
    const n = PontoStore;
    if (!n?.storeInstall) { setNote('Esta versão do NOTHING ainda não instala apps NOTHING.'); return; }
    try { n.storeResetState?.(); } catch {}
    setBusyPkg(r.pkg);
    if (!n.storeInstall(r.url, r.sha256, r.pkg) && n.storeState?.()?.state === 'permission') {
      setNote('Autorize o NOTHING a instalar apps e toque de novo.');
      openInstallPermission();
    }
  };
  return (
    <>
      <SectionTitle>Apps NOTHING para o telefone</SectionTitle>
      <T size={13} muted>Cada app NOTHING também existe como app própria, com versão e actualizações independentes. O NOTHING confirma o SHA-256 de cada ficheiro antes de o instalar.</T>
      <Group>
        {list.map((r, i) => {
          const st = nothingStatus(r, inst[r.pkg]);
          const mine = busyPkg === r.pkg && ['downloading', 'verifying', 'installing', 'confirm', 'error'].includes(job.state);
          return (
            <View key={r.app}>
              <Line last={i === list.length - 1 && !mine} title={r.name}
                subtitle={st.kind === 'update' ? `Nova versão ${r.version} (instalada ${st.from})` : st.kind === 'installed' ? `Instalada, versão ${r.version}` : `Versão ${r.version}, ${formatSize(r.size)}`}
                left={<HairIcon id={r.app} size={28} color={theme.ink} accent={theme.accent} autoPlay={false} />}
                right={st.kind === 'installed'
                  ? <Button kind="ghost" label="Abrir" onPress={() => openApp(r.pkg)} />
                  : <Button kind="accent" label={st.kind === 'update' ? 'Actualizar' : 'Instalar'} onPress={() => install(r)} />} />
              {mine && (
                <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
                  <T size={13} muted>{installMessage(job.state, job.error)}{job.state === 'downloading' && job.progress >= 0 ? `, ${job.progress}%` : ''}</T>
                  {job.state === 'confirm' && canConfirmInstall() && <Button kind="accent" label="Confirmar instalação" onPress={() => { confirmInstall(); }} />}
                </View>
              )}
            </View>
          );
        })}
      </Group>
      {note && <T size={13} muted>{note}</T>}
    </>
  );
}

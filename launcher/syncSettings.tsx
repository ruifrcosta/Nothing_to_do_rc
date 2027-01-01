// Definições: base de dados do telefone, sincronização opcional com a nuvem e cópias de segurança.
import React, { useCallback, useEffect, useState } from 'react';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Chip, Chips, Row, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { createBackup, deleteBackup, exportBackup, lastDbError, listBackups, restoreBackup, tableCounts, type Backup } from '@nothing/core/db';
import { AREAS, AREA_LABEL, type Area } from '@nothing/core/schema';
import { getPrefs, getStatus, onStatus, resetCursor, setPrefs, startAutoSync, syncNow, wipeCloud, type SyncPrefs, type SyncStatus } from '@nothing/services/sync';
import { currentUser, refreshSession } from '@nothing/services/neon';
import { tLauncher } from './i18n';
import { formatDate } from '@nothing/core/i18n';

const when = (t: number) => formatDate(new Date(t), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** O que vai para a nuvem, por área (texto mostrado antes de ligar). */
const SENT: Record<Area, string> = {
  wallet: 'contas, movimentos, orçamentos e despesas fixas',
  tasks: 'listas e tarefas, sem os lembretes do calendário',
  notes: 'notas e pastas',
  wellbeing: 'hábitos, água, sono, respiração, diário e passos',
  workout: 'rotinas, treinos, exercícios próprios, peso e medidas',
};

export function DataSyncSettings() {
  const { theme } = useTheme();
  const { go } = useNav();
  const [prefs, setP] = useState<SyncPrefs | null>(null);
  const [status, setS] = useState<SyncStatus | null>(null);
  const [account, setAccount] = useState<string | null | undefined>(undefined);
  const [total, setTotal] = useState<number | null>(null);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setP(await getPrefs());
    setS(await getStatus());
    setBackups(await listBackups());
    try { const c = await tableCounts(); setTotal(Object.values(c).reduce((a, b) => a + b, 0)); } catch { setTotal(null); }
    try { const u = currentUser() ?? (await refreshSession()); setAccount(u ? u.email || u.name || tLauncher('sincronizar.conta_conversas') : null); } catch { setAccount(null); }
  }, []);
  useEffect(() => { refresh(); startAutoSync(); return onStatus(setS); }, [refresh]);

  if (!prefs || !status) return <><SectionTitle>{tLauncher('sincronizar.base_dados_sincronizacao')}</SectionTitle><T size={14} muted>{tLauncher('sincronizar.ler_base_dados')}</T></>;

  const update = async (patch: Partial<SyncPrefs>) => setP(await setPrefs(patch));

  const turnOn = () => {
    if (!account) {
      alerta(tLauncher('sincronizar.precisa_conta'), tLauncher('sincronizar.sincronizacao_usa_conta_conversas'), [
        { text: tLauncher('sincronizar.cancelar'), style: 'cancel' }, { text: tLauncher('sincronizar.abrir_conversas'), onPress: () => go('chat', 'account') },
      ]);
      return;
    }
    const list = prefs.areas.map((a) => `${AREA_LABEL[a]}: ${SENT[a]}.`).join('\n');
    alerta(tLauncher('sincronizar.ligar_sincronizacao'), tLauncher('sincronizar.fica_copia_nuvem_nothing', { account, list }), [
      { text: tLauncher('sincronizar.cancelar'), style: 'cancel' },
      { text: tLauncher('sincronizar.ligar'), onPress: async () => { await update({ enabled: true }); syncNow(); } },
    ]);
  };

  const toggleArea = (a: Area) => {
    const next = prefs.areas.includes(a) ? prefs.areas.filter((x) => x !== a) : [...prefs.areas, a];
    update({ areas: AREAS.filter((x) => next.includes(x)) });
  };

  const wipe = () => alerta(tLauncher('sincronizar.apagar_dados_nuvem'), tLauncher('sincronizar.apaga_tudo_esta_conta'), [
    { text: tLauncher('sincronizar.cancelar'), style: 'cancel' },
    { text: tLauncher('sincronizar.apagar'), style: 'destructive', onPress: async () => {
      setBusy('wipe');
      try { const n = await wipeCloud(); alerta(tLauncher('sincronizar.dados_apagados'), n ? tLauncher('sincronizar.foram_apagados_registos_nuvem', { n }) : tLauncher('sincronizar.nao_havia_dados_desta')); }
      catch { alerta(tLauncher('sincronizar.nao_foi_possivel_apagar'), tLauncher('sincronizar.verifique_ligacao_sessao_conversas')); }
      setBusy(null); refresh();
    } },
  ]);

  const backupNow = async () => {
    setBusy('backup');
    try { await createBackup(); await refresh(); }
    catch { alerta(tLauncher('sincronizar.nao_foi_possivel_criar'), tLauncher('sincronizar.base_dados_nao_respondeu')); }
    setBusy(null);
  };

  const openBackup = (b: Backup) => alerta(tLauncher('sincronizar.copia', { v: when(b.at) }), tLauncher('sincronizar.pode_guarda_la_numa'), [
    { text: tLauncher('sincronizar.cancelar'), style: 'cancel' },
    { text: tLauncher('sincronizar.guardar_numa_pasta'), onPress: async () => {
      try { const r = await exportBackup(b.name); if (r === 'ok') alerta(tLauncher('sincronizar.copia_guardada'), tLauncher('sincronizar.ficheiro_ficou_pasta_escolheu')); }
      catch { alerta(tLauncher('sincronizar.nao_foi_possivel_guardar'), tLauncher('sincronizar.escolha_outra_pasta_tente')); }
    } },
    { text: tLauncher('sincronizar.repor'), style: 'destructive', onPress: () => alerta(tLauncher('sincronizar.repor_esta_copia'), tLauncher('sincronizar.dados_actuais_carteira_tarefas'), [
      { text: tLauncher('sincronizar.cancelar'), style: 'cancel' },
      { text: tLauncher('sincronizar.repor'), style: 'destructive', onPress: async () => {
        setBusy('restore');
        try { await restoreBackup(b.name); await resetCursor(); alerta(tLauncher('sincronizar.copia_reposta'), tLauncher('sincronizar.dados_foram_repostos')); }
        catch { alerta(tLauncher('sincronizar.nao_foi_possivel_repor'), tLauncher('sincronizar.copia_pode_estar_danificada')); }
        setBusy(null); refresh();
      } },
    ]) },
  ]);

  const removeBackup = (b: Backup) => alerta(tLauncher('sincronizar.apagar_esta_copia'), tLauncher('sincronizar.copia_2', { v: when(b.at) }), [
    { text: tLauncher('sincronizar.cancelar'), style: 'cancel' },
    { text: tLauncher('sincronizar.apagar'), style: 'destructive', onPress: async () => { await deleteBackup(b.name).catch(() => {}); refresh(); } },
  ]);

  const statusLine = status.running ? tLauncher('sincronizar.sincronizar')
    : status.lastAt ? tLauncher('sincronizar.ultima_sincronizacao_enviados_recebidos', { v: when(status.lastAt), pushed: status.pushed, pulled: status.pulled })
    : tLauncher('sincronizar.ainda_nao_sincronizou');

  return (
    <>
      <SectionTitle>{tLauncher('sincronizar.base_dados_sincronizacao')}</SectionTitle>
      <T size={14} muted>{tLauncher('sincronizar.dados_carteira_tarefas_notas', { v: total != null ? ` ${total} ${total === 1 ? tLauncher('sincronizar.registo_guardado') : tLauncher('sincronizar.registos_guardados')}.` : '' })}</T>
      {lastDbError && total == null && <T size={14} style={{ marginTop: 8, color: theme.accent }}>{tLauncher('sincronizar.base_dados_nao_abriu')}</T>}

      <SectionTitle>{tLauncher('sincronizar.copia_nuvem')}</SectionTitle>
      <T size={14} muted>{tLauncher('sincronizar.desligada_omissao_sem_ligar')}</T>
      <T size={14} muted style={{ marginTop: 8 }}>{account ? tLauncher('sincronizar.conta', { account }) : account === null ? tLauncher('sincronizar.sem_conta_conversas_neste') : tLauncher('sincronizar.verificar_conta')}</T>
      <Chips>
        <Chip label={tLauncher('sincronizar.desligada')} active={!prefs.enabled} onPress={() => update({ enabled: false })} />
        <Chip label={tLauncher('sincronizar.ligada')} active={prefs.enabled} onPress={() => { if (!prefs.enabled) turnOn(); }} />
      </Chips>
      <T size={14} muted style={{ marginTop: 12 }}>{tLauncher('sincronizar.areas_enviar')}</T>
      <Chips>{AREAS.map((a) => <Chip key={a} label={AREA_LABEL[a]} active={prefs.areas.includes(a)} onPress={() => toggleArea(a)} />)}</Chips>
      <T size={13} muted style={{ marginTop: 8 }}>{prefs.areas.length ? prefs.areas.map((a) => `${AREA_LABEL[a]}: ${SENT[a]}`).join('. ') + '.' : tLauncher('sincronizar.nenhuma_area_escolhida_nada')}</T>
      <T size={14} muted style={{ marginTop: 12 }}>{tLauncher('sincronizar.sincronizacao_automatica_ao_abrir')}</T>
      <Chips>
        <Chip label={tLauncher('sincronizar.so_wi_fi')} active={prefs.wifiOnly} onPress={() => update({ wifiOnly: true })} />
        <Chip label={tLauncher('sincronizar.wi_fi_dados_moveis')} active={!prefs.wifiOnly} onPress={() => update({ wifiOnly: false })} />
      </Chips>
      {!account && <Row title={tLauncher('sincronizar.entrar_nas_conversas')} subtitle={tLauncher('sincronizar.sincronizacao_usa_mesma_conta')} onPress={() => go('chat', 'account')} />}
      {prefs.enabled && <Row title={tLauncher('sincronizar.sincronizar_agora')} subtitle={statusLine} onPress={() => { if (!status.running) syncNow(); }} />}
      {!!status.lastError && <T size={14} style={{ marginTop: 8, color: theme.accent }}>{status.lastError}</T>}
      {!!account && <Row title={tLauncher('sincronizar.apagar_dados_nuvem_2')} destructive subtitle={busy === 'wipe' ? tLauncher('sincronizar.apagar_2') : tLauncher('sincronizar.apaga_copia_desta_conta')} onPress={busy ? undefined : wipe} />}

      <SectionTitle>{tLauncher('sincronizar.copias_seguranca')}</SectionTitle>
      <T size={14} muted>{tLauncher('sincronizar.copias_base_dados_guardadas')}</T>
      <Row title={tLauncher('sincronizar.criar_copia_agora')} subtitle={busy === 'backup' ? tLauncher('sincronizar.criar_copia') : busy === 'restore' ? tLauncher('sincronizar.repor_copia') : undefined} onPress={busy ? undefined : backupNow} />
      {!backups.length
        ? <T size={14} muted style={{ marginTop: 8 }}>{tLauncher('sincronizar.ainda_nao_ha_copias')}</T>
        : backups.map((b) => (
          <Row key={b.name} title={`${b.name.startsWith('antes-de-repor') ? tLauncher('sincronizar.antes_repor') : ''}${when(b.at)}`} subtitle={size(b.size)} onPress={busy ? undefined : () => openBackup(b)} onLongPress={() => removeBackup(b)} />
        ))}
    </>
  );
}

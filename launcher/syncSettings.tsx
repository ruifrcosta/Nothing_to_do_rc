// Definições: base de dados do telefone, sincronização opcional com a nuvem e cópias de segurança.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Chip, Chips, Row, SectionTitle, T } from '@nothing/ui/kit';
import { createBackup, deleteBackup, exportBackup, lastDbError, listBackups, restoreBackup, tableCounts, type Backup } from '@nothing/core/db';
import { AREAS, AREA_LABEL, type Area } from '@nothing/core/schema';
import { getPrefs, getStatus, onStatus, resetCursor, setPrefs, startAutoSync, syncNow, wipeCloud, type SyncPrefs, type SyncStatus } from '@nothing/services/sync';
import { currentUser, refreshSession } from '@nothing/services/neon';

const when = (t: number) => new Date(t).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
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
    try { const u = currentUser() ?? (await refreshSession()); setAccount(u ? u.email || u.name || 'conta das Conversas' : null); } catch { setAccount(null); }
  }, []);
  useEffect(() => { refresh(); startAutoSync(); return onStatus(setS); }, [refresh]);

  if (!prefs || !status) return <><SectionTitle>Base de dados e sincronização</SectionTitle><T size={14} muted>A ler a base de dados.</T></>;

  const update = async (patch: Partial<SyncPrefs>) => setP(await setPrefs(patch));

  const turnOn = () => {
    if (!account) {
      Alert.alert('Precisa de uma conta', 'A sincronização usa a conta das Conversas. Entre ou crie uma conta e volte aqui.', [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Abrir Conversas', onPress: () => go('chat', 'account') },
      ]);
      return;
    }
    const list = prefs.areas.map((a) => `${AREA_LABEL[a]}: ${SENT[a]}.`).join('\n');
    Alert.alert('Ligar a sincronização?', `Fica uma cópia na nuvem do NOTHING (Neon, Frankfurt), ligada à conta ${account}. Só essa conta lhe tem acesso.\n\n${list}\n\nNão são enviadas palavras-passe nem chaves.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Ligar', onPress: async () => { await update({ enabled: true }); syncNow(); } },
    ]);
  };

  const toggleArea = (a: Area) => {
    const next = prefs.areas.includes(a) ? prefs.areas.filter((x) => x !== a) : [...prefs.areas, a];
    update({ areas: AREAS.filter((x) => next.includes(x)) });
  };

  const wipe = () => Alert.alert('Apagar os dados na nuvem?', 'Apaga tudo o que esta conta tem na nuvem e desliga a sincronização. Os dados no telefone ficam como estão.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => {
      setBusy('wipe');
      try { const n = await wipeCloud(); Alert.alert('Dados apagados', n ? `Foram apagados ${n} registos da nuvem.` : 'Não havia dados desta conta na nuvem.'); }
      catch { Alert.alert('Não foi possível apagar', 'Verifique a ligação e a sessão das Conversas e tente de novo.'); }
      setBusy(null); refresh();
    } },
  ]);

  const backupNow = async () => {
    setBusy('backup');
    try { await createBackup(); await refresh(); }
    catch { Alert.alert('Não foi possível criar a cópia', 'A base de dados não respondeu. Tente de novo.'); }
    setBusy(null);
  };

  const openBackup = (b: Backup) => Alert.alert(`Cópia de ${when(b.at)}`, 'Pode guardá-la numa pasta à escolha ou repor os dados desta cópia.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Guardar numa pasta', onPress: async () => {
      try { const r = await exportBackup(b.name); if (r === 'ok') Alert.alert('Cópia guardada', 'O ficheiro ficou na pasta que escolheu.'); }
      catch { Alert.alert('Não foi possível guardar', 'Escolha outra pasta e tente de novo.'); }
    } },
    { text: 'Repor', style: 'destructive', onPress: () => Alert.alert('Repor esta cópia?', 'Os dados actuais da Carteira, Tarefas, Notas, Bem-estar e Treino são substituídos pelos desta cópia. Antes disso, é criada uma cópia do estado actual.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Repor', style: 'destructive', onPress: async () => {
        setBusy('restore');
        try { await restoreBackup(b.name); await resetCursor(); Alert.alert('Cópia reposta', 'Os dados foram repostos.'); }
        catch { Alert.alert('Não foi possível repor', 'A cópia pode estar danificada. Os dados actuais não foram alterados.'); }
        setBusy(null); refresh();
      } },
    ]) },
  ]);

  const removeBackup = (b: Backup) => Alert.alert('Apagar esta cópia?', `Cópia de ${when(b.at)}.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { await deleteBackup(b.name).catch(() => {}); refresh(); } },
  ]);

  const statusLine = status.running ? 'A sincronizar.'
    : status.lastAt ? `Última sincronização: ${when(status.lastAt)}. Enviados ${status.pushed}, recebidos ${status.pulled}.`
    : 'Ainda não sincronizou.';

  return (
    <>
      <SectionTitle>Base de dados e sincronização</SectionTitle>
      <T size={14} muted>Os dados da Carteira, Tarefas, Notas, Bem-estar e Treino ficam numa base de dados neste telefone.{total != null ? ` ${total} ${total === 1 ? 'registo guardado' : 'registos guardados'}.` : ''}</T>
      {lastDbError && total == null && <T size={14} style={{ marginTop: 8, color: theme.accent }}>A base de dados não abriu. As apps continuam com o armazenamento anterior. Reinicie a app e, se continuar, partilhe o registo de erros.</T>}

      <SectionTitle>Cópia na nuvem</SectionTitle>
      <T size={14} muted>Desligada por omissão: sem a ligar, nada sai do telefone. Ligada, envia as áreas escolhidas para a nuvem do NOTHING, ligadas à sua conta das Conversas, e junta as alterações de outros telefones com a mesma conta. Se o mesmo registo mudar em dois sítios, fica a alteração mais recente.</T>
      <T size={14} muted style={{ marginTop: 8 }}>{account ? `Conta: ${account}.` : account === null ? 'Sem conta das Conversas neste telefone.' : 'A verificar a conta.'}</T>
      <Chips>
        <Chip label="Desligada" active={!prefs.enabled} onPress={() => update({ enabled: false })} />
        <Chip label="Ligada" active={prefs.enabled} onPress={() => { if (!prefs.enabled) turnOn(); }} />
      </Chips>
      <T size={14} muted style={{ marginTop: 12 }}>Áreas a enviar</T>
      <Chips>{AREAS.map((a) => <Chip key={a} label={AREA_LABEL[a]} active={prefs.areas.includes(a)} onPress={() => toggleArea(a)} />)}</Chips>
      <T size={13} muted style={{ marginTop: 8 }}>{prefs.areas.length ? prefs.areas.map((a) => `${AREA_LABEL[a]}: ${SENT[a]}`).join('. ') + '.' : 'Nenhuma área escolhida: nada é enviado.'}</T>
      <T size={14} muted style={{ marginTop: 12 }}>Sincronização automática (ao abrir a app e de 15 em 15 minutos)</T>
      <Chips>
        <Chip label="Só por Wi-Fi" active={prefs.wifiOnly} onPress={() => update({ wifiOnly: true })} />
        <Chip label="Wi-Fi e dados móveis" active={!prefs.wifiOnly} onPress={() => update({ wifiOnly: false })} />
      </Chips>
      {!account && <Row title="Entrar nas Conversas" subtitle="A sincronização usa a mesma conta" onPress={() => go('chat', 'account')} />}
      {prefs.enabled && <Row title="Sincronizar agora" subtitle={statusLine} onPress={() => { if (!status.running) syncNow(); }} />}
      {!!status.lastError && <T size={14} style={{ marginTop: 8, color: theme.accent }}>{status.lastError}</T>}
      {!!account && <Row title="Apagar dados na nuvem" subtitle={busy === 'wipe' ? 'A apagar.' : 'Apaga a cópia desta conta e desliga a sincronização'} onPress={busy ? undefined : wipe} />}

      <SectionTitle>Cópias de segurança</SectionTitle>
      <T size={14} muted>Cópias da base de dados guardadas na memória da app (ficam as cinco mais recentes). Toque numa cópia para a guardar numa pasta ou repor. Toque longo para apagar.</T>
      <Row title="Criar cópia agora" subtitle={busy === 'backup' ? 'A criar a cópia.' : busy === 'restore' ? 'A repor a cópia.' : undefined} onPress={busy ? undefined : backupNow} />
      {!backups.length
        ? <T size={14} muted style={{ marginTop: 8 }}>Ainda não há cópias.</T>
        : backups.map((b) => (
          <Row key={b.name} title={`${b.name.startsWith('antes-de-repor') ? 'Antes de repor, ' : ''}${when(b.at)}`} subtitle={size(b.size)} onPress={busy ? undefined : () => openBackup(b)} onLongPress={() => removeBackup(b)} />
        ))}
    </>
  );
}

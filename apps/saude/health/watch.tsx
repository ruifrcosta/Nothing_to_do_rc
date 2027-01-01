import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { featureSupport, useCapabilities } from '@nothing/core/capabilities';
import { Button, Card, Dot, Loading, Screen, SectionTitle, T, tap, SwitchRow, Switch } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { fmtDuration, fmtInt } from '../wellbeing/store';
import { canWrite, isConnected, openHealthInstall, openHealthSettings, refreshHealth, requestAccess, setHcPrefs, useHealth } from './connect';
import { KEY_LABEL, READ_KEYS, latestWeight, sourceName, sourcesText, statusText } from './sources';
import { tSaude } from '../i18n';

const pad = (n: number) => String(n).padStart(2, '0');
const when = (ms: number) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function PrefSwitch({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <SwitchRow title={label} subtitle={hint} value={value} onValueChange={onChange} disabled={disabled} />;
}

/** Ligação ao relógio pelo Health Connect: estado, autorizações, origens, escrita e últimas leituras. */
export function WatchScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const h = useHealth();
  const watchSupport = featureSupport(useCapabilities(), 'watch');
  const [msg, setMsg] = useState<string | null>(null);
  const connected = isConnected(h);
  const readCount = h.granted.filter((k) => k.startsWith('read:')).length;

  const connect = async (withWrite: boolean) => {
    setMsg(null);
    const r = await requestAccess(withWrite);
    if (r === null) setMsg('O ecrã de autorizações do Health Connect não abriu. Abra as definições do Health Connect e autorize o FDAIE.');
    else if (!r.some((k) => k.startsWith('read:'))) setMsg('Nenhuma autorização dada. Pode tentar de novo quando quiser.');
    else tap('success');
  };
  const setWrite = async (key: 'writeWater' | 'writeWeight' | 'writeWorkout', v: boolean, perm: 'hydration' | 'weight' | 'exercise') => {
    if (v && !canWrite(perm, h)) {
      const r = await requestAccess(true);
      if (!r || !r.includes(`write:${perm}`)) { setMsg('Sem autorização de escrita no Health Connect para este tipo de dados.'); return; }
    }
    setHcPrefs({ [key]: v });
  };

  const today = new Date();
  const k = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const d = h.days[k] ?? {};
  const weight = latestWeight(h.days);
  const lastSleep = h.sessions.sleep[0];
  const lastEx = h.sessions.exercise[0];

  let hero: React.ReactNode;
  if (h.status === 'none') {
    hero = <><Dot size={26}>{tSaude('health_watch.so_telefone')}</Dot><T muted size={15} style={{ marginTop: 8 }}>{statusText('none')}</T></>;
  } else if (h.status === 'unavailable') {
    hero = (
      <>
        <Dot size={26}>{tSaude('health_watch.health_connect_falta')}</Dot>
        <T muted size={15} style={{ marginTop: 8, lineHeight: 22 }}>{statusText('unavailable', h.manufacturer)}</T>
        {!/huawei|honor/i.test(h.manufacturer) && <Button kind="accent" label={tSaude('health_watch.instalar_health_connect')} onPress={() => { if (!openHealthInstall()) setMsg('A loja do telefone não abriu. Procure "Health Connect" na loja de apps.'); }} style={{ marginTop: 16 }} />}
        {/huawei|honor/i.test(h.manufacturer) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            <Button kind="accent" label={tSaude('health_watch.passos_telefone')} onPress={() => go('wellbeing', 'passos')} />
            <Button kind="ghost" label={tSaude('health_watch.registar_sono')} onPress={() => go('wellbeing', 'sono')} />
          </View>
        )}
      </>
    );
  } else if (h.status === 'update') {
    hero = (
      <>
        <Dot size={26}>{tSaude('health_watch.actualizar_health_connect')}</Dot>
        <T muted size={15} style={{ marginTop: 8 }}>{statusText('update')}</T>
        <Button kind="accent" label={tSaude('health_watch.actualizar')} onPress={() => { if (!openHealthInstall()) setMsg('A loja do telefone não abriu. Procure "Health Connect" na loja de apps.'); }} style={{ marginTop: 16 }} />
      </>
    );
  } else if (!connected) {
    hero = (
      <>
        <Dot size={26}>{tSaude('health_watch.ligar_relogio')}</Dot>
        <T muted size={15} style={{ marginTop: 8, lineHeight: 22 }}>{tSaude('health_watch.fdaie_le_health_connect')}</T>
        <Button kind="accent" label={tSaude('health_watch.autorizar_leitura')} onPress={() => connect(false)} style={{ marginTop: 16 }} />
      </>
    );
  } else {
    hero = (
      <>
        <T size={12} muted weight="600">{tSaude('health_watch.ligado_ao_health_connect')}</T>
        <Dot size={28} style={{ marginTop: 4 }}>{sourcesText(h.sources) || tSaude('health_watch.sem_origens_ainda')}</Dot>
        <T muted size={14} style={{ marginTop: 8 }}>{tSaude('health_watch.tipos_autorizados', { readCount, READ_KEYSLength: READ_KEYS.length, v: h.readAt ? tSaude('health_watch.lido', { v: pad(new Date(h.readAt).getHours()), v2: pad(new Date(h.readAt).getMinutes()) }) : '' })}</T>
        {!h.sources.length && <T size={13} muted style={{ marginTop: 8 }}>{tSaude('health_watch.abra_app_relogio_active')}</T>}
      </>
    );
  }

  return (
    <Screen title={tSaude('health_watch.relogio')} onRefresh={connected ? () => refreshHealth(true) : undefined} refreshing={h.loading}>
      <Card style={{ paddingVertical: 24 }}>{hero}</Card>
      {!!msg && <T size={14} style={{ color: theme.accent }}>{msg}</T>}
      {!!h.error && <T size={14} style={{ color: theme.accent }}>{h.error}</T>}

      {connected && (
        <>
          <SectionTitle>{tSaude('health_watch.hoje_relogio')}</SectionTitle>
          {h.loading && !h.readAt ? <Loading label={tSaude('health_watch.ler_health_connect')} /> : (
            <Group>
              <Line title={tSaude('health_watch.passos')} subtitle={typeof d.steps === 'number' ? fmtInt(d.steps) : tSaude('health_watch.sem_dados_hoje')} onPress={() => go('wellbeing', 'passos')} />
              <Line title={tSaude('health_watch.coracao')} subtitle={h.heart ? tSaude('health_watch.bpm', { Math: Math.round(h.heart.bpm), v: pad(new Date(h.heart.at).getHours()), v2: pad(new Date(h.heart.at).getMinutes()), v3: typeof d.restingHr === 'number' ? tSaude('health_watch.repouso_bpm', { Math: Math.round(d.restingHr) }) : '' }) : typeof d.restingHr === 'number' ? tSaude('health_watch.repouso_bpm_2', { Math: Math.round(d.restingHr) }) : tSaude('health_watch.sem_medicoes_nas_ultimas')} />
              <Line title={tSaude('health_watch.calorias_gastas')} subtitle={typeof d.kcal === 'number' ? `${fmtInt(d.kcal)} kcal` : tSaude('health_watch.sem_dados_hoje')} />
              <Line title={tSaude('health_watch.exercicio')} subtitle={typeof d.exerciseMin === 'number' ? fmtDuration(d.exerciseMin) : tSaude('health_watch.sem_sessoes_hoje')} />
              <Line title={tSaude('health_watch.ultimo_sono')} subtitle={lastSleep ? tSaude('health_watch.acabou', { v: fmtDuration((lastSleep.end - lastSleep.start) / 60000), v2: when(lastSleep.end), v3: sourceName(lastSleep.source) }) : tSaude('health_watch.sem_sessoes_sono_nos')} onPress={() => go('wellbeing', 'sono')} />
              <Line last title={tSaude('health_watch.peso')} subtitle={weight ? `${String(weight.kg).replace('.', ',')} kg, ${weight.day.split('-').reverse().slice(0, 2).join('/')}` : tSaude('health_watch.sem_registos_nos_ultimos')} />
            </Group>
          )}
          {lastEx && (
            <>
              <SectionTitle>{tSaude('health_watch.ultima_sessao_exercicio')}</SectionTitle>
              <Group>
                <Line last title={lastEx.title || tSaude('health_watch.exercicio')} subtitle={`${fmtDuration((lastEx.end - lastEx.start) / 60000)}, ${when(lastEx.start)}, ${sourceName(lastEx.source)}`} />
              </Group>
            </>
          )}

          <SectionTitle>{tSaude('health_watch.escrever_health_connect')}</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            <PrefSwitch label={tSaude('health_watch.agua_registada_fdaie')} value={h.prefs.writeWater} onChange={(v) => setWrite('writeWater', v, 'hydration')} />
            <PrefSwitch label={tSaude('health_watch.peso_registado_fdaie')} value={h.prefs.writeWeight} onChange={(v) => setWrite('writeWeight', v, 'weight')} />
            <PrefSwitch label={tSaude('health_watch.treinos_terminados_treino')} value={h.prefs.writeWorkout} onChange={(v) => setWrite('writeWorkout', v, 'exercise')} />
          </Card>
          <T size={12} muted>{tSaude('health_watch.desligado_omissao_opcao_ligada')}</T>

          <SectionTitle>{tSaude('health_watch.autorizacoes')}</SectionTitle>
          <Group>
            {READ_KEYS.map((key) => <Line key={key} title={KEY_LABEL[key]} right={<T size={13} style={{ color: h.granted.includes(key) ? theme.accent : theme.muted }}>{h.granted.includes(key) ? tSaude('health_watch.autorizado') : tSaude('health_watch.sem_acesso')}</T>} />)}
            <Line last title={tSaude('health_watch.mudar_autorizacoes')} subtitle={tSaude('health_watch.abre_ecra_health_connect')} onPress={() => connect(true)} />
          </Group>
        </>
      )}

      {h.status === 'available' && (
        <Group>
          <Line title={tSaude('health_watch.definicoes_health_connect')} subtitle={tSaude('health_watch.origens_dados_guardados_acessos')} onPress={() => { if (!openHealthSettings()) setMsg('As definições do Health Connect não abriram neste telefone.'); }} />
          <Line last title={tSaude('health_watch.como_fdaie_usa_estes')} subtitle={tSaude('health_watch.fica_tudo_telefone')} onPress={() => go('health', 'privacidade')} />
        </Group>
      )}

      <SectionTitle>{tSaude('health_watch.relogios_funcionam')}</SectionTitle>
      <T size={14} muted style={{ lineHeight: 21 }}>{tSaude('health_watch.funcionam_relogios_cujas_apps')}</T>
      {!watchSupport.ok && <T size={14} muted style={{ lineHeight: 21, marginTop: 8 }}>{watchSupport.reason}</T>}
    </Screen>
  );
}

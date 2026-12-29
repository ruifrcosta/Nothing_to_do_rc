import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { featureSupport, useCapabilities } from '@nothing/core/capabilities';
import { Button, Card, Dot, Loading, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { Group, Line } from '@nothing/services/productivity/shared';
import { fmtDuration, fmtInt } from '../wellbeing/store';
import { canWrite, isConnected, openHealthInstall, openHealthSettings, refreshHealth, requestAccess, setHcPrefs, useHealth } from './connect';
import { KEY_LABEL, READ_KEYS, latestWeight, sourceName, sourcesText, statusText } from './sources';

const pad = (n: number) => String(n).padStart(2, '0');
const when = (ms: number) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function PrefSwitch({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ flex: 1 }}>
        <T size={16}>{label}</T>
        {!!hint && <T size={13} muted>{hint}</T>}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: theme.accent, false: theme.line }} thumbColor="#FFFFFF" accessibilityLabel={label} />
    </View>
  );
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
    if (r === null) setMsg('O ecrã de autorizações do Health Connect não abriu. Abra as definições do Health Connect e autorize o NOTHING.');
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
    hero = <><Dot size={26}>Só no telefone</Dot><T muted size={15} style={{ marginTop: 8 }}>{statusText('none')}</T></>;
  } else if (h.status === 'unavailable') {
    hero = (
      <>
        <Dot size={26}>Health Connect em falta</Dot>
        <T muted size={15} style={{ marginTop: 8, lineHeight: 22 }}>{statusText('unavailable', h.manufacturer)}</T>
        {!/huawei|honor/i.test(h.manufacturer) && <Button kind="accent" label="Instalar o Health Connect" onPress={() => { if (!openHealthInstall()) setMsg('A loja do telefone não abriu. Procure "Health Connect" na loja de apps.'); }} style={{ marginTop: 16 }} />}
        {/huawei|honor/i.test(h.manufacturer) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            <Button kind="accent" label="Passos do telefone" onPress={() => go('wellbeing', 'passos')} />
            <Button kind="ghost" label="Registar o sono" onPress={() => go('wellbeing', 'sono')} />
          </View>
        )}
      </>
    );
  } else if (h.status === 'update') {
    hero = (
      <>
        <Dot size={26}>Actualizar o Health Connect</Dot>
        <T muted size={15} style={{ marginTop: 8 }}>{statusText('update')}</T>
        <Button kind="accent" label="Actualizar" onPress={() => { if (!openHealthInstall()) setMsg('A loja do telefone não abriu. Procure "Health Connect" na loja de apps.'); }} style={{ marginTop: 16 }} />
      </>
    );
  } else if (!connected) {
    hero = (
      <>
        <Dot size={26}>Ligar o relógio</Dot>
        <T muted size={15} style={{ marginTop: 8, lineHeight: 22 }}>O NOTHING lê do Health Connect o que o relógio e as apps de saúde lá escrevem: Samsung Health, Google Fit, Fitbit, Garmin Connect e outras. Os dados ficam no telefone.</T>
        <Button kind="accent" label="Autorizar leitura" onPress={() => connect(false)} style={{ marginTop: 16 }} />
      </>
    );
  } else {
    hero = (
      <>
        <T size={12} muted weight="600">Ligado ao Health Connect</T>
        <Dot size={28} style={{ marginTop: 4 }}>{sourcesText(h.sources) || 'Sem origens ainda'}</Dot>
        <T muted size={14} style={{ marginTop: 6 }}>{`${readCount} de ${READ_KEYS.length} tipos autorizados${h.readAt ? `, lido às ${pad(new Date(h.readAt).getHours())}:${pad(new Date(h.readAt).getMinutes())}` : ''}.`}</T>
        {!h.sources.length && <T size={13} muted style={{ marginTop: 6 }}>Abra a app do relógio e active a partilha com o Health Connect nas definições dela.</T>}
      </>
    );
  }

  return (
    <Screen title="Relógio" onRefresh={connected ? () => refreshHealth(true) : undefined} refreshing={h.loading}>
      <Card style={{ paddingVertical: 24 }}>{hero}</Card>
      {!!msg && <T size={14} style={{ color: theme.accent }}>{msg}</T>}
      {!!h.error && <T size={14} style={{ color: theme.accent }}>{h.error}</T>}

      {connected && (
        <>
          <SectionTitle>Hoje, do relógio</SectionTitle>
          {h.loading && !h.readAt ? <Loading label="A ler o Health Connect" /> : (
            <Group>
              <Line title="Passos" subtitle={typeof d.steps === 'number' ? fmtInt(d.steps) : 'Sem dados hoje'} onPress={() => go('wellbeing', 'passos')} />
              <Line title="Coração" subtitle={h.heart ? `${Math.round(h.heart.bpm)} bpm às ${pad(new Date(h.heart.at).getHours())}:${pad(new Date(h.heart.at).getMinutes())}${typeof d.restingHr === 'number' ? `, repouso ${Math.round(d.restingHr)} bpm` : ''}` : typeof d.restingHr === 'number' ? `Repouso ${Math.round(d.restingHr)} bpm` : 'Sem medições nas últimas 24 horas'} />
              <Line title="Calorias gastas" subtitle={typeof d.kcal === 'number' ? `${fmtInt(d.kcal)} kcal` : 'Sem dados hoje'} />
              <Line title="Exercício" subtitle={typeof d.exerciseMin === 'number' ? fmtDuration(d.exerciseMin) : 'Sem sessões hoje'} />
              <Line title="Último sono" subtitle={lastSleep ? `${fmtDuration((lastSleep.end - lastSleep.start) / 60000)}, acabou ${when(lastSleep.end)}, ${sourceName(lastSleep.source)}` : 'Sem sessões de sono nos últimos 14 dias'} onPress={() => go('wellbeing', 'sono')} />
              <Line last title="Peso" subtitle={weight ? `${String(weight.kg).replace('.', ',')} kg, ${weight.day.split('-').reverse().slice(0, 2).join('/')}` : 'Sem registos nos últimos 30 dias'} />
            </Group>
          )}
          {lastEx && (
            <>
              <SectionTitle>Última sessão de exercício</SectionTitle>
              <Group>
                <Line last title={lastEx.title || 'Exercício'} subtitle={`${fmtDuration((lastEx.end - lastEx.start) / 60000)}, ${when(lastEx.start)}, ${sourceName(lastEx.source)}`} />
              </Group>
            </>
          )}

          <SectionTitle>Escrever no Health Connect</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            <PrefSwitch label="Água registada no NOTHING" value={h.prefs.writeWater} onChange={(v) => setWrite('writeWater', v, 'hydration')} />
            <PrefSwitch label="Peso registado no NOTHING" value={h.prefs.writeWeight} onChange={(v) => setWrite('writeWeight', v, 'weight')} />
            <PrefSwitch label="Treinos terminados no Treino" value={h.prefs.writeWorkout} onChange={(v) => setWrite('writeWorkout', v, 'exercise')} />
          </Card>
          <T size={12} muted>Desligado por omissão. Com a opção ligada, o registo vai também para o Health Connect, onde as outras apps de saúde o podem ver.</T>

          <SectionTitle>Autorizações</SectionTitle>
          <Group>
            {READ_KEYS.map((key) => <Line key={key} title={KEY_LABEL[key]} right={<T size={13} style={{ color: h.granted.includes(key) ? theme.accent : theme.muted }}>{h.granted.includes(key) ? 'Autorizado' : 'Sem acesso'}</T>} />)}
            <Line last title="Mudar autorizações" subtitle="Abre o ecrã do Health Connect" onPress={() => connect(true)} />
          </Group>
        </>
      )}

      {h.status === 'available' && (
        <Group>
          <Line title="Definições do Health Connect" subtitle="Origens, dados guardados e acessos de cada app" onPress={() => { if (!openHealthSettings()) setMsg('As definições do Health Connect não abriram neste telefone.'); }} />
          <Line last title="Como o NOTHING usa estes dados" subtitle="Fica tudo no telefone" onPress={() => go('health', 'privacidade')} />
        </Group>
      )}

      <SectionTitle>Que relógios funcionam</SectionTitle>
      <T size={14} muted style={{ lineHeight: 21 }}>Funcionam os relógios cujas apps escrevem no Health Connect: Samsung Galaxy Watch (Samsung Health), Wear OS e Pixel Watch, Fitbit, Garmin, Withings, Polar, Oura e Mi Fitness, entre outros. A Huawei Health e os relógios Huawei, em geral, não escrevem no Health Connect. Nesse caso, use o sensor de passos do telefone e os registos manuais do NOTHING.</T>
      {!watchSupport.ok && <T size={14} muted style={{ lineHeight: 21, marginTop: 8 }}>{watchSupport.reason}</T>}
    </Screen>
  );
}

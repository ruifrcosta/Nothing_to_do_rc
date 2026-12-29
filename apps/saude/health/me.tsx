import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Share, Switch, View } from 'react-native';
import { clearLearning } from '@nothing/core/learn';
import { chat, useLlm } from '@nothing/core/llm';
import { LockScreen } from '@nothing/services/lock';
import { useNav } from '@nothing/core/nav';
import { hasUnlockMethod, securityAvailable, securityInfo, usePolicy, useSession } from '@nothing/core/security';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, ErrorState, Loading, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { Group, Line } from '@nothing/services/productivity/shared';
import { Bars } from '../wellbeing/charts';
import { removeReminder } from '../wellbeing/reminders';
import { KEYS, WEEKDAY_ABBR, fmtInt, parseDay, write } from '../wellbeing/store';
import { getFasting, wipeFasting } from '../fasting/store';
import { loadTreino, treino } from '@nothing/services/treino/ponte';
import { clearHealthCache } from './connect';
import { ME_AREAS, ME_AREA_LABEL, ME_AREA_SOURCE, exportSnapshot, insights, phrasePrompt, type Insight, type MeArea, type MeSnapshot } from './insights';
import { DEFAULT_ME, buildSnapshot, loadMePrefs, saveMePrefs, type MePrefs } from './meData';

/** A Visão 360 fica atrás do bloqueio das apps, quando está ligado, mesmo que a Saúde não esteja na lista. */
function useMeLocked() {
  const [policy, ready] = usePolicy();
  const session = useSession();
  if (!securityAvailable() || !ready || !policy.enabled) return false;
  if (session.unlocked) return false;
  return hasUnlockMethod(securityInfo(), policy);
}

function usePrefs(): [MePrefs, (p: MePrefs) => void] {
  const [p, setP] = useState<MePrefs>(DEFAULT_ME);
  useEffect(() => { loadMePrefs().then(setP).catch(() => {}); }, []);
  const set = useCallback((n: MePrefs) => { setP(n); saveMePrefs(n); }, []);
  return [p, set];
}

function ToneDot({ tone }: { tone: Insight['tone'] }) {
  const { theme } = useTheme();
  return <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: tone === 'atencao' ? theme.accent : tone === 'bom' ? theme.ink : theme.line }} />;
}

/** Eu: visão 360 dos próprios dados no NOTHING, calculada e guardada só no telefone. */
export function MeScreen() {
  const { theme } = useTheme();
  const { go } = useNav();
  const locked = useMeLocked();
  const [prefs] = usePrefs();
  const llm = useLlm();
  const [snap, setSnap] = useState<MeSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [phrase, setPhrase] = useState<string | null>(null);
  const [phrasing, setPhrasing] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true); setError(false);
    try { setSnap(await buildSnapshot(prefs.areas)); } catch { setError(true); }
    setLoading(false);
  }, [prefs.areas]);
  useEffect(() => { if (!locked) reload(); }, [locked, reload]);

  const list = useMemo(() => (snap ? insights(snap, prefs.areas) : []), [snap, prefs.areas]);

  if (locked) return <LockScreen scope="health" />;

  const doPhrase = async () => {
    if (!list.length || phrasing) return;
    setPhrasing(true); setPhrase('');
    try {
      const r = await chat([{ role: 'user', content: phrasePrompt(list) }], (acc) => setPhrase(acc), { maxTokens: 220, temperature: 0.3 });
      setPhrase(r);
    } catch { setPhrase(null); }
    setPhrasing(false);
  };

  const chartOf = (vals: (number | null)[], fmt: (v: number) => string) => snap ? (
    <Bars data={snap.days.slice(-7).map((d, i) => ({ label: WEEKDAY_ABBR[parseDay(d).getDay()], value: vals.slice(-7)[i] ?? 0, highlight: i === 6 }))} height={90} format={fmt} />
  ) : null;

  return (
    <Screen title="Eu" subtitle="Visão 360, só neste telefone" onRefresh={reload} refreshing={loading}>
      {error ? <ErrorState message="Não foi possível juntar os dados. Tente de novo." onRetry={reload} /> : !snap ? <Loading label="A juntar os seus dados" /> : (
        <>
          <Card style={{ gap: 12, paddingVertical: 22 }}>
            <T size={12} muted weight="600">Esta semana</T>
            {list.length === 0 ? (
              <T size={15} muted style={{ lineHeight: 22 }}>Ainda há poucos dados. À medida que regista passos, sono, treinos, jejuns ou hábitos, as observações aparecem aqui.</T>
            ) : list.slice(0, 6).map((i) => (
              <View key={i.id} style={{ flexDirection: 'row', gap: 12 }}>
                <ToneDot tone={i.tone} />
                <View style={{ flex: 1 }}>
                  <T size={15} weight="600">{i.title}</T>
                  <T size={15} style={{ lineHeight: 22 }}>{i.text}</T>
                </View>
              </View>
            ))}
            {llm.status === 'ready' && list.length > 0 && (
              phrase !== null ? <T size={15} style={{ lineHeight: 23, color: theme.ink }}>{phrase || 'A escrever'}</T>
                : <Button kind="ghost" label="Resumir com o modelo local" onPress={doPhrase} />
            )}
          </Card>

          {snap.steps.some((v) => v !== null) && (
            <>
              <SectionTitle>Passos</SectionTitle>
              {chartOf(snap.steps, (v) => `${fmtInt(v)} passos`)}
            </>
          )}
          {snap.sleepMin.some((v) => v !== null) && (
            <>
              <SectionTitle>Sono</SectionTitle>
              {chartOf(snap.sleepMin.map((v) => (v === null ? null : v / 60)), (v) => `${v.toFixed(1).replace('.', ',')} h`)}
            </>
          )}
          {snap.workoutMin.some((v) => v > 0) && (
            <>
              <SectionTitle>Minutos de treino</SectionTitle>
              {chartOf(snap.workoutMin, (v) => `${Math.round(v)} min`)}
            </>
          )}

          {list.length > 6 && (
            <>
              <SectionTitle>Outras observações</SectionTitle>
              <Group>
                {list.slice(6).map((i, n, arr) => <Line key={i.id} last={n === arr.length - 1} title={i.title} subtitle={i.text} />)}
              </Group>
            </>
          )}
        </>
      )}

      <SectionTitle>Privacidade</SectionTitle>
      <Group>
        <Line title="O que é usado e como apagar" subtitle={`${prefs.areas.length} de ${ME_AREAS.length} áreas incluídas. Nada sai do telefone.`} onPress={() => go('health', 'privacidade')} />
        <Line last title="Exportar em JSON" subtitle="Cópia do que a Visão 360 usa, para guardar" onPress={async () => { if (!snap) return; try { await Share.share({ title: 'Visão 360 do NOTHING', message: exportSnapshot(snap, prefs.areas) }); } catch {} }} />
      </Group>
    </Screen>
  );
}

/** Painel de privacidade da Saúde e da Visão 360: o que é usado, onde fica, áreas incluídas e apagar por área. */
export function PrivacyScreen() {
  const { theme } = useTheme();
  const [prefs, setPrefs] = usePrefs();
  const [done, setDone] = useState<string | null>(null);
  const toggle = (a: MeArea, v: boolean) => setPrefs({ ...prefs, areas: v ? [...prefs.areas, a] : prefs.areas.filter((x) => x !== a) });

  const confirm = (title: string, text: string, run: () => Promise<void> | void) => Alert.alert(title, `${text} Não se pode desfazer.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { try { await run(); setDone(`${title}: feito.`); tap('success'); } catch { setDone('Não foi possível apagar. Tente de novo.'); } } },
  ]);

  return (
    <Screen title="Privacidade">
      <Card style={{ gap: 10 }}>
        <Dot size={24}>Fica no telefone</Dot>
        <T size={15} style={{ lineHeight: 23 }}>A Saúde, o Jejum e a Visão 360 calculam tudo neste telefone. Nada é enviado para servidores, vendido ou usado para publicidade. O modelo do FDAIE também corre no telefone.</T>
        <T size={15} style={{ lineHeight: 23 }}>O Jejum, o que vem do Health Connect e a Visão 360 nunca entram na cópia na nuvem do NOTHING. O Bem-estar e o Treino só vão para a nuvem se ligar a sincronização nas Definições.</T>
      </Card>

      <SectionTitle>Áreas incluídas na Visão 360</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {ME_AREAS.map((a) => (
          <View key={a} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T size={16}>{ME_AREA_LABEL[a]}</T>
              <T size={13} muted>{ME_AREA_SOURCE[a]}</T>
            </View>
            <Switch value={prefs.areas.includes(a)} onValueChange={(v) => toggle(a, v)} trackColor={{ true: theme.accent, false: theme.line }} thumbColor="#FFFFFF" accessibilityLabel={ME_AREA_LABEL[a]} />
          </View>
        ))}
      </Card>

      <SectionTitle>Apagar por área</SectionTitle>
      <Group>
        <Line title="Jejum" subtitle="Histórico, plano, conversa com o treinador e lembrete" onPress={() => confirm('Apagar o Jejum', 'Apaga todos os dados do Jejum.', async () => { const f = await getFasting(); await removeReminder(f.reminder?.ids); wipeFasting(); })} />
        <Line title="Cópia do relógio" subtitle="O que foi lido do Health Connect (os dados no Health Connect ficam)" onPress={() => confirm('Apagar a cópia do relógio', 'Apaga a cópia local dos dados lidos do Health Connect.', clearHealthCache)} />
        <Line title="Água" subtitle="Registos de água do Bem-estar" onPress={() => confirm('Apagar a água', 'Apaga todos os registos de água.', () => write(KEYS.water, {}))} />
        <Line title="Sono" subtitle="Noites registadas no Bem-estar" onPress={() => confirm('Apagar o sono', 'Apaga todas as noites registadas.', () => write(KEYS.sleep, []))} />
        <Line title="Diário e humor" subtitle="Entradas do diário do Bem-estar" onPress={() => confirm('Apagar o diário', 'Apaga todas as entradas do diário.', () => write(KEYS.journal, []))} />
        <Line title="Peso" subtitle="Registos de peso do Treino" onPress={() => confirm('Apagar o peso', 'Apaga todos os registos de peso.', async () => { const w = await loadTreino(); for (const b of [...w.body]) treino()?.removeBody(b.date); })} />
        <Line last title="Uso do telefone e música" subtitle="Registo de utilização aprendido pelo FDAIE (as preferências confirmadas ficam)" onPress={() => confirm('Apagar o uso do telefone', 'Apaga o registo de apps abertas, pesquisas e música.', () => clearLearning(true))} />
      </Group>
      {!!done && <T size={14}>{done}</T>}
      <T size={12} muted>Treinos, tarefas, finanças e leituras apagam-se nas próprias apps. Aqui pode só excluí-los da Visão 360.</T>
    </Screen>
  );
}

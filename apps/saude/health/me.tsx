import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { clearLearning } from '@nothing/core/learn';
import { chat, useLlm } from '@nothing/core/llm';
import { LockScreen } from '@nothing/services/lock';
import { useNav } from '@nothing/core/nav';
import { hasUnlockMethod, securityAvailable, securityInfo, usePolicy, useSession } from '@nothing/core/security';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Dot, ErrorState, Loading, Screen, SectionTitle, T, tap, alerta, Switch } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { Bars } from '../wellbeing/charts';
import { removeReminder } from '../wellbeing/reminders';
import { KEYS, WEEKDAY_ABBR, fmtInt, parseDay, write } from '../wellbeing/store';
import { getFasting, wipeFasting } from '../fasting/store';
import { loadTreino, treino } from '@nothing/services/treino/ponte';
import { clearHealthCache } from './connect';
import { ME_AREAS, ME_AREA_LABEL, ME_AREA_SOURCE, exportSnapshot, insights, phrasePrompt, type Insight, type MeArea, type MeSnapshot } from './insights';
import { DEFAULT_ME, buildSnapshot, loadMePrefs, saveMePrefs, type MePrefs } from './meData';
import { tSaude } from '../i18n';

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
  return <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 8, backgroundColor: tone === 'atencao' ? theme.accent : tone === 'bom' ? theme.ink : theme.line }} />;
}

/** Eu: visão 360 dos próprios dados no FDAIE, calculada e guardada só no telefone. */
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
    <Screen title="Eu" subtitle={tSaude('health_me.visao_360_so_neste')} onRefresh={reload} refreshing={loading}>
      {error ? <ErrorState message={tSaude('health_me.nao_foi_possivel_juntar')} onRetry={reload} /> : !snap ? <Loading label={tSaude('health_me.juntar_seus_dados')} /> : (
        <>
          <Card style={{ gap: 12, paddingVertical: 24 }}>
            <T size={12} muted weight="600">{tSaude('health_me.esta_semana')}</T>
            {list.length === 0 ? (
              <T size={15} muted style={{ lineHeight: 22 }}>{tSaude('health_me.ainda_ha_poucos_dados')}</T>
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
              phrase !== null ? <T size={15} style={{ lineHeight: 23, color: theme.ink }}>{phrase || tSaude('health_me.escrever')}</T>
                : <Button kind="ghost" label={tSaude('health_me.resumir_modelo_local')} onPress={doPhrase} />
            )}
          </Card>

          {snap.steps.some((v) => v !== null) && (
            <>
              <SectionTitle>{tSaude('health_me.passos')}</SectionTitle>
              {chartOf(snap.steps, (v) => `${fmtInt(v)} passos`)}
            </>
          )}
          {snap.sleepMin.some((v) => v !== null) && (
            <>
              <SectionTitle>{tSaude('health_me.sono')}</SectionTitle>
              {chartOf(snap.sleepMin.map((v) => (v === null ? null : v / 60)), (v) => `${v.toFixed(1).replace('.', ',')} h`)}
            </>
          )}
          {snap.workoutMin.some((v) => v > 0) && (
            <>
              <SectionTitle>{tSaude('health_me.minutos_treino')}</SectionTitle>
              {chartOf(snap.workoutMin, (v) => `${Math.round(v)} min`)}
            </>
          )}

          {list.length > 6 && (
            <>
              <SectionTitle>{tSaude('health_me.outras_observacoes')}</SectionTitle>
              <Group>
                {list.slice(6).map((i, n, arr) => <Line key={i.id} last={n === arr.length - 1} title={i.title} subtitle={i.text} />)}
              </Group>
            </>
          )}
        </>
      )}

      <SectionTitle>{tSaude('health_me.privacidade')}</SectionTitle>
      <Group>
        <Line title={tSaude('health_me.usado_como_apagar')} subtitle={tSaude('health_me.areas_incluidas_nada_sai', { areasLength: prefs.areas.length, ME_AREASLength: ME_AREAS.length })} onPress={() => go('health', 'privacidade')} />
        <Line last title={tSaude('health_me.exportar_json')} subtitle={tSaude('health_me.copia_visao_360_usa')} onPress={async () => { if (!snap) return; try { await Share.share({ get title() { return tSaude('health_me.visao_360_fdaie'); }, message: exportSnapshot(snap, prefs.areas) }); } catch {} }} />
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

  const confirm = (title: string, text: string, run: () => Promise<void> | void) => alerta(title, tSaude('health_me.nao_pode_desfazer', { text }), [
    { text: tSaude('health_me.cancelar'), style: 'cancel' },
    { text: tSaude('health_me.apagar'), style: 'destructive', onPress: async () => { try { await run(); setDone(`${title}: feito.`); tap('success'); } catch { setDone('Não foi possível apagar. Tente de novo.'); } } },
  ]);

  return (
    <Screen title={tSaude('health_me.privacidade')}>
      <Card style={{ gap: 12 }}>
        <Dot size={24}>{tSaude('health_me.fica_telefone')}</Dot>
        <T size={15} style={{ lineHeight: 23 }}>{tSaude('health_me.saude_jejum_visao_360')}</T>
        <T size={15} style={{ lineHeight: 23 }}>{tSaude('health_me.jejum_vem_health_connect')}</T>
      </Card>

      <SectionTitle>{tSaude('health_me.areas_incluidas_visao_360')}</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {ME_AREAS.map((a) => (
          <View key={a} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T size={16}>{ME_AREA_LABEL[a]}</T>
              <T size={13} muted>{ME_AREA_SOURCE[a]}</T>
            </View>
            <Switch value={prefs.areas.includes(a)} onValueChange={(v) => toggle(a, v)} label={ME_AREA_LABEL[a]} />
          </View>
        ))}
      </Card>

      <SectionTitle>{tSaude('health_me.apagar_area')}</SectionTitle>
      <Group>
        <Line title={tSaude('health_me.jejum')} subtitle={tSaude('health_me.historico_plano_conversa_treinador')} onPress={() => confirm('Apagar o Jejum', 'Apaga todos os dados do Jejum.', async () => { const f = await getFasting(); await removeReminder(f.reminder?.ids); wipeFasting(); })} />
        <Line title={tSaude('health_me.copia_relogio')} subtitle={tSaude('health_me.foi_lido_health_connect')} onPress={() => confirm('Apagar a cópia do relógio', 'Apaga a cópia local dos dados lidos do Health Connect.', clearHealthCache)} />
        <Line title={tSaude('health_me.agua')} subtitle={tSaude('health_me.registos_agua_bem_estar')} onPress={() => confirm('Apagar a água', 'Apaga todos os registos de água.', () => write(KEYS.water, {}))} />
        <Line title={tSaude('health_me.sono')} subtitle={tSaude('health_me.noites_registadas_bem_estar')} onPress={() => confirm('Apagar o sono', 'Apaga todas as noites registadas.', () => write(KEYS.sleep, []))} />
        <Line title={tSaude('health_me.diario_humor')} subtitle={tSaude('health_me.entradas_diario_bem_estar')} onPress={() => confirm('Apagar o diário', 'Apaga todas as entradas do diário.', () => write(KEYS.journal, []))} />
        <Line title={tSaude('health_me.peso')} subtitle={tSaude('health_me.registos_peso_treino')} onPress={() => confirm('Apagar o peso', 'Apaga todos os registos de peso.', async () => { const w = await loadTreino(); for (const b of [...w.body]) treino()?.removeBody(b.date); })} />
        <Line last title={tSaude('health_me.uso_telefone_musica')} subtitle={tSaude('health_me.registo_utilizacao_aprendido_pelo')} onPress={() => confirm('Apagar o uso do telefone', 'Apaga o registo de apps abertas, pesquisas e música.', () => clearLearning(true))} />
      </Group>
      {!!done && <T size={14}>{done}</T>}
      <T size={12} muted>{tSaude('health_me.treinos_tarefas_financas_leituras')}</T>
    </Screen>
  );
}

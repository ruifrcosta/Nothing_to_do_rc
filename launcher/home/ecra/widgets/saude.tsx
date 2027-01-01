import React, { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { dayKey, dayScore, fmtDuration, fmtMl, lastNight, mealsOn, moodName, waterOn, weekSeries, workoutMinOn, MOOD_NAMES } from '@nothing/app-saude/hub/logic';
import { snapshot, fmtHours } from '@nothing/app-saude/fasting/logic';
import { useFasting } from '@nothing/app-saude/fasting/store';
import { openAgentPanel } from '../../../agentico/store';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { useTick } from '../base';
import { useHub } from '../dados';
import { Bars, BigNum, Icon, Invite, Label, Pill, Progress, Ring, Tap } from '../primitivos';
import { tLauncher } from '../../../i18n';
import { formatNumber, formatTime } from '@nothing/core/i18n';

/*
 * Widgets da família Saúde: Saúde Hoje, jejum, água, passos e treino, sono, humor da semana e calorias do dia.
 * Lêem o mesmo contexto do Saúde Hoje (um só, partilhado). Mudanças (beber água, registar humor, começar ou
 * terminar o jejum) correm como passos do agente, com Desfazer, nunca directamente.
 */

const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const step = (tool: string, label: string, args: Record<string, unknown> = {}) => { tap('light'); openAgentPanel({ kind: 'passo', tool, args, label }); };
const dayLetter = (day: string) => { const [y, m, d] = day.split('-').map(Number); return WD[new Date(y, m - 1, d).getDay()]; };

const Loading = () => <View style={{ flex: 1 }} />;

const SaudeHoje = memo(function SaudeHoje({ w, h, width, height, theme }: WProps) {
  const hub = useHub();
  const { go } = useNav();
  const score = useMemo(() => (hub ? dayScore(hub.ctx) : null), [hub]);
  if (!hub) return <Loading />;
  if (!hub.ctx.safety.showScore || !score) return <Invite title={tLauncher('w_saude.saude_hoje')} hint={tLauncher('w_saude.resumo_seu_dia_sem')} icon="coracao" compact={w < 2} onPress={() => go('health')} />;
  const s = score.score;
  const d = Math.min(height - (w >= 2 && h >= 2 && w < 4 ? 46 : 20), w >= 4 ? height - 20 : width - 20);
  const ring = (
    <Ring size={d} progress={s === null ? 0 : s / 100} dots={w >= 2 ? 32 : 20} color={s !== null && s >= 70 ? theme.accent : theme.ink} label={s === null ? tLauncher('w_saude.ainda_sem_dados_hoje') : tLauncher('w_saude.saude_hoje_100', { s })}>
      <BigNum value={s === null ? '--' : String(s)} size={d * 0.3} />
      {w >= 2 && <T size={10} muted>{tLauncher('w_saude.100')}</T>}
    </Ring>
  );
  if (w < 4) {
    return (
      <Tap onPress={() => go('health')} label={tLauncher('w_saude.abrir_saude_hoje')} style={{ alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 }}>
        {ring}
        {w >= 2 && h >= 2 && <T size={12} muted numberOfLines={1}>{score.missing.length ? tLauncher('w_saude.falta', { label: score.missing[0].label.toLowerCase() }) : tLauncher('w_saude.dia_completo')}</T>}
      </Tap>
    );
  }
  return (
    <Tap onPress={() => go('health')} label={tLauncher('w_saude.abrir_saude_hoje')} style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 }}>
      {ring}
      <View style={{ flex: 1, gap: 8 }}>
        <Label accent>{tLauncher('w_saude.saude_hoje')}</Label>
        {score.parts.slice(0, h >= 3 ? 6 : 4).map((p) => (
          <View key={p.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={12} numberOfLines={1}>{p.label}</T>
              <T size={11} muted numberOfLines={1}>{p.detail}</T>
            </View>
            <Progress value={p.value} height={3} color={p.value >= 1 ? theme.accent : theme.ink} />
          </View>
        ))}
        {!score.parts.length && <T size={12} muted>{tLauncher('w_saude.registe_agua_sono_ou')}</T>}
      </View>
    </Tap>
  );
});

const Jejum = memo(function Jejum({ w, h, width, height, theme }: WProps) {
  const f = useFasting();
  const now = useTick(60000, !!f.active).getTime();
  const { go } = useNav();
  if (!f.active) {
    return w >= 2
      ? <Invite title={tLauncher('w_saude.sem_jejum_decorrer')} hint={tLauncher('w_saude.toque_comecar_agora_seu')} icon="ampulheta" onPress={() => step('saude.jejum.comecar', tLauncher('w_saude.comecar_jejum'))} />
      : <Invite title={tLauncher('w_saude.jejum')} icon="ampulheta" compact onPress={() => go('fasting')} />;
  }
  const sn = snapshot(f.active, now);
  const d = Math.min(height - 16, w >= 4 ? height - 16 : width - 16);
  const ring = (
    <Ring size={d} progress={sn.fraction} dots={w >= 2 ? 36 : 24} color={theme.accent} live label={tLauncher('w_saude.jejum_ha_cento_meta', { v: fmtHours(sn.elapsedH), Math: Math.round(sn.fraction * 100) })}>
      <BigNum value={String(Math.floor(sn.elapsedH))} unit="h" size={d * 0.28} />
      {w >= 2 && h >= 2 && <T size={10} muted numberOfLines={1}>{sn.reached ? tLauncher('w_saude.meta_cumprida') : `faltam ${fmtHours(sn.remainingH)}`}</T>}
    </Ring>
  );
  if (w < 4) return <Tap onPress={() => go('fasting')} label={tLauncher('w_saude.abrir_jejum')} style={{ alignItems: 'center', justifyContent: 'center' }}>{ring}</Tap>;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 }}>
      <Pressable onPress={() => go('fasting')} accessibilityRole="button" accessibilityLabel={tLauncher('w_saude.abrir_jejum')}>{ring}</Pressable>
      <View style={{ flex: 1, gap: 8 }}>
        <Label accent>{tLauncher('w_saude.fase', { v: sn.stageIndex + 1 })}</Label>
        <T size={16} weight="600" numberOfLines={2}>{sn.stage.title}</T>
        <T size={12} muted numberOfLines={2}>{sn.next && sn.nextAt ? `${sn.next.title} às ${formatTime(new Date(sn.nextAt))}` : sn.stage.short}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
          <Pill label={tLauncher('w_saude.beber_agua')} onPress={() => step('saude.agua.adicionar', tLauncher('w_saude.beber_copo_agua'), { ml: 250 })} />
          {sn.reached && <Pill label={tLauncher('w_saude.terminar')} accent onPress={() => step('saude.jejum.terminar', tLauncher('w_saude.terminar_jejum'))} />}
        </View>
      </View>
    </View>
  );
});

const Agua = memo(function Agua({ w, h, width, height, theme }: WProps) {
  const hub = useHub();
  const { go } = useNav();
  if (!hub) return <Loading />;
  const today = dayKey(hub.ctx.now);
  const ml = waterOn(hub.ctx, today);
  const goal = hub.ctx.water.goal || 2000;
  const cups = Math.max(4, Math.min(12, Math.round(goal / 250)));
  const full = Math.min(cups, Math.floor(ml / 250));
  const add = () => step('saude.agua.adicionar', tLauncher('w_saude.beber_copo_agua'), { ml: 250 });
  if (w < 2) {
    const d = Math.min(width, height) - 16;
    return (
      <Tap onPress={add} label={tLauncher('w_saude.agua_toque_juntar_copo', { v: fmtMl(ml), v2: fmtMl(goal) })} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Ring size={d} progress={ml / goal} dots={cups * 2} color={theme.accent}><Icon name="gota" size={d * 0.3} /></Ring>
      </Tap>
    );
  }
  const size = Math.max(16, Math.min(28, (width - 32) / cups - 6));
  return (
    <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <Pressable onPress={() => go('wellbeing', 'agua')} accessibilityRole="button" accessibilityLabel={tLauncher('w_saude.abrir_agua')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Label accent>{tLauncher('w_saude.agua')}</Label>
        <T size={12} muted>{`${fmtMl(ml)} de ${fmtMl(goal)}`}</T>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: h >= 2 ? 'flex-start' : 'space-between' }}>
        {Array.from({ length: cups }).map((_, i) => (
          <Pressable key={i} onPress={i === full ? add : undefined} disabled={i !== full} accessibilityRole="button" accessibilityLabel={i < full ? tLauncher('w_saude.copo_bebido', { v: i + 1 }) : i === full ? tLauncher('w_saude.juntar_copo_250_ml') : tLauncher('w_saude.copo', { v: i + 1 })}
            hitSlop={4} style={{ width: size, height: size * 1.25, borderRadius: size * 0.22, borderBottomLeftRadius: size * 0.4, borderBottomRightRadius: size * 0.4, borderWidth: 1.2, borderColor: i <= full ? theme.accent : theme.line, backgroundColor: i < full ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {i === full && <Icon name="mais" size={size * 0.5} color={theme.accent} />}
          </Pressable>
        ))}
      </View>
    </View>
  );
});

const PassosTreino = memo(function PassosTreino({ w, h, width, height, theme }: WProps) {
  const hub = useHub();
  const { go } = useNav();
  if (!hub) return <Loading />;
  const steps = hub.ctx.steps.today;
  const goal = hub.ctx.steps.goal || 8000;
  const mins = workoutMinOn(hub.ctx, dayKey(hub.ctx.now));
  if (steps === null && !mins) return <Invite title={tLauncher('w_saude.passos_treino')} hint={tLauncher('w_saude.autorize_actividade_fisica_contar')} icon="passos" compact={w < 2 || h < 2} onPress={() => go('wellbeing', 'passos')} />;
  const d = Math.min(height - 16, width / (w >= 4 ? 4 : 2));
  return (
    <Tap onPress={() => go('workout')} label={tLauncher('w_saude.passos_minutos_treino_hoje', { v: steps ?? 0, mins })} style={{ flexDirection: h >= 2 && w < 4 ? 'column' : 'row', alignItems: 'center', padding: 12, gap: 12 }}>
      <Ring size={d} progress={(steps ?? 0) / goal} dots={28} color={theme.accent}><Icon name="passos" size={d * 0.34} /></Ring>
      <View style={{ flex: 1, gap: 2, alignItems: h >= 2 && w < 4 ? 'center' : 'flex-start' }}>
        <BigNum value={steps === null ? '--' : formatNumber(steps)} size={Math.min(28, height * 0.32)} />
        <T size={12} muted numberOfLines={1}>{tLauncher('w_saude.passos_meta', { goal: formatNumber(goal) })}</T>
        <T size={12} numberOfLines={1}>{mins ? tLauncher('w_saude.min_treino', { mins }) : tLauncher('w_saude.sem_treino_hoje')}</T>
      </View>
    </Tap>
  );
});

const Sono = memo(function Sono({ w, h, height }: WProps) {
  const hub = useHub();
  const { go } = useNav();
  const week = useMemo(() => (hub ? weekSeries(hub.ctx) : []), [hub]);
  if (!hub) return <Loading />;
  const last = lastNight(hub.ctx);
  if (!last) return <Invite title={tLauncher('w_saude.sono')} hint={tLauncher('w_saude.registe_noite_ver_semana')} icon="lua" compact={w < 2} onPress={() => go('wellbeing', 'sono')} />;
  return (
    <Tap onPress={() => go('wellbeing', 'sono')} label={tLauncher('w_saude.dormiu', { v: fmtDuration(last.min) })} style={{ padding: 16, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="lua" size={16} /><Label>{tLauncher('w_saude.ultima_noite')}</Label></View>
      <BigNum value={fmtDuration(last.min).replace(' min', 'm').replace(' h', 'h')} size={Math.min(30, height * (h >= 2 ? 0.2 : 0.32))} />
      {h >= 2 && w >= 2 && <Bars values={week.map((x) => x.sleepH)} height={height * 0.25} mark={week.length - 1} max={Math.max(9, hub.ctx.sleep.goal / 60)} labels={week.map((x) => dayLetter(x.day))} />}
    </Tap>
  );
});

const HumorSemana = memo(function HumorSemana({ w, h, theme }: WProps) {
  const hub = useHub();
  const { go } = useNav();
  const week = useMemo(() => (hub ? weekSeries(hub.ctx) : []), [hub]);
  if (!hub) return <Loading />;
  const today = week[week.length - 1]?.mood ?? null;
  return (
    <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <Pressable onPress={() => go('wellbeing', 'diario')} accessibilityRole="button" accessibilityLabel={tLauncher('w_saude.abrir_diario')} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label accent>{tLauncher('w_saude.humor')}</Label>
        <T size={12} muted>{today ? moodName(today) : tLauncher('w_saude.hoje_sem_registo')}</T>
      </Pressable>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        {week.map((d, i) => {
          const m = d.mood;
          const s = 8 + (m ?? 0) * 3;
          return (
            <View key={d.day} style={{ alignItems: 'center', gap: 4 }}>
              <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: m === null ? 'transparent' : i === week.length - 1 ? theme.accent : theme.ink, borderWidth: m === null ? 1 : 0, borderColor: theme.line }} />
              <T size={9} muted>{dayLetter(d.day)}</T>
            </View>
          );
        })}
      </View>
      {(h >= 2 || w >= 4) && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 4 }}>
          {MOOD_NAMES.map((name, i) => (
            <Pressable key={name} onPress={() => step('saude.humor.registar', tLauncher('w_saude.registar', { name: name.toLowerCase() }), { humor: i + 1 })} accessibilityRole="button" accessibilityLabel={tLauncher('w_saude.sinto_me', { name: name.toLowerCase() })} hitSlop={4}
              style={({ pressed }) => ({ flex: 1, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: today === i + 1 ? theme.invert : 'transparent', opacity: pressed ? 0.6 : 1 })}>
              <Dot size={12} color={today === i + 1 ? theme.onInvert : theme.ink}>{String(i + 1)}</Dot>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
});

const CaloriasDia = memo(function CaloriasDia({ w, h, height, theme }: WProps) {
  const hub = useHub();
  const { go } = useNav();
  if (!hub) return <Loading />;
  const meals = mealsOn(hub.ctx, dayKey(hub.ctx.now));
  if (!hub.ctx.meals) return <Invite title={tLauncher('w_saude.calorias')} hint={tLauncher('w_saude.abra_calorias_registar_refeicoes')} icon="chama" compact={w < 2} onPress={() => go('calories')} />;
  if (!hub.ctx.safety.showKcal) {
    return (
      <Tap onPress={() => go('calories')} label={tLauncher('w_saude.refeicoes_registadas_hoje', { mealsLength: meals.length })} style={{ padding: 16, justifyContent: 'space-between' }}>
        <Label accent>{tLauncher('w_saude.refeicoes')}</Label>
        <BigNum value={String(meals.length)} size={Math.min(34, height * 0.35)} />
        <T size={12} muted>{tLauncher('w_saude.registadas_hoje')}</T>
      </Tap>
    );
  }
  const total = meals.reduce((a, m) => a + m.kcal, 0);
  const ref = hub.ctx.safety.kcalTarget ? hub.ctx.kcalReference : null;
  return (
    <Tap onPress={() => go('calories')} label={tLauncher('w_saude.quilocalorias_hoje', { total })} style={{ padding: 16, justifyContent: 'space-between', gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Label accent>{tLauncher('w_saude.calorias')}</Label><T size={12} muted>{tLauncher('w_saude.refeicoes_2', { mealsLength: meals.length })}</T></View>
      <BigNum value={formatNumber(total)} unit="kcal" size={Math.min(32, height * (h >= 2 ? 0.22 : 0.34))} />
      {ref ? <Progress value={total / ref} color={theme.ink} /> : null}
      {h >= 2 && w >= 2 && meals.slice(-3).map((m, i) => <T key={i} size={12} muted numberOfLines={1}>{`${formatTime(new Date(m.at))}  ${m.kcal} kcal`}</T>)}
    </Tap>
  );
});

export function registerSaude() {
  registerWidget({ type: 'saude-hoje', get label() { return tLauncher('w_saude.saude_hoje'); }, family: 'saude', sizes: ['1x1', '2x2', '4x2'], defaultSize: '2x2', render: SaudeHoje, get description() { return tLauncher('w_saude.pontuacao_dia_anel_partes'); }, keywords: [tLauncher('w_saude.pontuacao'), 'bem-estar'], apps: ['health', 'wellbeing'] });
  registerWidget({ type: 'jejum', get label() { return tLauncher('w_saude.jejum'); }, family: 'saude', sizes: ['1x1', '2x2', '4x2'], defaultSize: '2x2', render: Jejum, get description() { return tLauncher('w_saude.anel_jejum_curso_fase'); }, keywords: ['fasting', 'fase'], apps: ['fasting'] });
  registerWidget({ type: 'agua', get label() { return tLauncher('w_saude.agua'); }, family: 'saude', sizes: ['1x1', '2x1', '4x1', '2x2'], defaultSize: '4x1', render: Agua, get description() { return tLauncher('w_saude.copos_dia_toque_copo'); }, keywords: [tLauncher('w_saude.hidratacao'), 'copos'], apps: ['wellbeing'] });
  registerWidget({ type: 'passos-treino', get label() { return tLauncher('w_saude.passos_treino'); }, family: 'saude', sizes: ['2x1', '4x1', '2x2'], defaultSize: '4x1', render: PassosTreino, get description() { return tLauncher('w_saude.passos_hoje_anel_minutos'); }, keywords: ['actividade', tLauncher('w_saude.exercicio')], apps: ['workout', 'wellbeing'] });
  registerWidget({ type: 'sono', get label() { return tLauncher('w_saude.sono'); }, family: 'saude', sizes: ['2x1', '2x2', '4x2'], defaultSize: '2x2', render: Sono, get description() { return tLauncher('w_saude.ultima_noite_semana_barras'); }, keywords: ['dormir', 'noite'], apps: ['wellbeing'] });
  registerWidget({ type: 'humor-semana', get label() { return tLauncher('w_saude.humor_semana'); }, family: 'saude', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '4x1', render: HumorSemana, get description() { return tLauncher('w_saude.sete_dias_humor_registo'); }, keywords: [tLauncher('w_saude.diario'), 'sentir'], apps: ['wellbeing'] });
  registerWidget({ type: 'calorias-dia', get label() { return tLauncher('w_saude.calorias_dia'); }, family: 'saude', sizes: ['2x1', '2x2', '4x2'], defaultSize: '2x2', render: CaloriasDia, get description() { return tLauncher('w_saude.total_dia_ultimas_refeicoes'); }, keywords: [tLauncher('w_saude.refeicoes_3'), 'comida'], apps: ['calories'] });
}

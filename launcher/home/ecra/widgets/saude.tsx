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
  if (!hub.ctx.safety.showScore || !score) return <Invite title="Saúde Hoje" hint="O resumo do seu dia, sem pontuação." icon="coracao" compact={w < 2} onPress={() => go('health')} />;
  const s = score.score;
  const d = Math.min(height - (w >= 2 && h >= 2 && w < 4 ? 46 : 20), w >= 4 ? height - 20 : width - 20);
  const ring = (
    <Ring size={d} progress={s === null ? 0 : s / 100} dots={w >= 2 ? 32 : 20} color={s !== null && s >= 70 ? theme.accent : theme.ink} label={s === null ? 'Ainda sem dados de hoje' : `Saúde Hoje, ${s} em 100`}>
      <BigNum value={s === null ? '--' : String(s)} size={d * 0.3} />
      {w >= 2 && <T size={10} muted>de 100</T>}
    </Ring>
  );
  if (w < 4) {
    return (
      <Tap onPress={() => go('health')} label="Abrir o Saúde Hoje" style={{ alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 }}>
        {ring}
        {w >= 2 && h >= 2 && <T size={12} muted numberOfLines={1}>{score.missing.length ? `Falta ${score.missing[0].label.toLowerCase()}` : 'Dia completo'}</T>}
      </Tap>
    );
  }
  return (
    <Tap onPress={() => go('health')} label="Abrir o Saúde Hoje" style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 }}>
      {ring}
      <View style={{ flex: 1, gap: 8 }}>
        <Label accent>Saúde Hoje</Label>
        {score.parts.slice(0, h >= 3 ? 6 : 4).map((p) => (
          <View key={p.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={12} numberOfLines={1}>{p.label}</T>
              <T size={11} muted numberOfLines={1}>{p.detail}</T>
            </View>
            <Progress value={p.value} height={3} color={p.value >= 1 ? theme.accent : theme.ink} />
          </View>
        ))}
        {!score.parts.length && <T size={12} muted>Registe água, sono ou um treino para ver o dia.</T>}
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
      ? <Invite title="Sem jejum a decorrer" hint="Toque para começar agora, com o seu plano." icon="ampulheta" onPress={() => step('saude.jejum.comecar', 'Começar o jejum')} />
      : <Invite title="Jejum" icon="ampulheta" compact onPress={() => go('fasting')} />;
  }
  const sn = snapshot(f.active, now);
  const d = Math.min(height - 16, w >= 4 ? height - 16 : width - 16);
  const ring = (
    <Ring size={d} progress={sn.fraction} dots={w >= 2 ? 36 : 24} color={theme.accent} live label={`Jejum há ${fmtHours(sn.elapsedH)}, ${Math.round(sn.fraction * 100)} por cento da meta`}>
      <BigNum value={String(Math.floor(sn.elapsedH))} unit="h" size={d * 0.28} />
      {w >= 2 && h >= 2 && <T size={10} muted numberOfLines={1}>{sn.reached ? 'meta cumprida' : `faltam ${fmtHours(sn.remainingH)}`}</T>}
    </Ring>
  );
  if (w < 4) return <Tap onPress={() => go('fasting')} label="Abrir o Jejum" style={{ alignItems: 'center', justifyContent: 'center' }}>{ring}</Tap>;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 }}>
      <Pressable onPress={() => go('fasting')} accessibilityRole="button" accessibilityLabel="Abrir o Jejum">{ring}</Pressable>
      <View style={{ flex: 1, gap: 8 }}>
        <Label accent>{`Fase ${sn.stageIndex + 1}`}</Label>
        <T size={16} weight="600" numberOfLines={2}>{sn.stage.title}</T>
        <T size={12} muted numberOfLines={2}>{sn.next && sn.nextAt ? `${sn.next.title} às ${new Date(sn.nextAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` : sn.stage.short}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
          <Pill label="Beber água" onPress={() => step('saude.agua.adicionar', 'Beber um copo de água', { ml: 250 })} />
          {sn.reached && <Pill label="Terminar" accent onPress={() => step('saude.jejum.terminar', 'Terminar o jejum')} />}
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
  const add = () => step('saude.agua.adicionar', 'Beber um copo de água', { ml: 250 });
  if (w < 2) {
    const d = Math.min(width, height) - 16;
    return (
      <Tap onPress={add} label={`Água, ${fmtMl(ml)} de ${fmtMl(goal)}. Toque para juntar um copo`} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Ring size={d} progress={ml / goal} dots={cups * 2} color={theme.accent}><Icon name="gota" size={d * 0.3} /></Ring>
      </Tap>
    );
  }
  const size = Math.max(16, Math.min(28, (width - 32) / cups - 6));
  return (
    <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <Pressable onPress={() => go('wellbeing', 'agua')} accessibilityRole="button" accessibilityLabel="Abrir a água" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Label accent>Água</Label>
        <T size={12} muted>{`${fmtMl(ml)} de ${fmtMl(goal)}`}</T>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: h >= 2 ? 'flex-start' : 'space-between' }}>
        {Array.from({ length: cups }).map((_, i) => (
          <Pressable key={i} onPress={i === full ? add : undefined} disabled={i !== full} accessibilityRole="button" accessibilityLabel={i < full ? `Copo ${i + 1}, bebido` : i === full ? 'Juntar um copo de 250 ml' : `Copo ${i + 1}`}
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
  if (steps === null && !mins) return <Invite title="Passos e treino" hint="Autorize a actividade física para contar os passos." icon="passos" compact={w < 2 || h < 2} onPress={() => go('wellbeing', 'passos')} />;
  const d = Math.min(height - 16, width / (w >= 4 ? 4 : 2));
  return (
    <Tap onPress={() => go('workout')} label={`${steps ?? 0} passos e ${mins} minutos de treino hoje`} style={{ flexDirection: h >= 2 && w < 4 ? 'column' : 'row', alignItems: 'center', padding: 12, gap: 12 }}>
      <Ring size={d} progress={(steps ?? 0) / goal} dots={28} color={theme.accent}><Icon name="passos" size={d * 0.34} /></Ring>
      <View style={{ flex: 1, gap: 2, alignItems: h >= 2 && w < 4 ? 'center' : 'flex-start' }}>
        <BigNum value={steps === null ? '--' : steps.toLocaleString('pt-PT')} size={Math.min(28, height * 0.32)} />
        <T size={12} muted numberOfLines={1}>{`passos, meta ${goal.toLocaleString('pt-PT')}`}</T>
        <T size={12} numberOfLines={1}>{mins ? `${mins} min de treino` : 'Sem treino hoje'}</T>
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
  if (!last) return <Invite title="Sono" hint="Registe a noite para ver a semana." icon="lua" compact={w < 2} onPress={() => go('wellbeing', 'sono')} />;
  return (
    <Tap onPress={() => go('wellbeing', 'sono')} label={`Dormiu ${fmtDuration(last.min)}`} style={{ padding: 16, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="lua" size={16} /><Label>Última noite</Label></View>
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
      <Pressable onPress={() => go('wellbeing', 'diario')} accessibilityRole="button" accessibilityLabel="Abrir o diário" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label accent>Humor</Label>
        <T size={12} muted>{today ? moodName(today) : 'Hoje sem registo'}</T>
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
            <Pressable key={name} onPress={() => step('saude.humor.registar', `Registar: ${name.toLowerCase()}`, { humor: i + 1 })} accessibilityRole="button" accessibilityLabel={`Sinto-me ${name.toLowerCase()}`} hitSlop={4}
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
  if (!hub.ctx.meals) return <Invite title="Calorias" hint="Abra as Calorias para registar refeições." icon="chama" compact={w < 2} onPress={() => go('calories')} />;
  if (!hub.ctx.safety.showKcal) {
    return (
      <Tap onPress={() => go('calories')} label={`${meals.length} refeições registadas hoje`} style={{ padding: 16, justifyContent: 'space-between' }}>
        <Label accent>Refeições</Label>
        <BigNum value={String(meals.length)} size={Math.min(34, height * 0.35)} />
        <T size={12} muted>registadas hoje</T>
      </Tap>
    );
  }
  const total = meals.reduce((a, m) => a + m.kcal, 0);
  const ref = hub.ctx.safety.kcalTarget ? hub.ctx.kcalReference : null;
  return (
    <Tap onPress={() => go('calories')} label={`${total} quilocalorias hoje`} style={{ padding: 16, justifyContent: 'space-between', gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Label accent>Calorias</Label><T size={12} muted>{`${meals.length} refeições`}</T></View>
      <BigNum value={total.toLocaleString('pt-PT')} unit="kcal" size={Math.min(32, height * (h >= 2 ? 0.22 : 0.34))} />
      {ref ? <Progress value={total / ref} color={theme.ink} /> : null}
      {h >= 2 && w >= 2 && meals.slice(-3).map((m, i) => <T key={i} size={12} muted numberOfLines={1}>{`${new Date(m.at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}  ${m.kcal} kcal`}</T>)}
    </Tap>
  );
});

export function registerSaude() {
  registerWidget({ type: 'saude-hoje', label: 'Saúde Hoje', family: 'saude', sizes: ['1x1', '2x2', '4x2'], defaultSize: '2x2', render: SaudeHoje, description: 'Pontuação do dia em anel, com as partes que faltam.', keywords: ['pontuação', 'bem-estar'], apps: ['health', 'wellbeing'] });
  registerWidget({ type: 'jejum', label: 'Jejum', family: 'saude', sizes: ['1x1', '2x2', '4x2'], defaultSize: '2x2', render: Jejum, description: 'Anel do jejum em curso, fase actual e a seguinte.', keywords: ['fasting', 'fase'], apps: ['fasting'] });
  registerWidget({ type: 'agua', label: 'Água', family: 'saude', sizes: ['1x1', '2x1', '4x1', '2x2'], defaultSize: '4x1', render: Agua, description: 'Copos do dia: toque no copo seguinte para o juntar.', keywords: ['hidratação', 'copos'], apps: ['wellbeing'] });
  registerWidget({ type: 'passos-treino', label: 'Passos e treino', family: 'saude', sizes: ['2x1', '4x1', '2x2'], defaultSize: '4x1', render: PassosTreino, description: 'Passos de hoje em anel e minutos de treino.', keywords: ['actividade', 'exercício'], apps: ['workout', 'wellbeing'] });
  registerWidget({ type: 'sono', label: 'Sono', family: 'saude', sizes: ['2x1', '2x2', '4x2'], defaultSize: '2x2', render: Sono, description: 'Última noite e a semana em barras.', keywords: ['dormir', 'noite'], apps: ['wellbeing'] });
  registerWidget({ type: 'humor-semana', label: 'Humor da semana', family: 'saude', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '4x1', render: HumorSemana, description: 'Sete dias de humor e registo num toque.', keywords: ['diário', 'sentir'], apps: ['wellbeing'] });
  registerWidget({ type: 'calorias-dia', label: 'Calorias do dia', family: 'saude', sizes: ['2x1', '2x2', '4x2'], defaultSize: '2x2', render: CaloriasDia, description: 'Total do dia e últimas refeições, respeitando as suas preferências.', keywords: ['refeições', 'comida'], apps: ['calories'] });
}

// Três perguntas iniciais: objectivo, onde treina e como é a semana. No fim, o plano e o primeiro treino a um toque.
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@nothing/core/theme';
import { Dot, SoloSettingsButton, T, tap, useSoloHome, IconButton, BackGlyph } from '@nothing/ui/componentes';
import { useNav } from '@nothing/core/nav';
import { uid } from '@nothing/services/productivity/shared';
import { adoptProgram, setPerfil, useWorkout } from '../store';
import { gerarPrograma, OBJECTIVOS } from '../logica/planos';
import { LOCAL_LABEL, NIVEL_LABEL, OBJECTIVO_LABEL, type Local, type Nivel, type Objectivo, type Perfil } from '../logica/tipos';
import { displayName } from '../store';
import { BigButton, Choice, DotRow, Label, Seg } from './estilo';
import { HealthNote, useStart } from './comum';
import { tTreino } from '../i18n';

const SUB: Record<Objectivo, string> = {
  hipertrofia: 'Ganhar músculo e forma', forca: 'Levantar mais, com técnica', perda: 'Gastar energia e manter o músculo', resistencia: 'Aguentar mais tempo',
  artes: 'Força e condição para o tatami', corrida: 'Correr mais e sem lesões', mobilidade: 'Mexer-se melhor, sem dores de postura',
};
const LOCAL_SUB: Record<Local, string> = { ginasio: 'Barras, máquinas e cabos', casa: 'Só o corpo e uma cadeira', halteres: 'Um par de halteres em casa', elasticos: 'Elásticos de resistência' };

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const w = useWorkout();
  const start = useStart();
  const [step, setStep] = useState(0);
  const nav = useNav();
  const soloHome = useSoloHome();
  const [p, setP] = useState<Perfil>({ ...w.perfil });
  const preview = useMemo(() => (step === 3 ? gerarPrograma(p, (() => { let i = 0; return () => `pre${i++}`; })()) : null), [step, p]);
  const set = (x: Partial<Perfil>) => setP((cur) => ({ ...cur, ...x }));
  const next = () => { tap('select'); setStep((s) => s + 1); };
  const skip = () => { setPerfil({ ...p, feito: true }); onDone(); };

  const finish = (startNow: boolean) => {
    const { today, routines } = adoptProgram({ ...p, feito: true });
    onDone();
    if (startNow) start(today ?? routines[0] ?? null);
  };

  const titles = ['Qual é o objectivo?', 'Onde vai treinar?', 'Como é a sua semana?', 'O seu plano'];
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 60, gap: 12 }}>
        {step > 0 || !soloHome ? (
          <IconButton label={step > 0 ? tTreino('ui_onboarding.pergunta_anterior') : tTreino('ui_onboarding.voltar')} haptic="select" onPress={() => { if (step > 0) setStep(step - 1); else nav.back(); }}>
            <BackGlyph color={theme.ink} />
          </IconButton>
        ) : <SoloSettingsButton />}
        <View style={{ flex: 1, alignItems: 'center' }}><DotRow total={4} done={step + 1} size={8} label={tTreino('ui_onboarding.passo_4', { v: step + 1 })} /></View>
        <Pressable onPress={skip} accessibilityRole="button" accessibilityLabel={tTreino('ui_onboarding.saltar_perguntas')} hitSlop={12} style={{ minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}><T size={14} muted>{tTreino('ui_onboarding.saltar')}</T></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 + insets.bottom, gap: 12 }}>
        <Label style={{ marginTop: 8 }}>{step < 3 ? tTreino('ui_onboarding.pergunta_3', { v: step + 1 }) : tTreino('ui_onboarding.proposta')}</Label>
        <Dot size={32} accessibilityRole="header">{titles[step]}</Dot>
        {step === 0 && OBJECTIVOS.map((o) => <Choice key={o} title={OBJECTIVO_LABEL[o]} sub={SUB[o]} on={p.objectivo === o} onPress={() => set({ objectivo: o })} />)}
        {step === 1 && (Object.keys(LOCAL_LABEL) as Local[]).map((l) => <Choice key={l} title={LOCAL_LABEL[l]} sub={LOCAL_SUB[l]} on={p.local === l} onPress={() => set({ local: l })} />)}
        {step === 2 && (
          <View style={{ gap: 24, marginTop: 8 }}>
            <View style={{ gap: 12 }}>
              <Label>{tTreino('ui_onboarding.dias_semana')}</Label>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[1, 2, 3, 4, 5, 6].map((d) => (
                  <Pressable key={d} onPress={() => { tap('select'); set({ dias: d }); }} accessibilityRole="radio" accessibilityState={{ checked: p.dias === d }} accessibilityLabel={`${d} dias`}
                    style={{ flex: 1, height: 56, borderRadius: theme.r.m, borderWidth: p.dias === d ? 2 : 1, borderColor: p.dias === d ? theme.ink : theme.line, alignItems: 'center', justifyContent: 'center', backgroundColor: p.dias === d ? theme.card : 'transparent' }}>
                    <Dot size={24} color={p.dias === d ? theme.accent : theme.ink}>{String(d)}</Dot>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={{ gap: 12 }}>
              <Label>{tTreino('ui_onboarding.tempo_treino')}</Label>
              <Seg value={String(p.minutos) as '30' | '45' | '60' | '75'} options={[{ key: '30', get label() { return tTreino('ui_onboarding.30_min'); } }, { key: '45', get label() { return tTreino('ui_onboarding.45_min'); } }, { key: '60', get label() { return tTreino('ui_onboarding.60_min'); } }, { key: '75', get label() { return tTreino('ui_onboarding.75_min'); } }]} onChange={(k) => set({ minutos: parseInt(k, 10) })} />
            </View>
            <View style={{ gap: 12 }}>
              <Label>{tTreino('ui_onboarding.experiencia')}</Label>
              <Seg value={p.nivel} options={(Object.keys(NIVEL_LABEL) as Nivel[]).map((k) => ({ key: k, label: NIVEL_LABEL[k] }))} onChange={(k) => set({ nivel: k })} />
            </View>
          </View>
        )}
        {step === 3 && preview && (
          <View style={{ gap: 16 }}>
            <T size={15} muted>{preview.descricao}</T>
            {preview.routines.map((r) => (
              <View key={r.id + r.name} style={{ gap: 4, paddingVertical: 12, borderTopWidth: 1, borderColor: theme.line }}>
                <T size={17} weight="700">{r.name}</T>
                <T size={13} muted numberOfLines={2}>{r.items.map((i) => displayName(i.ex)).join(', ')}</T>
              </View>
            ))}
            <HealthNote />
          </View>
        )}
      </ScrollView>
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: 16 + insets.bottom, gap: 12 }}>
        {step < 3 ? <BigButton label={tTreino('ui_onboarding.continuar')} onPress={next} />
          : (
            <>
              <BigButton label={tTreino('ui_onboarding.comecar_primeiro_treino')} onPress={() => finish(true)} />
              <BigButton kind="ghost" label={tTreino('ui_onboarding.guardar_plano_ver_depois')} onPress={() => finish(false)} />
            </>
          )}
      </View>
    </View>
  );
}

/** Rotina rápida para quem salta as perguntas: corpo inteiro com o perfil actual, para começar a um toque. */
export function quickRoutine(p: Perfil) {
  const prog = gerarPrograma({ ...p, dias: 1, minutos: Math.min(p.minutos, 30) }, uid);
  return prog.routines[0] ? { ...prog.routines[0], name: 'Treino rápido' } : null;
}

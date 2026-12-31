import React from 'react';
import { Alert, Platform, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { PHOTO_ERROR, takePhoto } from '@nothing/services/camara';
import { hasModule, registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { formatBytes } from '@nothing/core/device';
import { useVisionManager, visionBytes, visionOf } from '@nothing/core/vision';
import { Button, Card, Chip, Chips, Dot, Loading, Screen, SectionTitle, T, tap } from '@nothing/ui/kit';
import { Group, Line, Stat } from '@nothing/services/productivity/shared';
import { Bars, DotRing } from '../wellbeing/charts';
import { WEEKDAY_ABBR, parseDay } from '../wellbeing/store';
import { useFasting } from '../fasting/store';
import { fmtHours, hoursBetween } from '../fasting/logic';
import { FOOD_SOURCES } from './foods';
import { NEUTRAL_NOTE, dayKeyOf, dayTotals, fmtG, fmtKcal, frequentFoods, itemFromFrequent, kindLabel, lastDays, mealTotals, referenceFraction, roundNutrients } from './logic';
import { AddFoodScreen, CalSettingsScreen, DiaryScreen, MealEditor, ModelsScreen, NoModelCard, clock } from './screens';
import { editMealDraft, startDraft, useCalSettings, useMeals } from './store';
import { AccaoTopo } from '@nothing/services/ui-apps/topo';

/*
 * Calorias: fotografa-se a refeição, o modelo de visão do telefone propõe os alimentos e as porções,
 * a pessoa confirma ou corrige, e as contas saem da tabela de alimentos. Nada sai do telefone,
 * excepto as pesquisas de produtos no Open Food Facts, quando a pessoa as faz.
 */

/**
 * Fotografa com a câmara do NOTHING (ou escolhe da galeria do telefone) e segue para o editor com a fotografia.
 * A fotografia fica com 1600 píxeis no lado maior: o modelo de visão reduz ainda a imagem antes de a analisar.
 */
async function pickPhoto(source: 'camera' | 'galeria', go: (m: string, s?: string, p?: Record<string, unknown>) => void) {
  try {
    if (source === 'camera') {
      const r = await takePhoto({ maxSide: 1600, quality: 70 });
      if (!r.ok) {
        if (r.reason === 'cancelada') return;
        Alert.alert('Sem câmara', `${PHOTO_ERROR[r.reason]} Também pode escolher uma fotografia da galeria.`, [
          { text: 'Fechar', style: 'cancel' },
          { text: 'Abrir a galeria', onPress: () => pickPhoto('galeria', go) },
        ]);
        return;
      }
      startDraft(r.photo.uri);
      go('calories', 'refeicao', { analyse: true });
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, exif: false };
    const r = await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled || !r.assets?.[0]?.uri) return;
    startDraft(r.assets[0].uri);
    go('calories', 'refeicao', { analyse: true });
  } catch {
    Alert.alert('Não consegui abrir a câmara', 'Tente de novo ou escolha uma fotografia da galeria.');
  }
}

function CaloriesHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const s = useMeals();
  const [settings, update, ready] = useCalSettings();
  const mgr = useVisionManager();
  const fasting = useFasting();
  const now = Date.now();
  const show = !settings.hideNumbers;

  if (!s.ready || !ready) return <Screen title="Calorias"><Loading /></Screen>;

  const today = dayKeyOf(now);
  const t = roundNutrients(dayTotals(s.meals, today));
  const todays = s.meals.filter((m) => m.day === today).sort((a, b) => a.at - b.at);
  const week = lastDays(s.meals, now, 7);
  const frequent = frequentFoods(s.meals, now, 6);
  const frac = referenceFraction(t.kcal, settings.reference);
  const fastingEd = fasting.ready && fasting.checked && fasting.flags.eatingDisorder;

  return (
    <Screen title="Calorias" right={<AccaoTopo icon="ajustes" label="Ajustes das calorias" onPress={() => go('calories', 'definicoes')} />}>
      {!settings.introSeen && (
        <Card>
          <T size={15} weight="600">Como funciona</T>
          <T size={14} style={{ marginTop: 6, lineHeight: 21 }}>Fotografe a refeição. O modelo de visão, no próprio telefone, propõe os alimentos e as porções; confirme ou corrija antes de guardar. A fotografia não sai do telefone.</T>
          <T size={13} muted style={{ marginTop: 6, lineHeight: 20 }}>Os valores são estimativas a partir de uma fotografia e de uma tabela de alimentos. Não são aconselhamento médico. Se tem ou já teve uma perturbação alimentar, contar calorias pode não ajudar: um profissional de saúde pode orientar. Nas definições pode esconder os números.</T>
          <View style={{ flexDirection: 'row', marginTop: 12 }}><Button label="Percebi" onPress={() => update({ introSeen: true })} /></View>
        </Card>
      )}

      {s.error ? (
        <Card><T size={15} weight="600">Diário indisponível</T><T size={14} muted style={{ marginTop: 4 }}>{s.error}</T></Card>
      ) : (
        <Card style={{ alignItems: frac != null && show ? 'center' : 'stretch' }}>
          {show ? (
            frac != null ? (
              <DotRing value={frac} size={220} dots={48} label={`Hoje: ${fmtKcal(t.kcal)}, valor de referência ${fmtKcal(settings.reference ?? 0)}`}>
                <T size={13} muted>Hoje</T>
                <Dot size={34}>{String(t.kcal)}</Dot>
                <T size={13} muted>{`kcal, referência ${settings.reference}`}</T>
              </DotRing>
            ) : (
              <>
                <T size={12} muted weight="600">Hoje</T>
                <Dot size={40} style={{ marginTop: 4 }}>{fmtKcal(t.kcal)}</Dot>
              </>
            )
          ) : (
            <>
              <T size={12} muted weight="600">Hoje</T>
              <Dot size={34} style={{ marginTop: 4 }}>{todays.length === 1 ? '1 refeição' : `${todays.length} refeições`}</Dot>
            </>
          )}
          {show && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: 14 }}>
              <Stat value={fmtG(t.protein)} label="proteína" />
              <Stat value={fmtG(t.carbs)} label="hidratos" />
              <Stat value={fmtG(t.fat)} label="gordura" />
              <Stat value={fmtG(t.fibre)} label="fibra" />
            </View>
          )}
        </Card>
      )}

      <Button kind="accent" label="Fotografar refeição" onPress={() => { tap('select'); pickPhoto('camera', go); }} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label="Da galeria" onPress={() => pickPhoto('galeria', go)} style={{ flex: 1 }} />
        <Button kind="ghost" label="À mão" onPress={() => { startDraft(null); go('calories', 'refeicao'); }} style={{ flex: 1 }} />
      </View>

      {Platform.OS === 'android' && mgr.checked && !mgr.active && <NoModelCard compact hideIfNone />}

      {fasting.ready && fasting.active && (
        <Card onPress={() => go('fasting')} accessibilityLabel="Abrir o Jejum">
          <T size={12} muted weight="600">Jejum em curso</T>
          <T size={15} style={{ marginTop: 4 }}>{`Há ${fmtHours(hoursBetween(fasting.active.start, now))}. Ao guardar uma refeição, escolhe se termina o jejum.`}</T>
        </Card>
      )}

      {fastingEd && (
        <T size={13} muted>No Jejum indicou que tem ou teve uma perturbação alimentar. Se contar calorias não lhe fizer bem, pode esconder os números nos ajustes ou falar com um profissional de saúde.</T>
      )}

      {frequent.length > 0 && (
        <>
          <SectionTitle>Voltar a juntar</SectionTitle>
          <Chips>
            {frequent.map((f) => <Chip key={f.key} label={`${f.name}, ${fmtG(f.grams)}`} onPress={() => { startDraft(null, [itemFromFrequent(f)]); go('calories', 'refeicao'); }} />)}
          </Chips>
        </>
      )}

      <SectionTitle>Refeições de hoje</SectionTitle>
      {todays.length ? (
        <Group>
          {todays.map((m, i) => {
            const mt = roundNutrients(mealTotals(m.items));
            return (
              <Line key={m.id} last={i === todays.length - 1} title={`${kindLabel(m.kind)}, ${clock(m.at)}`}
                subtitle={`${show ? `${fmtKcal(mt.kcal)}. ` : ''}${m.items.map((x) => x.name).join(', ')}`}
                onPress={() => { editMealDraft(m); go('calories', 'refeicao'); }} />
            );
          })}
        </Group>
      ) : <T size={14} muted>Ainda sem refeições registadas hoje.</T>}

      {show && (
        <>
          <SectionTitle>Últimos 7 dias</SectionTitle>
          <Bars data={week.map((d) => ({ label: WEEKDAY_ABBR[parseDay(d.day).getDay()], value: d.kcal, highlight: d.today }))} goal={settings.reference ?? undefined} format={(v) => fmtKcal(v)} />
          <T size={12} muted>{settings.reference ? 'Energia registada em cada dia. A linha marca o valor de referência que definiu.' : 'Energia registada em cada dia. Os dias sem registos ficam vazios.'}</T>
        </>
      )}

      <SectionTitle>Mais</SectionTitle>
      <Group>
        <Line title="Diário" subtitle={s.meals.length ? `${s.meals.length} refeições registadas` : 'Ainda sem refeições'} onPress={() => go('calories', 'diario')} />
        <Line title="Modelo de visão" subtitle={mgr.download ? `A descarregar, ${Math.round(mgr.download.progress * 100)}%` : mgr.active ? `${visionOf(mgr.active).label}, ${formatBytes(visionBytes(visionOf(mgr.active)))}` : 'Por descarregar'} onPress={() => go('calories', 'modelo')} />
        <Line title="Jejum" subtitle="Uma refeição pode terminar o jejum em curso" onPress={() => go('fasting')} />
        <Line last title="Peso" subtitle="Registo partilhado com o Treino e o Jejum" onPress={hasModule('workout') ? () => go('workout', 'progresso', { tab: 'corpo' }) : undefined} />
      </Group>
      <T size={12} muted style={{ color: theme.muted }}>{NEUTRAL_NOTE} Informação geral, não substitui aconselhamento médico.</T>
    </Screen>
  );
}

function CaloriesCard() {
  const { go } = useNav();
  const s = useMeals();
  const [settings] = useCalSettings();
  if (!s.ready || s.error) return null;
  const today = dayKeyOf(Date.now());
  const n = s.meals.filter((m) => m.day === today).length;
  const kcal = roundNutrients(dayTotals(s.meals, today)).kcal;
  return (
    <Card onPress={() => go('calories')}>
      <T size={12} muted weight="600">Calorias</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{settings.hideNumbers ? (n === 1 ? '1 refeição' : `${n} refeições`) : fmtKcal(kcal)}</Dot>
      <T size={13} muted>{n ? 'hoje, valores estimados' : 'Toque para fotografar a refeição'}</T>
    </Card>
  );
}

registerModule({
  id: 'calories',
  title: 'Calorias',
  glyph: 'C',
  tagline: 'Fotografe a refeição; o modelo no telefone estima calorias e macronutrientes',
  order: 11,
  screens: {
    index: CaloriesHome, refeicao: MealEditor, adicionar: AddFoodScreen, diario: DiaryScreen, modelo: ModelsScreen, definicoes: CalSettingsScreen,
  },
  HomeCard: CaloriesCard,
  sources: [
    ...FOOD_SOURCES,
    { name: 'SmolVLM2 500M Video Instruct (GGUF, ggml-org)', url: 'https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF', licence: 'Apache 2.0' },
    { name: 'Qwen2.5-VL 3B Instruct (GGUF, ggml-org)', url: 'https://huggingface.co/ggml-org/Qwen2.5-VL-3B-Instruct-GGUF', licence: 'Qwen Research License (uso não comercial)' },
    { name: 'llama.cpp através do llama.rn (motor no telefone)', url: 'https://github.com/mybigday/llama.rn', licence: 'MIT' },
  ],
});

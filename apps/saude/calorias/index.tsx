import React from 'react';
import { Platform, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { PHOTO_ERROR, takePhoto } from '@nothing/services/camara';
import { hasModule, registerModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { formatBytes } from '@nothing/core/device';
import { useVisionManager, visionBytes, visionOf } from '@nothing/core/vision';
import { Button, Card, Chip, Chips, Dot, Loading, Screen, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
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
import { tSaude } from '../i18n';

/*
 * Calorias: fotografa-se a refeição, o modelo de visão do telefone propõe os alimentos e as porções,
 * a pessoa confirma ou corrige, e as contas saem da tabela de alimentos. Nada sai do telefone,
 * excepto as pesquisas de produtos no Open Food Facts, quando a pessoa as faz.
 */

/**
 * Fotografa com a câmara do FDAIE (ou escolhe da galeria do telefone) e segue para o editor com a fotografia.
 * A fotografia fica com 1600 píxeis no lado maior: o modelo de visão reduz ainda a imagem antes de a analisar.
 */
async function pickPhoto(source: 'camera' | 'galeria', go: (m: string, s?: string, p?: Record<string, unknown>) => void) {
  try {
    if (source === 'camera') {
      const r = await takePhoto({ maxSide: 1600, quality: 70 });
      if (!r.ok) {
        if (r.reason === 'cancelada') return;
        alerta(tSaude('calorias_index.sem_camara'), tSaude('calorias_index.tambem_pode_escolher_fotografia', { v: PHOTO_ERROR[r.reason] }), [
          { text: tSaude('calorias_index.fechar'), style: 'cancel' },
          { text: tSaude('calorias_index.abrir_galeria'), onPress: () => pickPhoto('galeria', go) },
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
    alerta(tSaude('calorias_index.nao_consegui_abrir_camara'), tSaude('calorias_index.tente_novo_ou_escolha'));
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

  if (!s.ready || !ready) return <Screen title={tSaude('calorias_index.calorias')}><Loading /></Screen>;

  const today = dayKeyOf(now);
  const t = roundNutrients(dayTotals(s.meals, today));
  const todays = s.meals.filter((m) => m.day === today).sort((a, b) => a.at - b.at);
  const week = lastDays(s.meals, now, 7);
  const frequent = frequentFoods(s.meals, now, 6);
  const frac = referenceFraction(t.kcal, settings.reference);
  const fastingEd = fasting.ready && fasting.checked && fasting.flags.eatingDisorder;

  return (
    <Screen title={tSaude('calorias_index.calorias')} right={<AccaoTopo icon="ajustes" label={tSaude('calorias_index.ajustes_calorias')} onPress={() => go('calories', 'definicoes')} />}>
      {!settings.introSeen && (
        <Card>
          <T size={15} weight="600">{tSaude('calorias_index.como_funciona')}</T>
          <T size={14} style={{ marginTop: 8, lineHeight: 21 }}>{tSaude('calorias_index.fotografe_refeicao_modelo_visao')}</T>
          <T size={13} muted style={{ marginTop: 8, lineHeight: 20 }}>{tSaude('calorias_index.valores_sao_estimativas_partir')}</T>
          <View style={{ flexDirection: 'row', marginTop: 12 }}><Button label={tSaude('calorias_index.percebi')} onPress={() => update({ introSeen: true })} /></View>
        </Card>
      )}

      {s.error ? (
        <Card><T size={15} weight="600">{tSaude('calorias_index.diario_indisponivel')}</T><T size={14} muted style={{ marginTop: 4 }}>{s.error}</T></Card>
      ) : (
        <Card style={{ alignItems: frac != null && show ? 'center' : 'stretch' }}>
          {show ? (
            frac != null ? (
              <DotRing value={frac} size={220} dots={48} label={tSaude('calorias_index.hoje_valor_referencia', { v: fmtKcal(t.kcal), v2: fmtKcal(settings.reference ?? 0) })}>
                <T size={13} muted>{tSaude('calorias_index.hoje')}</T>
                <Dot size={34}>{String(t.kcal)}</Dot>
                <T size={13} muted>{tSaude('calorias_index.kcal_referencia', { reference: settings.reference })}</T>
              </DotRing>
            ) : (
              <>
                <T size={12} muted weight="600">{tSaude('calorias_index.hoje')}</T>
                <Dot size={40} style={{ marginTop: 4 }}>{fmtKcal(t.kcal)}</Dot>
              </>
            )
          ) : (
            <>
              <T size={12} muted weight="600">{tSaude('calorias_index.hoje')}</T>
              <Dot size={34} style={{ marginTop: 4 }}>{todays.length === 1 ? tSaude('calorias_index.1_refeicao') : tSaude('calorias_index.refeicoes', { todaysLength: todays.length })}</Dot>
            </>
          )}
          {show && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: 16 }}>
              <Stat value={fmtG(t.protein)} label={tSaude('calorias_index.proteina')} />
              <Stat value={fmtG(t.carbs)} label="hidratos" />
              <Stat value={fmtG(t.fat)} label="gordura" />
              <Stat value={fmtG(t.fibre)} label="fibra" />
            </View>
          )}
        </Card>
      )}

      <Button kind="accent" label={tSaude('calorias_index.fotografar_refeicao')} onPress={() => { tap('select'); pickPhoto('camera', go); }} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="ghost" label={tSaude('calorias_index.galeria')} onPress={() => pickPhoto('galeria', go)} style={{ flex: 1 }} />
        <Button kind="ghost" label={tSaude('calorias_index.mao')} onPress={() => { startDraft(null); go('calories', 'refeicao'); }} style={{ flex: 1 }} />
      </View>

      {Platform.OS === 'android' && mgr.checked && !mgr.active && <NoModelCard compact hideIfNone />}

      {fasting.ready && fasting.active && (
        <Card onPress={() => go('fasting')} accessibilityLabel={tSaude('calorias_index.abrir_jejum')}>
          <T size={12} muted weight="600">{tSaude('calorias_index.jejum_curso')}</T>
          <T size={15} style={{ marginTop: 4 }}>{tSaude('calorias_index.ha_ao_guardar_refeicao', { v: fmtHours(hoursBetween(fasting.active.start, now)) })}</T>
        </Card>
      )}

      {fastingEd && (
        <T size={13} muted>{tSaude('calorias_index.jejum_indicou_tem_ou')}</T>
      )}

      {frequent.length > 0 && (
        <>
          <SectionTitle>{tSaude('calorias_index.voltar_juntar')}</SectionTitle>
          <Chips>
            {frequent.map((f) => <Chip key={f.key} label={`${f.name}, ${fmtG(f.grams)}`} onPress={() => { startDraft(null, [itemFromFrequent(f)]); go('calories', 'refeicao'); }} />)}
          </Chips>
        </>
      )}

      <SectionTitle>{tSaude('calorias_index.refeicoes_hoje')}</SectionTitle>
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
      ) : <T size={14} muted>{tSaude('calorias_index.ainda_sem_refeicoes_registadas')}</T>}

      {show && (
        <>
          <SectionTitle>{tSaude('calorias_index.ultimos_7_dias')}</SectionTitle>
          <Bars data={week.map((d) => ({ label: WEEKDAY_ABBR[parseDay(d.day).getDay()], value: d.kcal, highlight: d.today }))} goal={settings.reference ?? undefined} format={(v) => fmtKcal(v)} />
          <T size={12} muted>{settings.reference ? tSaude('calorias_index.energia_registada_cada_dia') : tSaude('calorias_index.energia_registada_cada_dia_2')}</T>
        </>
      )}

      <SectionTitle>{tSaude('calorias_index.mais')}</SectionTitle>
      <Group>
        <Line title={tSaude('calorias_index.diario')} subtitle={s.meals.length ? tSaude('calorias_index.refeicoes_registadas', { mealsLength: s.meals.length }) : tSaude('calorias_index.ainda_sem_refeicoes')} onPress={() => go('calories', 'diario')} />
        <Line title={tSaude('calorias_index.modelo_visao')} subtitle={mgr.download ? tSaude('calorias_index.descarregar', { Math: Math.round(mgr.download.progress * 100) }) : mgr.active ? `${visionOf(mgr.active).label}, ${formatBytes(visionBytes(visionOf(mgr.active)))}` : tSaude('calorias_index.descarregar_2')} onPress={() => go('calories', 'modelo')} />
        <Line title={tSaude('calorias_index.jejum')} subtitle={tSaude('calorias_index.refeicao_pode_terminar_jejum')} onPress={() => go('fasting')} />
        <Line last title={tSaude('calorias_index.peso')} subtitle={tSaude('calorias_index.registo_partilhado_treino_jejum')} onPress={hasModule('workout') ? () => go('workout', 'progresso', { tab: 'corpo' }) : undefined} />
      </Group>
      <T size={12} muted style={{ color: theme.muted }}>{tSaude('calorias_index.informacao_geral_nao_substitui', { NEUTRAL_NOTE: NEUTRAL_NOTE() })}</T>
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
      <T size={12} muted weight="600">{tSaude('calorias_index.calorias')}</T>
      <Dot size={24} numberOfLines={1} style={{ marginTop: 4 }}>{settings.hideNumbers ? (n === 1 ? tSaude('calorias_index.1_refeicao') : tSaude('calorias_index.refeicoes_2', { n })) : fmtKcal(kcal)}</Dot>
      <T size={13} muted>{n ? tSaude('calorias_index.hoje_valores_estimados') : tSaude('calorias_index.toque_fotografar_refeicao')}</T>
    </Card>
  );
}

registerModule({
  id: 'calories',
  en: { title: "Calories", tagline: "Photograph your meal; the model on your phone estimates calories and macronutrients" },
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

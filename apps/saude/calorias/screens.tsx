import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { formatBytes, useDeviceSpecs } from '@nothing/core/device';
import {
  VISION_MODELS, assessVision, cancelVisionDownload, clearVisionError, downloadVision, recommendVision, releaseVisionWhenIdle, removeVision,
  selectVision, stopVision, useVisionManager, visionBytes, visionErrorText, visionOf, type VisionId, type VisionModel,
} from '@nothing/core/vision';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Loading, Screen, SearchField, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
import { Group, Line } from '@nothing/services/productivity/shared';
import { learnFrom } from '@nothing/services/ai';
import { Stepper } from '../wellbeing/charts';
import { fmtDay } from '../wellbeing/store';
import { endFast, getFasting } from '../fasting/store';
import { fmtHours, hoursBetween } from '../fasting/logic';
import { FOOD_BY_ID, type Food } from './foods';
import {
  MEAL_KINDS, NEUTRAL_NOTE, REFERENCE_MAX, REFERENCE_MIN, clampReference, confidenceLabel, dayKeyOf, fmtG, fmtKcal, frequentFoods, groupByDay,
  itemFromFood, itemFromFrequent, itemFromOff, itemId, itemNutrients, kindLabel, mealTotals, parseGrams, roundNutrients, searchFoods,
  validBarcode, validateMeal, type MealItem, type Nutrients, type OffProduct,
} from './logic';
import { offByBarcode, offSearch } from './off';
import {
  addToDraft, deleteMeal, editMealDraft, getDraft, keepPhoto, patchDraft, removeDraftItem, saveMeal, updateDraftItem, useCalSettings, useDraft, useMeals,
  wipeCalories,
} from './store';
import { analysePhoto, type AnalysisPhase } from './vision';
import { tSaude } from '../i18n';

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Proteína, hidratos, gordura e fibra numa linha. */
export const macrosLine = (n: Nutrients) => `proteína ${fmtG(n.protein)}, hidratos ${fmtG(n.carbs)}, gordura ${fmtG(n.fat)}, fibra ${fmtG(n.fibre)}`;

/** Mostrar números (a pessoa pode escolher registar só os alimentos). */
export function useShowNumbers() { const [s] = useCalSettings(); return !s.hideNumbers; }

/* ---------- modelo de visão: cartão de descarga ---------- */

/** Explica que falta o modelo de visão e oferece a descarga do recomendado, com o tamanho. */
export function NoModelCard({ compact, hideIfNone }: { compact?: boolean; hideIfNone?: boolean }) {
  const { go } = useNav();
  const mgr = useVisionManager();
  const { specs } = useDeviceSpecs();
  if (Platform.OS !== 'android') {
    return (
      <Card>
        <T size={15} weight="600">{tSaude('calorias_screens.analise_fotografias')}</T>
        <T size={14} muted style={{ marginTop: 4 }}>{tSaude('calorias_screens.modelo_visao_so_funciona')}</T>
      </Card>
    );
  }
  const recId = recommendVision(specs);
  const rec = recId ? visionOf(recId) : null;
  const dl = mgr.download;
  if (hideIfNone && !rec && !dl) return null;
  return (
    <Card>
      <T size={15} weight="600">{dl ? tSaude('calorias_screens.descarregar', { label: visionOf(dl.id).label }) : tSaude('calorias_screens.falta_modelo_visao')}</T>
      {dl ? (
        <>
          <T size={14} muted style={{ marginTop: 4 }}>{tSaude('calorias_screens.pode_continuar_usar_app', { Math: Math.round(dl.progress * 100), v: formatBytes(dl.written), v2: formatBytes(visionBytes(visionOf(dl.id))) })}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}><Button kind="ghost" label={tSaude('calorias_screens.cancelar')} onPress={() => cancelVisionDownload()} /></View>
        </>
      ) : (
        <>
          <T size={14} muted style={{ marginTop: 4, lineHeight: 21 }}>
            {compact ? tSaude('calorias_screens.reconhecer_alimentos_fotografia_fdaie')
              : tSaude('calorias_screens.reconhecer_alimentos_fotografia_fdaie_2')}
          </T>
          {rec ? (
            <>
              <T size={13} style={{ marginTop: 8 }}>{tSaude('calorias_screens.recomendado_este_telefone', { recLabel: rec.label, v: formatBytes(visionBytes(rec)) })}</T>
              {!!rec.terms && <T size={12} muted style={{ marginTop: 4 }}>{rec.terms}</T>}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <Button kind="accent" label={tSaude('calorias_screens.descarregar_2', { v: formatBytes(visionBytes(rec)) })} onPress={() => { tap('select'); downloadVision(rec.id); }} />
                <Button kind="ghost" label={tSaude('calorias_screens.ver_modelos')} onPress={() => go('calories', 'modelo')} />
              </View>
            </>
          ) : (
            <>
              <T size={13} style={{ marginTop: 8 }}>{assessVision(VISION_MODELS[0], specs).reason ?? tSaude('calorias_screens.este_telefone_nao_tem')}</T>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}><Button kind="ghost" label={tSaude('calorias_screens.ver_modelos')} onPress={() => go('calories', 'modelo')} /></View>
            </>
          )}
        </>
      )}
      {!!mgr.error && <T size={13} style={{ marginTop: 12 }}>{mgr.error}</T>}
    </Card>
  );
}

/* ---------- editor de refeição ---------- */

const ORIGIN: Record<MealItem['origin'], string> = { modelo: 'Proposto pela fotografia', tabela: 'Tabela de alimentos', off: 'Open Food Facts', manual: 'Valores escritos à mão' };

function ItemCard({ it, showNumbers }: { it: MealItem; showNumbers: boolean }) {
  const { go } = useNav();
  const [name, setName] = useState(it.name);
  const [grams, setGrams] = useState(String(it.grams));
  useEffect(() => { setGrams(String(it.grams)); }, [it.grams]);
  useEffect(() => { setName(it.name); }, [it.name]);
  const n = roundNutrients(itemNutrients(it));
  const food: Food | undefined = it.foodId ? FOOD_BY_ID[it.foodId] : undefined;
  const conf = confidenceLabel(it.confidence);
  const bump = (d: number) => { const v = Math.max(5, Math.min(2000, Math.round(it.grams + d))); updateDraftItem(it.id, { grams: v }); tap('select'); };
  const unitG = food?.unitG;
  return (
    <Card style={{ gap: 12 }}>
      <Field label={tSaude('calorias_screens.alimento')} value={name} onChangeText={setName} onBlur={() => { const v = name.trim(); if (v && v !== it.name) updateDraftItem(it.id, { name: v }); else setName(it.name); }} maxLength={80} />
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <Field label={tSaude('calorias_screens.gramas')} value={grams} keyboardType="numeric" containerStyle={{ flex: 1 }} clearable={false}
          onChangeText={(t) => { setGrams(t); const v = parseGrams(t); if (v) updateDraftItem(it.id, { grams: v }); }}
          onBlur={() => setGrams(String(it.grams))} error={parseGrams(grams) ? null : 'Escreva os gramas.'} />
        <Chip label={tSaude('calorias_screens.25_g')} onPress={() => bump(-25)} />
        <Chip label={tSaude('calorias_screens.25_g_2')} onPress={() => bump(25)} />
      </View>
      {!!unitG && (
        <Chips>
          {[1, 2, 3].map((u) => <Chip key={u} label={tSaude('calorias_screens.g', { u, v: u === 1 ? 'unidade' : 'unidades', v2: u * unitG })} active={it.grams === u * unitG} onPress={() => updateDraftItem(it.id, { grams: u * unitG })} />)}
        </Chips>
      )}
      {it.per100 ? (
        showNumbers ? <T size={14}>{`${fmtKcal(n.kcal)}, ${macrosLine(n)}`}</T> : null
      ) : (
        <T size={14}>{tSaude('calorias_screens.sem_valores_este_nome')}</T>
      )}
      <T size={12} muted>
        {[ORIGIN[it.origin], food && it.origin !== 'tabela' ? `tabela: ${food.name}` : null, it.detectedAs ? `o modelo disse "${it.detectedAs}"` : null, conf, food?.estimated ? 'prato calculado por receita típica' : null].filter(Boolean).join('. ')}
      </T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button kind={it.per100 ? 'ghost' : 'accent'} label={it.per100 ? tSaude('calorias_screens.trocar_alimento') : tSaude('calorias_screens.escolher_alimento')} onPress={() => go('calories', 'adicionar', { replace: it.id, q: it.detectedAs ?? it.name })} style={{ minHeight: 40 }} />
        <Button kind="ghost" label={tSaude('calorias_screens.retirar')} onPress={() => { removeDraftItem(it.id); tap('light'); }} style={{ minHeight: 40 }} />
      </View>
    </Card>
  );
}

type Phase = { k: 'idle' } | { k: AnalysisPhase } | { k: 'error'; message: string } | { k: 'empty' } | { k: 'done'; count: number };

/** Editor da refeição: análise da fotografia, alimentos editáveis, totais e guardar. */
export function MealEditor({ params }: { params: Record<string, any> }) {
  const { theme } = useTheme();
  const { go, back, setParams } = useNav();
  const d = useDraft();
  const mgr = useVisionManager();
  const showNumbers = useShowNumbers();
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const canAnalyse = Platform.OS === 'android' && !!mgr.active;

  const run = async () => {
    if (!d.photo) return;
    setError(null);
    setPhase({ k: 'analysing' });
    try {
      const items = await analysePhoto(d.photo, (p) => setPhase({ k: p }));
      if (!items.length) { setPhase({ k: 'empty' }); return; }
      // Os itens propostos substituem propostas anteriores do modelo; o que a pessoa juntou fica.
      patchDraft({ items: [...getDraft().items.filter((i) => i.origin !== 'modelo'), ...items], byModel: true });
      setPhase({ k: 'done', count: items.length });
      tap('success');
    } catch (e) {
      setPhase({ k: 'error', message: visionErrorText(e) });
    }
  };

  useEffect(() => {
    if (started.current || !params?.analyse || !d.photo || d.byModel || !mgr.checked) return;
    if (!canAnalyse) return;
    started.current = true;
    // A análise automática corre uma vez; ao voltar a este ecrã não se repete sozinha.
    setParams({ analyse: false });
    run();
  }, [mgr.checked, canAnalyse]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ao sair do editor, o modelo de visão sai da memória (é pesado e só serve aqui).
  useEffect(() => () => { releaseVisionWhenIdle().catch(() => {}); }, []);

  const totals = roundNutrients(mealTotals(d.items));
  const busy = phase.k === 'loading' || phase.k === 'analysing';

  const save = async () => {
    const why = validateMeal(d.items);
    if (why) { setError(why); tap('warn'); return; }
    setSaving(true);
    setError(null);
    const id = d.editing ?? itemId();
    const photoDir = d.photo && d.photo.includes('/calorias/');
    const photo = d.photo ? (photoDir ? d.photo : (await keepPhoto(d.photo, id)) ?? null) : null;
    const ok = await saveMeal({ id, at: d.at, day: dayKeyOf(d.at), kind: d.kind, items: d.items, photo, byModel: d.byModel });
    setSaving(false);
    if (!ok) { setError(tSaude('calorias_screens.nao_consegui_guardar_refeicao')); return; }
    tap('success');
    // Aprendizagem contínua: os alimentos registados passam a ser interesses da família Saúde.
    const names = d.items.map((i) => i.name);
    learnFrom('saude', 'refeicao', names.join(', '), names).catch(() => {});
    const leave = () => back();
    if (d.editing) { leave(); return; }
    // Ligação ao Jejum: com um jejum em curso, a pessoa decide se esta refeição o termina.
    const f = await getFasting().catch(() => null);
    if (f?.active) {
      alerta(tSaude('calorias_screens.jejum_curso'), tSaude('calorias_screens.tem_jejum_curso_ha', { v: fmtHours(hoursBetween(f.active.start, Date.now())) }), [
        { text: tSaude('calorias_screens.manter_jejum'), style: 'cancel', onPress: leave },
        { text: tSaude('calorias_screens.terminar_jejum'), onPress: () => { endFast(Math.min(Date.now(), Math.max(d.at, f.active!.start + 60000))); leave(); } },
      ]);
    } else leave();
  };

  return (
    <Screen title={d.editing ? tSaude('calorias_screens.editar_refeicao') : tSaude('calorias_screens.refeicao')}>
      {!!d.photo && (
        <Image source={{ uri: d.photo }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 24, backgroundColor: theme.card }} resizeMode="cover" accessibilityLabel={tSaude('calorias_screens.fotografia_refeicao')} />
      )}

      {!!d.photo && !d.editing && (
        mgr.checked && !canAnalyse ? <NoModelCard compact={d.items.length > 0} />
          : busy ? (
            <Card>
              <Loading label={phase.k === 'loading' ? tSaude('calorias_screens.carregar_modelo_visao') : tSaude('calorias_screens.analisar_fotografia_telefone')} />
              <T size={13} muted style={{ textAlign: 'center' }}>{tSaude('calorias_screens.pode_demorar_ate_minuto')}</T>
              <View style={{ alignItems: 'center', marginTop: 12 }}><Button kind="ghost" label={tSaude('calorias_screens.parar')} onPress={() => stopVision()} /></View>
            </Card>
          ) : phase.k === 'error' ? (
            <Card>
              <T size={15} weight="600">{tSaude('calorias_screens.analise_nao_terminou')}</T>
              <T size={14} muted style={{ marginTop: 4 }}>{phase.message}</T>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <Button label={tSaude('calorias_screens.tentar_novo')} onPress={run} />
                <Button kind="ghost" label={tSaude('calorias_screens.juntar_mao')} onPress={() => go('calories', 'adicionar')} />
              </View>
            </Card>
          ) : phase.k === 'empty' ? (
            <Card>
              <T size={15} weight="600">{tSaude('calorias_screens.nao_reconheci_alimentos_nesta')}</T>
              <T size={14} muted style={{ marginTop: 4 }}>{tSaude('calorias_screens.experimente_outra_fotografia_cima')}</T>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <Button label={tSaude('calorias_screens.tentar_novo')} onPress={run} />
                <Button kind="ghost" label={tSaude('calorias_screens.juntar_mao')} onPress={() => go('calories', 'adicionar')} />
              </View>
            </Card>
          ) : phase.k === 'idle' && canAnalyse && !d.byModel ? (
            <Button kind="accent" label={tSaude('calorias_screens.analisar_fotografia')} onPress={run} />
          ) : null
      )}

      {(d.byModel || phase.k === 'done') && (
        <T size={13} muted>{tSaude('calorias_screens.modelo_propos_alimentos_porcoes')}</T>
      )}

      <SectionTitle>{tSaude('calorias_screens.tipo_refeicao')}</SectionTitle>
      <Chips>{MEAL_KINDS.map((k) => <Chip key={k.id} label={k.label} active={d.kind === k.id} onPress={() => patchDraft({ kind: k.id })} />)}</Chips>
      <T size={12} muted>{tSaude('calorias_screens.as', { v: fmtDay(dayKeyOf(d.at)), v2: clock(d.at) })}</T>

      <SectionTitle action={<Button kind="ghost" label={tSaude('calorias_screens.juntar')} onPress={() => go('calories', 'adicionar')} style={{ minHeight: 36 }} />}>{tSaude('calorias_screens.alimentos')}</SectionTitle>
      {!d.items.length && !busy && (
        <EmptyState title={tSaude('calorias_screens.ainda_sem_alimentos')} hint={tSaude('calorias_screens.junte_alimentos_tabela_produto')} action={{ get label() { return tSaude('calorias_screens.juntar_alimento'); }, onPress: () => go('calories', 'adicionar') }} />
      )}
      {d.items.map((it) => <ItemCard key={it.id} it={it} showNumbers={showNumbers} />)}

      {d.items.length > 0 && showNumbers && (
        <Card tone="invert">
          <T size={12} weight="600" style={{ color: theme.onInvert, opacity: 0.7 }}>{tSaude('calorias_screens.total_refeicao')}</T>
          <Dot size={34} color={theme.onInvert} style={{ marginTop: 4 }}>{fmtKcal(totals.kcal)}</Dot>
          <T size={14} style={{ color: theme.onInvert, marginTop: 4 }}>{macrosLine(totals)}</T>
          <T size={12} style={{ color: theme.onInvert, opacity: 0.7, marginTop: 8 }}>{d.byModel ? tSaude('calorias_screens.valores_estimados_partir_fotografia') : tSaude('calorias_screens.valores_estimados')}</T>
        </Card>
      )}

      {!!error && <T size={14}>{error}</T>}
      <Button kind="accent" label={saving ? tSaude('calorias_screens.guardar') : tSaude('calorias_screens.guardar_refeicao')} disabled={saving || busy || !d.items.length} onPress={save} />
      <T size={12} muted>{tSaude('calorias_screens.informacao_geral_nao_substitui')}</T>
    </Screen>
  );
}

/* ---------- juntar alimento ---------- */

type Tab = 'tabela' | 'produtos' | 'codigo' | 'mao';

/** Juntar um alimento ao rascunho (ou trocar o de um item): tabela, Open Food Facts por nome ou código, ou valores à mão. */
export function AddFoodScreen({ params }: { params: Record<string, any> }) {
  const { back } = useNav();
  const meals = useMeals();
  const showNumbers = useShowNumbers();
  const replace: string | undefined = params?.replace;
  const [tab, setTab] = useState<Tab>('tabela');
  const [q, setQ] = useState<string>(typeof params?.q === 'string' ? params.q : '');

  const pickItem = (it: MealItem) => {
    if (replace) {
      const cur = getDraft().items.find((i) => i.id === replace);
      const detectedAs = cur?.origin === 'modelo' ? (cur.detectedAs ?? cur.name) : cur?.detectedAs;
      updateDraftItem(replace, { name: it.name, foodId: it.foodId, per100: it.per100, barcode: it.barcode, origin: cur?.origin === 'modelo' ? 'modelo' : it.origin, grams: cur?.grams ?? it.grams, ...(detectedAs && detectedAs !== it.name ? { detectedAs } : { detectedAs: undefined }) });
    } else addToDraft(it);
    tap('success');
    back();
  };

  const results = searchFoods(q);
  const frequent = frequentFoods(meals.meals, Date.now(), 8);
  const sub = (per100: Nutrients, g: number) => (showNumbers ? `${fmtKcal(per100.kcal)} por 100 g, porção de ${fmtG(g)}` : `Porção de ${fmtG(g)}`);

  return (
    <Screen title={replace ? tSaude('calorias_screens.escolher_alimento') : tSaude('calorias_screens.juntar_alimento')}>
      <Chips>
        <Chip label={tSaude('calorias_screens.tabela')} active={tab === 'tabela'} onPress={() => setTab('tabela')} />
        <Chip label={tSaude('calorias_screens.produtos')} active={tab === 'produtos'} onPress={() => setTab('produtos')} />
        <Chip label={tSaude('calorias_screens.codigo_barras')} active={tab === 'codigo'} onPress={() => setTab('codigo')} />
        <Chip label={tSaude('calorias_screens.mao')} active={tab === 'mao'} onPress={() => setTab('mao')} />
      </Chips>

      {tab === 'tabela' && (
        <>
          <SearchField value={q} onChangeText={setQ} onSubmit={setQ} placeholder={tSaude('calorias_screens.procurar_funge_arroz_frango')} />
          {!q.trim() && frequent.length > 0 && !replace && (
            <>
              <SectionTitle>{tSaude('calorias_screens.registados_muitas_vezes')}</SectionTitle>
              <Group>
                {frequent.map((f, i) => <Line key={f.key} last={i === frequent.length - 1} title={f.name} subtitle={sub(f.per100, f.grams)} onPress={() => pickItem(itemFromFrequent(f))} />)}
              </Group>
            </>
          )}
          {!!q.trim() && !results.length && (
            <EmptyState title={tSaude('calorias_screens.sem_resultados_tabela')} hint={tSaude('calorias_screens.experimente_outro_nome_procure')} action={{ get label() { return tSaude('calorias_screens.procurar_produtos'); }, onPress: () => setTab('produtos') }} />
          )}
          {!!q.trim() && results.length > 0 && (
            <Group>
              {results.map((f, i) => <Line key={f.id} last={i === results.length - 1} title={f.name} subtitle={`${sub(f.per100, f.portion)}${f.estimated ? ', calculado por receita' : ''}`} onPress={() => pickItem(itemFromFood(f))} />)}
            </Group>
          )}
          {!q.trim() && <T size={12} muted>{tSaude('calorias_screens.tabela_tem_pratos_angolanos')}</T>}
        </>
      )}

      {tab === 'produtos' && <OffSearchTab initial={q} onPick={(p) => pickItem(itemFromOff(p))} showNumbers={showNumbers} />}
      {tab === 'codigo' && <BarcodeTab onPick={(p) => pickItem(itemFromOff(p))} showNumbers={showNumbers} />}
      {tab === 'mao' && <ManualTab initialName={q} onPick={pickItem} />}
    </Screen>
  );
}

function productLine(p: OffProduct, showNumbers: boolean) {
  const parts = [p.brand, showNumbers ? `${fmtKcal(p.per100.kcal)} por 100 g` : null, p.servingG ? `porção de ${fmtG(p.servingG)}` : null, p.incomplete ? 'valores incompletos' : null];
  return parts.filter(Boolean).join(', ');
}

function OffSearchTab({ initial, onPick, showNumbers }: { initial: string; onPick: (p: OffProduct) => void; showNumbers: boolean }) {
  const [q, setQ] = useState(initial);
  const [st, setSt] = useState<{ k: 'idle' } | { k: 'loading' } | { k: 'error'; message: string } | { k: 'ok'; list: OffProduct[] }>({ k: 'idle' });
  const run = async (text = q) => {
    if (text.trim().length < 2) return;
    setSt({ k: 'loading' });
    try { setSt({ k: 'ok', list: await offSearch(text) }); } catch (e: any) { setSt({ k: 'error', message: e?.message ?? 'Não consegui pesquisar.' }); }
  };
  return (
    <>
      <SearchField value={q} onChangeText={setQ} onSubmit={(t) => run(t)} placeholder={tSaude('calorias_screens.nome_produto_ou_marca')} />
      <T size={12} muted>{tSaude('calorias_screens.pesquisa_open_food_facts')}</T>
      {st.k === 'idle' && <Button label={tSaude('calorias_screens.pesquisar')} onPress={() => run()} disabled={q.trim().length < 2} />}
      {st.k === 'loading' && <Loading label={tSaude('calorias_screens.pesquisar_produtos')} />}
      {st.k === 'error' && (
        <Card>
          <T size={15} weight="600">{tSaude('calorias_screens.sem_ligacao_ao_open')}</T>
          <T size={14} muted style={{ marginTop: 4 }}>{st.message}</T>
          <View style={{ flexDirection: 'row', marginTop: 12 }}><Button label={tSaude('calorias_screens.tentar_novo')} onPress={() => run()} /></View>
        </Card>
      )}
      {st.k === 'ok' && !st.list.length && <EmptyState title={tSaude('calorias_screens.nenhum_produto_valores')} hint={tSaude('calorias_screens.experimente_outro_nome_ou')} />}
      {st.k === 'ok' && st.list.length > 0 && (
        <Group>
          {st.list.map((p, i) => <Line key={`${p.barcode}${i}`} last={i === st.list.length - 1} title={p.name} subtitle={productLine(p, showNumbers)} onPress={() => onPick(p)} />)}
        </Group>
      )}
    </>
  );
}

function BarcodeTab({ onPick, showNumbers }: { onPick: (p: OffProduct) => void; showNumbers: boolean }) {
  const [code, setCode] = useState('');
  const [st, setSt] = useState<{ k: 'idle' } | { k: 'loading' } | { k: 'none' } | { k: 'error'; message: string } | { k: 'ok'; p: OffProduct }>({ k: 'idle' });
  const clean = code.replace(/\D/g, '');
  const valid = validBarcode(clean);
  const run = async () => {
    if (!valid) return;
    setSt({ k: 'loading' });
    try { const p = await offByBarcode(clean); setSt(p ? { k: 'ok', p } : { k: 'none' }); } catch (e: any) { setSt({ k: 'error', message: e?.message ?? 'Não consegui procurar o produto.' }); }
  };
  return (
    <>
      <Field label={tSaude('calorias_screens.codigo_barras')} value={code} onChangeText={(t) => { setCode(t); if (st.k !== 'loading') setSt({ k: 'idle' }); }} keyboardType="number-pad" maxLength={18}
        helper={tSaude('calorias_screens.numeros_baixo_barras_8')} error={clean.length >= 8 && !valid ? 'Este código não parece válido. Confirme os números.' : null} onSubmitEditing={run} />
      <Button label={tSaude('calorias_screens.procurar_produto')} onPress={run} disabled={!valid || st.k === 'loading'} />
      {st.k === 'loading' && <Loading label={tSaude('calorias_screens.procurar_produto_2')} />}
      {st.k === 'none' && <EmptyState title={tSaude('calorias_screens.produto_nao_encontrado')} hint={tSaude('calorias_screens.open_food_facts_nao')} />}
      {st.k === 'error' && (
        <Card>
          <T size={15} weight="600">{tSaude('calorias_screens.sem_ligacao_ao_open')}</T>
          <T size={14} muted style={{ marginTop: 4 }}>{st.message}</T>
          <View style={{ flexDirection: 'row', marginTop: 12 }}><Button label={tSaude('calorias_screens.tentar_novo')} onPress={run} /></View>
        </Card>
      )}
      {st.k === 'ok' && (
        <Card>
          <T size={16} weight="600">{st.p.name}</T>
          <T size={13} muted style={{ marginTop: 2 }}>{productLine(st.p, showNumbers)}</T>
          {showNumbers && <T size={13} style={{ marginTop: 8 }}>{tSaude('calorias_screens.100_g', { v: macrosLine(st.p.per100) })}</T>}
          {st.p.incomplete && <T size={12} muted style={{ marginTop: 4 }}>{tSaude('calorias_screens.faltam_alguns_valores_open')}</T>}
          <View style={{ flexDirection: 'row', marginTop: 12 }}><Button kind="accent" label={tSaude('calorias_screens.juntar')} onPress={() => onPick(st.p)} /></View>
        </Card>
      )}
    </>
  );
}

function ManualTab({ initialName, onPick }: { initialName: string; onPick: (it: MealItem) => void }) {
  const [name, setName] = useState(initialName);
  const [grams, setGrams] = useState('100');
  const [kcal, setKcal] = useState('');
  const [p, setP] = useState(''); const [c, setC] = useState(''); const [f, setF] = useState(''); const [fi, setFi] = useState('');
  const numOr0 = (s: string) => { const v = parseFloat(s.replace(',', '.')); return Number.isFinite(v) && v >= 0 ? v : 0; };
  const k = parseFloat(kcal.replace(',', '.'));
  const g = parseGrams(grams);
  const ok = !!name.trim() && Number.isFinite(k) && k >= 0 && k <= 950 && !!g;
  const add = () => {
    if (!ok) return;
    onPick({ id: itemId(), name: name.trim(), grams: g!, foodId: null, per100: { kcal: k, protein: numOr0(p), carbs: numOr0(c), fat: numOr0(f), fibre: numOr0(fi) }, confidence: null, origin: 'manual' });
  };
  return (
    <>
      <T size={13} muted>{tSaude('calorias_screens.alimento_nao_esta_tabela')}</T>
      <Field label={tSaude('calorias_screens.nome')} value={name} onChangeText={setName} maxLength={80} />
      <Field label={tSaude('calorias_screens.gramas_comidos')} value={grams} onChangeText={setGrams} keyboardType="numeric" />
      <Field label={tSaude('calorias_screens.energia_100_g_kcal')} value={kcal} onChangeText={setKcal} keyboardType="numeric" error={kcal && !(k >= 0 && k <= 950) ? 'Entre 0 e 950 kcal.' : null} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field label={tSaude('calorias_screens.proteina_g')} value={p} onChangeText={setP} keyboardType="numeric" containerStyle={{ flex: 1 }} />
        <Field label={tSaude('calorias_screens.hidratos_g')} value={c} onChangeText={setC} keyboardType="numeric" containerStyle={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field label={tSaude('calorias_screens.gordura_g')} value={f} onChangeText={setF} keyboardType="numeric" containerStyle={{ flex: 1 }} />
        <Field label={tSaude('calorias_screens.fibra_g')} value={fi} onChangeText={setFi} keyboardType="numeric" containerStyle={{ flex: 1 }} />
      </View>
      <Button kind="accent" label={tSaude('calorias_screens.juntar')} onPress={add} disabled={!ok} />
    </>
  );
}

/* ---------- diário ---------- */

export function DiaryScreen() {
  const { go } = useNav();
  const s = useMeals();
  const showNumbers = useShowNumbers();
  if (!s.ready) return <Screen title={tSaude('calorias_screens.diario')}><Loading /></Screen>;
  if (s.error) {
    return (
      <Screen title={tSaude('calorias_screens.diario')}>
        <Card><T size={15} weight="600">{tSaude('calorias_screens.diario_indisponivel')}</T><T size={14} muted style={{ marginTop: 4 }}>{s.error}</T></Card>
      </Screen>
    );
  }
  const days = groupByDay(s.meals).slice(0, 60);
  const remove = (id: string) => {
    alerta(tSaude('calorias_screens.apagar_refeicao'), tSaude('calorias_screens.refeicao_fotografia_guardada_saem'), [
      { text: tSaude('calorias_screens.cancelar'), style: 'cancel' },
      { text: tSaude('calorias_screens.apagar'), style: 'destructive', onPress: () => { deleteMeal(id).then((m) => { if (!m) alerta(tSaude('calorias_screens.nao_consegui_apagar'), tSaude('calorias_screens.tente_novo')); }); } },
    ]);
  };
  return (
    <Screen title={tSaude('calorias_screens.diario')} subtitle={tSaude('calorias_screens.refeicoes_ultimos_60_dias')}>
      {!days.length && <EmptyState title={tSaude('calorias_screens.diario_vazio')} hint={tSaude('calorias_screens.refeicoes_guardar_aparecem_aqui')} />}
      {days.map((d) => (
        <View key={d.day} style={{ gap: 8 }}>
          <SectionTitle>{showNumbers ? `${fmtDay(d.day)}, ${fmtKcal(roundNutrients(d.totals).kcal)}` : fmtDay(d.day)}</SectionTitle>
          <Group>
            {d.meals.map((m, i) => {
              const t = roundNutrients(mealTotals(m.items));
              return (
                <Line key={m.id} last={i === d.meals.length - 1} title={`${kindLabel(m.kind)}, ${clock(m.at)}`}
                  subtitle={`${showNumbers ? `${fmtKcal(t.kcal)}. ` : ''}${m.items.map((x) => x.name).join(', ')}`}
                  onPress={() => { editMealDraft(m); go('calories', 'refeicao'); }} onLongPress={() => remove(m.id)} />
              );
            })}
          </Group>
        </View>
      ))}
      {!!days.length && <T size={12} muted>{tSaude('calorias_screens.toque_numa_refeicao_corrigir')}</T>}
    </Screen>
  );
}

/* ---------- modelos de visão ---------- */

function ModelRow({ m, installed, active, recommended }: { m: VisionModel; installed: boolean; active: boolean; recommended: VisionId | null }) {
  const mgr = useVisionManager();
  const { specs } = useDeviceSpecs();
  const a = assessVision(m, specs, installed, recommended);
  const dl = mgr.download?.id === m.id ? mgr.download : null;
  const blocked = a.verdict === 'pesado' || a.verdict === 'sem-espaco';
  const verdict = a.verdict === 'recomendado' ? 'Recomendado para este telefone' : a.verdict === 'compativel' ? 'Compatível' : a.verdict === 'sem-espaco' ? 'Sem espaço' : 'Demasiado pesado para este telefone';
  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T size={16} weight="600" style={{ flex: 1 }}>{m.label}</T>
        {active && <T size={12} weight="700">{tSaude('calorias_screens.uso')}</T>}
      </View>
      <T size={14}>{m.detail}</T>
      <T size={13} muted>{tSaude('calorias_screens.modelo_projector_imagem', { v: formatBytes(visionBytes(m)), verdict })}</T>
      {!!a.reason && <T size={13}>{a.reason}</T>}
      {!!a.note && <T size={13} muted>{a.note}</T>}
      <T size={12} muted>{tSaude('calorias_screens.licenca', { licence: m.licence, pt: m.pt })}</T>
      {!!m.terms && <T size={12}>{m.terms}</T>}
      {dl && <T size={13}>{tSaude('calorias_screens.descarregar_3', { Math: Math.round(dl.progress * 100), v: formatBytes(dl.written), v2: formatBytes(visionBytes(m)) })}</T>}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {dl ? <Button kind="ghost" label={tSaude('calorias_screens.cancelar')} onPress={() => cancelVisionDownload()} />
          : installed ? (
            <>
              {!active && <Button label={tSaude('calorias_screens.usar')} onPress={() => selectVision(m.id)} />}
              <Button kind="ghost" label={tSaude('calorias_screens.apagar')} onPress={() => alerta(tSaude('calorias_screens.apagar_2', { mLabel: m.label }), tSaude('calorias_screens.liberta_pode_voltar_descarrega', { v: formatBytes(visionBytes(m)) }), [
                { text: tSaude('calorias_screens.cancelar'), style: 'cancel' }, { text: tSaude('calorias_screens.apagar'), style: 'destructive', onPress: () => removeVision(m.id) },
              ])} />
            </>
          ) : <Button kind={a.verdict === 'recomendado' ? 'accent' : 'solid'} label={tSaude('calorias_screens.descarregar_2', { v: formatBytes(visionBytes(m)) })} disabled={blocked || !!mgr.download} onPress={() => downloadVision(m.id)} />}
      </View>
    </Card>
  );
}

export function ModelsScreen() {
  const mgr = useVisionManager();
  const { specs } = useDeviceSpecs();
  const rec = recommendVision(specs);
  return (
    <Screen title={tSaude('calorias_screens.modelo_visao')}>
      <T size={14} style={{ lineHeight: 21 }}>{tSaude('calorias_screens.modelo_visao_reconhece_alimentos')}</T>
      {Platform.OS !== 'android' && <Card><T size={14}>{tSaude('calorias_screens.modelos_telefone_so_funcionam')}</T></Card>}
      {!!mgr.error && (
        <Card>
          <T size={14}>{mgr.error}</T>
          <View style={{ flexDirection: 'row', marginTop: 12 }}><Button kind="ghost" label={tSaude('calorias_screens.fechar_aviso')} onPress={clearVisionError} /></View>
        </Card>
      )}
      {!mgr.checked ? <Loading /> : VISION_MODELS.map((m) => <ModelRow key={m.id} m={m} installed={mgr.installed.includes(m.id)} active={mgr.active === m.id} recommended={rec} />)}
      <T size={12} muted>{tSaude('calorias_screens.ficheiros_gguf_ggml_org')}</T>
    </Screen>
  );
}

/* ---------- definições ---------- */

export function CalSettingsScreen() {
  const { back } = useNav();
  const [s, update, ready] = useCalSettings();
  const [wiping, setWiping] = useState(false);
  if (!ready) return <Screen title={tSaude('calorias_screens.definicoes')}><Loading /></Screen>;
  const wipe = () => alerta(tSaude('calorias_screens.apagar_diario'), tSaude('calorias_screens.saem_todas_refeicoes_fotografias'), [
    { text: tSaude('calorias_screens.cancelar'), style: 'cancel' },
    { text: tSaude('calorias_screens.apagar'), style: 'destructive', onPress: async () => { setWiping(true); const ok = await wipeCalories(); setWiping(false); if (ok) back(); else alerta(tSaude('calorias_screens.nao_consegui_apagar'), tSaude('calorias_screens.tente_novo')); } },
  ]);
  return (
    <Screen title={tSaude('calorias_screens.definicoes')}>
      <SectionTitle>{tSaude('calorias_screens.numeros')}</SectionTitle>
      <Card style={{ gap: 12 }}>
        <T size={15} weight="600">{tSaude('calorias_screens.mostrar_calorias_macronutrientes')}</T>
        <T size={13} muted>{tSaude('calorias_screens.pode_registar_so_alimentos')}</T>
        <Chips>
          <Chip label={tSaude('calorias_screens.mostrar')} active={!s.hideNumbers} onPress={() => update({ hideNumbers: false })} />
          <Chip label={tSaude('calorias_screens.esconder')} active={!!s.hideNumbers} onPress={() => update({ hideNumbers: true })} />
        </Chips>
      </Card>

      <SectionTitle>{tSaude('calorias_screens.valor_referencia')}</SectionTitle>
      <Card style={{ gap: 12 }}>
        <T size={13} muted>{tSaude('calorias_screens.opcional_quiser_defina_valor', { NEUTRAL_NOTE: NEUTRAL_NOTE() })}</T>
        {s.reference ? (
          <>
            <Stepper value={s.reference} onChange={(v) => update({ reference: clampReference(v) })} step={50} min={REFERENCE_MIN} max={REFERENCE_MAX} format={(v) => fmtKcal(v)} label={tSaude('calorias_screens.valor_referencia')} />
            <View style={{ flexDirection: 'row' }}><Button kind="ghost" label={tSaude('calorias_screens.retirar_valor_referencia')} onPress={() => update({ reference: null })} /></View>
          </>
        ) : (
          <View style={{ flexDirection: 'row' }}><Button label={tSaude('calorias_screens.definir_valor')} onPress={() => update({ reference: 2000 })} /></View>
        )}
      </Card>

      <SectionTitle>{tSaude('calorias_screens.dados')}</SectionTitle>
      <Group>
        <Line last title={wiping ? tSaude('calorias_screens.apagar_3') : tSaude('calorias_screens.apagar_diario_fotografias')} subtitle={tSaude('calorias_screens.tudo_fica_so_neste')} onPress={wiping ? undefined : wipe} />
      </Group>
      <T size={12} muted>{tSaude('calorias_screens.refeicoes_guardam_telefone_informacao')}</T>
    </Screen>
  );
}


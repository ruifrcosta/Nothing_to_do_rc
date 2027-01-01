import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ACCENTS, palettes, useTheme, type AccentName } from '@nothing/core/theme';
import { DEFAULT_PREFS, ICON_SCALE, LABEL_PX, setPrefs, usePrefs, type InkPref, type LauncherPrefs } from '@nothing/core/launcher';
import { INK_DARK, INK_LIGHT, MIN_CONTRAST, contrast, over, parseColor, surfaceFor, underColor, useWall, wallTheme, type WallPrefs } from '@nothing/core/wallpaper';

import { getMotionQuality, motionAutoReason, setMotionQuality, useMotionQuality, type MotionQuality } from '@nothing/ui/motion';
import { Button, Card, Chip, Chips, Dot, Field, Row, SectionTitle, Sheet, T, tap } from '@nothing/ui/kit';
import { layoutBoxes, usePages, type Placed } from './widgets';
import { createProfile, deleteProfile, describeAuto, duplicateProfile, renameProfile, setProfileAuto, switchProfile, updateProfileSetup, useProfiles, type AutoDays, type AutoRule, type Profile, type Setup } from './profiles';
import { EXCLUDED, INCLUDED, accentName, clearPendingConfig, deleteConfigFile, importConfig, listConfigFiles, onPendingConfig, parseConfig, pendingConfig, readConfigFile, readUri, saveConfigFile, shareConfig, undoImport, undoInfo, type Parsed } from './config';
import { tLauncher } from '../i18n';
import { formatDate } from '@nothing/core/i18n';

/*
 * Definições do motor de personalização: ambientes, grelha e espaçamento, contraste dos widgets,
 * imagem de fundo, qualidade das animações e cópia da configuração.
 */

// ---- pré-visualização do ecrã inicial

type MiniProps = { width: number; mode: 'light' | 'dark'; accent: string; prefs: LauncherPrefs; page: Placed[]; wall?: WallPrefs | null };

/** Esquema do ecrã inicial em miniatura: fundo, widgets da primeira página, uma linha de apps e a barra inferior. */
export function MiniHome({ width, mode, accent, prefs, page, wall }: MiniProps) {
  const pal = palettes[mode];
  const W = width, H = Math.round(width * 2);
  const k = W / 380;
  const onWall = !!wall?.enabled && !!wall.analysis;
  const bg = onWall ? underColor(wall!, wall!.analysis!.dominant) : pal.bg;
  const cols = prefs.homeCols || 4;
  const margin = (prefs.margin ?? 20) * k;
  const gap = 12 * k;
  const innerW = W - margin * 2;
  const cell = (innerW - gap * (cols - 1)) / cols;
  const dockH = 90 * k;
  const top = 34 * k;
  const rows = prefs.homeRows || 0;
  const cellH = rows ? Math.max(cell * 0.6, Math.min(cell * 1.4, (H - top - dockH - 60 * k - gap * (rows - 1)) / rows)) : cell;
  const boxes = layoutBoxes(page, cols);
  const radius = prefs.widgetRadius ? prefs.widgetRadius * k : Math.min(Math.min(cell, cellH) * 0.42, 28 * k);
  const baseCard = mode === 'dark' ? '#161616' : '#FFFFFF';
  const autoAlpha = onWall ? (wall!.mode === 'manual' && (wall!.surface === 'claro' || wall!.surface === 'escuro') ? 1 : 0.78) : 1;
  const alpha = prefs.widgetTransparency === null || prefs.widgetTransparency === undefined ? autoAlpha : 1 - prefs.widgetTransparency / 100;
  const sf = surfaceFor(baseCard, alpha, bg, prefs.widgetInk ?? 'auto', prefs.widgetTransparency == null);
  const bareInk = contrast(INK_LIGHT, bg) >= contrast(INK_DARK, bg) ? INK_LIGHT : INK_DARK;
  const maxY = H - dockH - (prefs.labels ? 70 : 56) * k;
  const icon = Math.min(84 * k, (innerW / cols) * (ICON_SCALE[prefs.iconSize] ?? 0.62));
  const lab = (LABEL_PX[prefs.labelSize] ?? 12) * k;
  const dockSize = 52 * k;
  const count = Math.max(1, Math.min(6, prefs.dockCount ?? 5));
  const dockRow = (
    <View style={{ flexDirection: 'row', gap: 8 * k, paddingHorizontal: prefs.dockBg === 'nenhum' ? 0 : 8 * k, paddingVertical: 6 * k }}>
      {Array.from({ length: count + 1 }).map((_, i) => (
        <View key={i} style={{ width: dockSize, height: dockSize, borderRadius: dockSize / 2, backgroundColor: i === count ? (bareInk === INK_LIGHT ? INK_LIGHT : INK_DARK) : sf.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sf.line }} />
      ))}
    </View>
  );
  return (
    <View accessible accessibilityLabel={tLauncher('personalise.pre_visualizacao_ecra_inicial')} style={{ width: W, height: H, borderRadius: 22 * k + 8, backgroundColor: bg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: pal.line }}>
      <View style={{ position: 'absolute', left: margin, top: top - 18 * k, flexDirection: 'row', gap: 4 * k }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 6 * k, height: 6 * k, borderRadius: 3 * k, backgroundColor: i === 2 ? accent : bareInk }} />)}
      </View>
      {boxes.map((b) => {
        const y = top + b.y * (cellH + gap);
        const h = b.h * cellH + (b.h - 1) * gap;
        if (y + h > maxY) return null;
        const w = b.w * cell + (b.w - 1) * gap;
        const transparent = b.bg === 'transparente';
        const ink = transparent ? bareInk : sf.ink;
        return (
          <View key={b.id} style={{ position: 'absolute', left: margin + b.x * (cell + gap), top: y, width: w, height: h, borderRadius: radius, backgroundColor: transparent ? 'transparent' : b.bg === 'invertido' ? ink : sf.card, padding: 8 * k, gap: 4 * k }}>
            <View style={{ width: Math.min(w * 0.6, 60 * k), height: 5 * k, borderRadius: 3 * k, backgroundColor: b.bg === 'invertido' ? sf.card : ink }} />
            <View style={{ width: Math.min(w * 0.4, 40 * k), height: 4 * k, borderRadius: 2 * k, backgroundColor: b.bg === 'invertido' ? sf.card : ink, opacity: 0.55 }} />
            <View style={{ position: 'absolute', right: 8 * k, bottom: 8 * k, width: 5 * k, height: 5 * k, borderRadius: 3 * k, backgroundColor: accent }} />
          </View>
        );
      })}
      <View style={{ position: 'absolute', left: margin, right: margin, bottom: dockH + 4 * k, flexDirection: 'row', justifyContent: 'space-between' }}>
        {Array.from({ length: cols }).map((_, i) => (
          <View key={i} style={{ width: innerW / cols, alignItems: 'center', gap: 4 * k }}>
            <View style={{ width: icon, height: icon, borderRadius: icon / 2, backgroundColor: sf.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sf.line }} />
            {prefs.labels && <View style={{ width: Math.min(innerW / cols - 6 * k, lab * 3), height: Math.max(2, lab * 0.4), borderRadius: 2, backgroundColor: bareInk, opacity: 0.8 }} />}
          </View>
        ))}
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 14 * k, alignItems: 'center' }}>
        {prefs.dockBg === 'nenhum' ? dockRow : <View style={{ borderRadius: 40 * k, backgroundColor: prefs.dockBg === 'vidro' ? over('rgba(255,255,255,0.18)', bg) : sf.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sf.line }}>{dockRow}</View>}
      </View>
    </View>
  );
}

/** Miniatura de um ambiente guardado. */
function ProfileThumb({ setup, width }: { setup: Setup; width: number }) {
  const { theme } = useTheme();
  const mode = setup.theme === 'light' ? 'light' : setup.theme === 'dark' ? 'dark' : theme.mode;
  const accent = setup.accent && setup.accent in ACCENTS ? ACCENTS[setup.accent as AccentName] : theme.accent;
  const prefs: LauncherPrefs = { ...DEFAULT_PREFS, ...(setup.prefs ?? {}) };
  return <MiniHome width={width} mode={mode} accent={accent} prefs={prefs} page={setup.pages?.[0] ?? []} wall={setup.wall ?? null} />;
}

/** Pré-visualização ao vivo, com as preferências actuais. */
export function LiveHomePreview({ width = 180 }: { width?: number }) {
  const { theme } = useTheme();
  const prefs = usePrefs();
  const pages = usePages();
  const wall = useWall();
  return <MiniHome width={width} mode={theme.mode} accent={theme.accent} prefs={prefs} page={pages[0] ?? []} wall={Platform.OS === 'android' ? wall : null} />;
}

// ---- ambientes

const describeSetup = (s: Setup) => {
  const mode = s.theme === 'dark' ? tLauncher('personalise.escuro') : s.theme === 'light' ? tLauncher('personalise.claro') : tLauncher('personalise.modo_automatico');
  const pages = s.pages?.length ?? 0;
  const widgets = s.pages?.reduce((n, p) => n + p.length, 0) ?? 0;
  return tLauncher('personalise.widgets', { mode, v: accentName(s.accent ?? 'vermelho').toLowerCase(), pages, v2: pages === 1 ? tLauncher('personalise.pagina') : tLauncher('personalise.paginas'), widgets });
};
const PRESETS: { name: string; auto: AutoRule }[] = [
  { name: 'Trabalho', auto: { from: 9, to: 18, days: 'uteis' } },
  { name: 'Noite', auto: { from: 22, to: 7, days: 'todos' } },
  { name: 'Fim de semana', auto: { from: 8, to: 22, days: 'fim' } },
];
const fmtHour = (h: number) => `${Math.floor(h)}h${h % 1 ? '30' : ''}`;
const skippedText = (s: string[]) => (s.length ? tLauncher('personalise.nao_foi_possivel_aplicar', { v: s.map((x) => (x === 'fundo' ? tLauncher('personalise.imagem_fundo_ja_nao') : x === 'bloqueio' ? tLauncher('personalise.fundo_bloqueio') : x)).join(' e ') }) : '');

function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  const { theme } = useTheme();
  const btn = (txt: string, on: () => void, a11y: string) => (
    <Pressable onPress={() => { tap('select'); on(); }} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <T size={20} weight="600">{txt}</T>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
      <T size={14} muted style={{ flex: 1 }}>{label}</T>
      {btn('-', onMinus, tLauncher('personalise.diminuir', { label: label.toLowerCase() }))}
      <T size={16} weight="600" style={{ minWidth: 56, textAlign: 'center' }} accessibilityLiveRegion="polite">{value}</T>
      {btn('+', onPlus, tLauncher('personalise.aumentar', { label: label.toLowerCase() }))}
    </View>
  );
}

function ProfileEditor({ profile, onClose, onMsg }: { profile: Profile | null; onClose: () => void; onMsg: (m: string) => void }) {
  const [name, setName] = useState(profile?.name ?? '');
  useEffect(() => { setName(profile?.name ?? ''); }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!profile) return null;
  const a = profile.auto;
  const setAuto = (next: AutoRule | null) => setProfileAuto(profile.id, next);
  const shift = (field: 'from' | 'to', d: number) => a && setAuto({ ...a, [field]: (a[field] + d + 24) % 24 });
  return (
    <Sheet visible onClose={() => { if (name.trim() && name.trim() !== profile.name) renameProfile(profile.id, name); onClose(); }} style={{ paddingHorizontal: 24 }} maxWidth={620}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Dot size={24}>{profile.name}</Dot>
        <Field label={tLauncher('personalise.nome')} value={name} onChangeText={setName} onEndEditing={() => renameProfile(profile.id, name)} returnKeyType="done" maxLength={30} />
        <Button kind="ghost" label={tLauncher('personalise.guardar_configuracao_actual_neste')} onPress={async () => { await updateProfileSetup(profile.id); onMsg(tLauncher('personalise.ambiente_ficou_configuracao_actual', { profileName: profile.name })); }} />
        <SectionTitle>{tLauncher('personalise.mudanca_automatica')}</SectionTitle>
        <Chips>
          <Chip label={tLauncher('personalise.so_mao')} active={!a} onPress={() => setAuto(null)} />
          <Chip label={tLauncher('personalise.pela_hora_dia')} active={!!a} onPress={() => setAuto(a ?? { from: 9, to: 18, days: 'todos' })} />
        </Chips>
        {a && (
          <>
            <Stepper label={tLauncher('personalise.comeca')} value={fmtHour(a.from)} onMinus={() => shift('from', -1)} onPlus={() => shift('from', 1)} />
            <Stepper label={tLauncher('personalise.acaba')} value={fmtHour(a.to)} onMinus={() => shift('to', -1)} onPlus={() => shift('to', 1)} />
            <Chips>
              {([['todos', tLauncher('personalise.todos_dias')], ['uteis', tLauncher('personalise.dias_uteis')], ['fim', tLauncher('personalise.fim_semana')]] as [AutoDays, string][]).map(([id, l]) => <Chip key={id} label={l} active={a.days === id} onPress={() => setAuto({ ...a, days: id })} />)}
            </Chips>
            {a.from === a.to && <T size={13} muted>{tLauncher('personalise.hora_comeco_fim_sao')}</T>}
            <T size={13} muted>{tLauncher('personalise.nothing_verifica_hora_ao')}</T>
          </>
        )}
        <SectionTitle>{tLauncher('personalise.mais')}</SectionTitle>
        <Card>
          <Row title={tLauncher('personalise.duplicar')} subtitle={tLauncher('personalise.cria_copia_alterar_vontade')} onPress={async () => { const c = await duplicateProfile(profile.id); if (c) onMsg(tLauncher('personalise.criado', { cName: c.name })); onClose(); }} />
          <Row title={tLauncher('personalise.apagar_este_ambiente')} subtitle={tLauncher('personalise.configuracao_uso_nao_muda')} onPress={() => Alert.alert(tLauncher('personalise.apagar_3', { profileName: profile.name }), tLauncher('personalise.ambiente_sai_lista_configuracao'), [
            { text: tLauncher('personalise.cancelar'), style: 'cancel' },
            { text: tLauncher('personalise.apagar_2'), style: 'destructive', onPress: async () => { await deleteProfile(profile.id); onMsg(tLauncher('personalise.foi_apagado', { profileName: profile.name })); onClose(); } },
          ])} />
        </Card>
      </ScrollView>
    </Sheet>
  );
}

export function AmbientesSection() {
  const { theme } = useTheme();
  const { list, active } = useProfiles();
  const [naming, setNaming] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const editProfile = list.find((p) => p.id === editing) ?? null;
  const create = async (name: string, auto?: AutoRule) => {
    const p = await createProfile(name);
    if (auto) await setProfileAuto(p.id, auto);
    setNaming(null);
    setMsg(tLauncher('personalise.ambiente_guardado_configuracao_actual', { pName: p.name }));
  };
  const use = async (p: Profile) => {
    if (busy) return;
    setBusy(p.id);
    const r = await switchProfile(p.id);
    setBusy(null);
    setMsg(r.ok ? tLauncher('personalise.usar_2', { pName: p.name }) : tLauncher('personalise.usar_3', { pName: p.name, v: skippedText(r.skipped) }));
  };
  return (
    <>
      <SectionTitle>{tLauncher('personalise.ambientes')}</SectionTitle>
      <T size={14} muted>{tLauncher('personalise.ambiente_guarda_configuracao_inteira')}</T>
      {list.length > 0 ? (
        <Card>
          {list.map((p) => (
            <Row key={p.id} title={p.name} subtitle={`${describeSetup(p.setup)}. ${describeAuto(p.auto)}.`}
              left={<ProfileThumb setup={p.setup} width={40} />}
              right={p.id === active
                ? <T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('personalise.activo')}</T>
                : <T size={14} weight="600">{busy === p.id ? tLauncher('personalise.mudar') : tLauncher('personalise.usar')}</T>}
              onPress={() => use(p)} onLongPress={() => setEditing(p.id)} />
          ))}
        </Card>
      ) : <T size={14} muted>{tLauncher('personalise.ainda_nao_ha_ambientes')}</T>}
      {list.length > 0 && <T size={13} muted>{tLauncher('personalise.toque_usar_toque_sem')}</T>}
      {naming === null ? (
        <Button kind="accent" label={tLauncher('personalise.guardar_configuracao_actual_como')} onPress={() => setNaming('')} />
      ) : (
        <View style={{ gap: 10 }}>
          <Field label={tLauncher('personalise.nome_ambiente')} value={naming} onChangeText={setNaming} placeholder={tLauncher('personalise.exemplo_trabalho')} autoFocus maxLength={30} returnKeyType="done" onSubmitEditing={() => naming.trim() && create(naming)} />
          <Chips>{PRESETS.map((x) => <Chip key={x.name} label={`${x.name}, ${describeAuto(x.auto).toLowerCase()}`} onPress={() => create(x.name, x.auto)} />)}</Chips>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="accent" label={tLauncher('personalise.guardar')} disabled={!naming.trim()} onPress={() => create(naming)} style={{ flex: 1 }} />
            <Button kind="ghost" label={tLauncher('personalise.cancelar')} onPress={() => setNaming(null)} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      {msg && <T size={13} muted accessibilityLiveRegion="polite">{msg}</T>}
      <ProfileEditor profile={editProfile} onClose={() => setEditing(null)} onMsg={setMsg} />
    </>
  );
}

// ---- contraste dos widgets

export function ContrastSection() {
  const { theme } = useTheme();
  const prefs = usePrefs();
  const wall = useWall();
  const ink: InkPref = prefs.widgetInk ?? 'auto';
  const patch = wall.enabled ? wallTheme(theme, wall) : null;
  const under = wall.enabled ? underColor(wall, '#333333') : theme.solid;
  const card = patch?.card ?? theme.card;
  const [r, g, bl, al] = parseColor(card);
  const hex = '#' + [r, g, bl].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const sf = surfaceFor(hex, prefs.widgetTransparency == null ? al : 1 - prefs.widgetTransparency / 100, under, ink, prefs.widgetTransparency == null);
  const ratio = Math.round(sf.ratio * 10) / 10;
  return (
    <>
      <SectionTitle>{tLauncher('personalise.texto_widgets')}</SectionTitle>
      <T size={14} muted>{tLauncher('personalise.automatico_escolhe_texto_claro')}</T>
      <Chips>
        {([['auto', tLauncher('personalise.automatico')], ['claro', tLauncher('personalise.sempre_claro')], ['escuro', tLauncher('personalise.sempre_escuro')]] as [InkPref, string][]).map(([v, l]) => <Chip key={v} label={l} active={ink === v} onPress={() => setPrefs({ widgetInk: v })} />)}
      </Chips>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 64, height: 40, borderRadius: 14, backgroundColor: under, justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: 52, height: 28, borderRadius: 10, backgroundColor: sf.card, alignItems: 'center', justifyContent: 'center' }}>
            <T size={12} weight="700" style={{ color: sf.ink }}>Aa</T>
          </View>
        </View>
        <T size={13} muted style={{ flex: 1 }}>{tLauncher('personalise.contraste_actual_1', { v: String(ratio).replace('.', ','), v2: sf.ratio >= MIN_CONTRAST ? tLauncher('personalise.cumpre_minimo_texto_pequeno') : tLauncher('personalise.abaixo_minimo_escolha_automatico') })}</T>
      </View>
      <T size={12} muted>{tLauncher('personalise.so_widget_toque_sem')}</T>
    </>
  );
}

// ---- qualidade das animações

const QUALITIES = (): [MotionQuality, string, string][] => ([
  ['auto', tLauncher('personalise.automatica'), tLauncher('personalise.decide_pela_opcao_menos')],
  ['completa', tLauncher('personalise.completa'), tLauncher('personalise.todas_animacoes_abrir_apps')],
  ['reduzida', tLauncher('personalise.reduzida'), tLauncher('personalise.sem_movimento_decorativo_passagens')],
  ['desligada', tLauncher('personalise.desligada'), tLauncher('personalise.nada_anima_tudo_aparece')],
]);
const LEVEL_NAMES = { completa: 'Completa', reduzida: 'Reduzida', desligada: 'Desligada' } as const;

export function MotionSection() {
  const [q, setQ] = useState<MotionQuality>(getMotionQuality());
  const level = useMotionQuality();
  const info = QUALITIES().find((x) => x[0] === q);
  return (
    <>
      <SectionTitle>{tLauncher('personalise.qualidade_animacoes')}</SectionTitle>
      <Chips>{QUALITIES().map(([v, l]) => <Chip key={v} label={l} active={q === v} onPress={() => { setQ(v); setMotionQuality(v); }} />)}</Chips>
      {info && <T size={13} muted>{info[2]}</T>}
      {q === 'auto' && <T size={13} muted accessibilityLiveRegion="polite">{tLauncher('personalise.neste_momento', { v: LEVEL_NAMES[level], v2: motionAutoReason() })}</T>}
    </>
  );
}

// ---- exportar e importar

const fmtDate = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : formatDate(d, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};
const fileDate = (name: string) => {
  const m = name.match(/(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})/);
  return m ? tLauncher('personalise.copia', { v: Number(m[3]), v2: Number(m[2]), v3: m[1], v4: m[4], v5: m[5] }) : name;
};

export function ConfigSection() {
  const { theme } = useTheme();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<Parsed | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [undo, setUndo] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<string | null>(pendingConfig());
  const refresh = () => { listConfigFiles().then(setFiles).catch(() => setFiles([])); undoInfo().then((u) => setUndo(u ? u.at : null)).catch(() => {}); };
  useEffect(() => { refresh(); return onPendingConfig(setIncoming); }, []);
  const check = async (body: string) => {
    setMsg(null);
    try {
      const p = await parseConfig(body);
      setPreview(p);
      if (!p.changes.length) setMsg(tLauncher('personalise.configuracao_ficheiro_igual_tem'));
    } catch (e) { setPreview(null); setMsg(e instanceof Error ? e.message : tLauncher('personalise.nao_foi_possivel_ler')); }
  };
  const apply = async () => {
    if (!preview) return;
    try {
      await importConfig(preview);
      setMsg(tLauncher('personalise.configuracao_importada_apps_nao', { changesLength: preview.changes.length, v: preview.changes.length === 1 ? tLauncher('personalise.mudanca') : tLauncher('personalise.mudancas') }));
      setPreview(null); setText(''); clearPendingConfig(); refresh();
    } catch { setMsg(tLauncher('personalise.importacao_falhou_meio_use')); refresh(); }
  };
  return (
    <>
      <SectionTitle>{tLauncher('personalise.exportar_configuracao')}</SectionTitle>
      <T size={14} muted>{tLauncher('personalise.ficheiro_json_preferencias_ambientes')}</T>
      <View style={{ gap: 4 }}>
        {INCLUDED.map((x) => (
          <View key={x} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: theme.accent }} />
            <T size={14}>{x}</T>
          </View>
        ))}
      </View>
      <T size={13} muted>{EXCLUDED()}</T>
      <Button kind="accent" label={tLauncher('personalise.partilhar_ficheiro')} onPress={() => shareConfig().catch(() => setMsg(tLauncher('personalise.nao_foi_possivel_partilhar')))} />
      <Button kind="ghost" label={tLauncher('personalise.guardar_telefone')} onPress={async () => { try { const n = await saveConfigFile(); setMsg(tLauncher('personalise.guardado_como_pasta_documentos', { n })); refresh(); } catch { setMsg(tLauncher('personalise.nao_foi_possivel_guardar')); } }} />

      {incoming && (
        <Card>
          <T weight="600">{tLauncher('personalise.recebeu_ficheiro_configuracao')}</T>
          <T size={13} muted style={{ marginTop: 4 }}>{tLauncher('personalise.veja_muda_antes_aplicar')}</T>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Button kind="accent" label={tLauncher('personalise.ver_muda')} style={{ flex: 1 }} onPress={async () => { try { await check(await readUri(incoming)); } catch { setMsg(tLauncher('personalise.nao_foi_possivel_abrir')); } }} />
            <Button kind="ghost" label={tLauncher('personalise.ignorar')} style={{ flex: 1 }} onPress={() => clearPendingConfig()} />
          </View>
        </Card>
      )}

      {files.length > 0 && (
        <>
          <SectionTitle>{tLauncher('personalise.copias_guardadas_telefone')}</SectionTitle>
          <Card>
            {files.map((f) => (
              <Row key={f} title={fileDate(f)} subtitle={tLauncher('personalise.toque_ver_muda')}
                right={<Pressable onPress={() => Alert.alert(tLauncher('personalise.apagar_esta_copia'), fileDate(f), [{ text: tLauncher('personalise.cancelar'), style: 'cancel' }, { text: tLauncher('personalise.apagar_2'), style: 'destructive', onPress: async () => { await deleteConfigFile(f).catch(() => {}); refresh(); } }])} accessibilityRole="button" accessibilityLabel={tLauncher('personalise.apagar', { v: fileDate(f) })} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <T size={14} weight="600" style={{ color: theme.accent }}>{tLauncher('personalise.apagar_2')}</T>
                </Pressable>}
                onPress={async () => { try { await check(await readConfigFile(f)); } catch { setMsg(tLauncher('personalise.nao_foi_possivel_ler_2')); } }} />
            ))}
          </Card>
        </>
      )}

      <SectionTitle>{tLauncher('personalise.importar')}</SectionTitle>
      <T size={14} muted>{tLauncher('personalise.cole_conteudo_ficheiro_configuracao')}</T>
      <Field value={text} onChangeText={(t) => { setText(t); setPreview(null); }} placeholder={tLauncher('personalise.cole_aqui_conteudo_ficheiro')} multiline style={{ minHeight: 90 }} />
      <Button kind="ghost" label={tLauncher('personalise.ver_muda')} disabled={!text.trim()} onPress={() => check(text)} />

      {preview && preview.changes.length > 0 && (
        <>
          <SectionTitle>{tLauncher('personalise.muda')}</SectionTitle>
          {!!preview.at && <T size={13} muted>{tLauncher('personalise.ficheiro_criado', { v: fmtDate(preview.at) })}</T>}
          <Card>
            {preview.changes.map((c) => <Row key={c.key} title={c.label} subtitle={tLauncher('personalise.agora_depois', { from: c.from, to: c.to })} />)}
          </Card>
          {preview.ignored > 0 && <T size={13} muted>{tLauncher('personalise.nao_sao_preferencias_ou', { ignored: preview.ignored, v: preview.ignored === 1 ? tLauncher('personalise.entrada_ficou_fora') : tLauncher('personalise.entradas_ficaram_fora') })}</T>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="accent" label={tLauncher('personalise.aplicar')} style={{ flex: 1 }} onPress={apply} />
            <Button kind="ghost" label={tLauncher('personalise.cancelar')} style={{ flex: 1 }} onPress={() => setPreview(null)} />
          </View>
        </>
      )}

      {undo && (
        <>
          <SectionTitle>{tLauncher('personalise.desfazer')}</SectionTitle>
          <Row title={tLauncher('personalise.desfazer_importacao')} subtitle={tLauncher('personalise.volta_configuracao_antes_importacao', { v: fmtDate(undo) })}
            onPress={async () => { const ok = await undoImport(); setMsg(ok ? tLauncher('personalise.voltou_configuracao_antes_importacao') : tLauncher('personalise.nao_ha_importacao_desfazer')); refresh(); }} />
        </>
      )}
      {msg && <T size={13} muted accessibilityLiveRegion="polite">{msg}</T>}
    </>
  );
}


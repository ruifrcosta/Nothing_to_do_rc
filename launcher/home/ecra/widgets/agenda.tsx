import React, { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { openSetup } from '@nothing/services/setup/store';
import { useTasks } from '@nothing/app-tarefas/store';
import { useNotes, preview } from '@nothing/services/productivity/notesStore';
import { todayISO } from '@nothing/services/productivity/shared';
import { getQuoteOfDay } from '@nothing/app-motivacao/quotes';
import { openAgentPanel } from '../../../agentico/store';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { useTick, usePress } from '../base';
import { useAgenda, useIntent } from '../dados';
import { BigNum, Icon, Invite, Label, Matrix, matrixWidth, Tap } from '../primitivos';
import { tLauncher } from '../../../i18n';
import { formatDate, formatTime } from '@nothing/core/i18n';

/*
 * Agenda e produtividade: próximo evento com contagem decrescente, tarefas de hoje com visto, nota fixada,
 * intenção do dia, citação da Motivação e contagem até uma data escolhida.
 */

const hm = (t: number) => formatTime(new Date(t));
const step = (tool: string, label: string, args: Record<string, unknown> = {}) => { tap('light'); openAgentPanel({ kind: 'passo', tool, args, label }); };

/** Texto curto do tempo que falta: 45 min, 2 h 10, amanhã, 3 dias. */
export function countdownText(ms: number): { big: string; unit: string } {
  if (ms <= 0) return { big: 'agora', unit: '' };
  const m = Math.round(ms / 60000);
  if (m < 60) return { big: String(m), unit: 'min' };
  const h = Math.floor(m / 60);
  if (h < 24) return { big: `${h}:${String(m % 60).padStart(2, '0')}`, unit: 'h' };
  const d = Math.round(h / 24);
  return { big: String(d), unit: d === 1 ? 'dia' : 'dias' };
}

const AgendaContagem = memo(function AgendaContagem({ w, h, width, height, theme }: WProps) {
  const ag = useAgenda();
  const now = useTick(60000).getTime();
  const { go } = useNav();
  const st = ag.value;
  if (!st) return <View style={{ flex: 1 }} />;
  if (st.status === 'denied') return <Invite title={tLauncher('w_agenda.ligar_calendario')} hint={tLauncher('w_agenda.autorize_calendario_ver_proximo')} icon="alarme" compact={w < 2} onPress={() => { if (!openSetup('calendario')) go('calendar'); }} />;
  const timed = st.events.filter((e) => !e.allDay);
  const next = timed.find((e) => e.end > now) ?? st.events[0];
  if (!next) return <Invite title={tLauncher('w_agenda.agenda_livre')} hint={tLauncher('w_agenda.sem_eventos_nos_proximos')} icon="estrela" compact={w < 2} onPress={() => go('calendar')} />;
  const live = next.start <= now && next.end > now;
  const cd = countdownText(next.start - now);
  const when = live ? tLauncher('w_agenda.decorrer_ate', { v: hm(next.end) }) : next.allDay ? tLauncher('w_agenda.todo_dia') : `${new Date(next.start).toDateString() === new Date(now).toDateString() ? tLauncher('w_agenda.hoje') : formatDate(new Date(next.start), { weekday: 'long' })}, ${hm(next.start)}`;
  const others = st.events.filter((e) => e !== next).slice(0, Math.max(0, h * 2 - 2));
  if (w < 2) {
    return (
      <Tap onPress={() => go('calendar')} label={`${next.title}, ${when}`} style={{ alignItems: 'center', justifyContent: 'center', padding: 8 }}>
        <BigNum value={live ? '•' : cd.big} size={Math.min(width * 0.36, 30)} color={live ? theme.accent : undefined} />
        <T size={10} muted numberOfLines={1}>{live ? 'agora' : cd.unit}</T>
      </Tap>
    );
  }
  return (
    <Tap onPress={() => go('calendar')} label={`${next.title}, ${when}`} style={{ padding: 16, gap: 8, justifyContent: h >= 2 ? 'flex-start' : 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ minWidth: 64, alignItems: 'flex-start' }}>
          {live ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: theme.accent }} /> : <BigNum value={cd.big} unit={cd.unit} size={Math.min(30, height * (h >= 2 ? 0.16 : 0.42))} />}
        </View>
        <View style={{ flex: 1 }}>
          <T size={15} weight="600" numberOfLines={h >= 2 ? 2 : 1}>{next.title}</T>
          <T size={12} muted numberOfLines={1}>{next.location ? `${when}, ${next.location}` : when}</T>
        </View>
      </View>
      {h >= 2 && others.map((e, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
          <T size={12} muted style={{ width: 64 }} numberOfLines={1}>{e.allDay ? tLauncher('w_agenda.dia') : hm(e.start)}</T>
          <T size={13} numberOfLines={1} style={{ flex: 1 }}>{e.title}</T>
        </View>
      ))}
    </Tap>
  );
});

const TarefasHoje = memo(function TarefasHoje({ w, h, theme }: WProps) {
  const ts = useTasks();
  const { go } = useNav();
  const press = usePress();
  const today = todayISO();
  const list = useMemo(() => (ts.tasks ?? []).filter((t) => !t.done && !!t.due && t.due <= today)
    .sort((a, b) => b.priority - a.priority || (a.time ?? '99').localeCompare(b.time ?? '99')), [ts.tasks, today]);
  const doneToday = (ts.tasks ?? []).filter((t) => t.done && t.doneAt && new Date(t.doneAt).toDateString() === new Date().toDateString()).length;
  if (!ts.ready) return <View style={{ flex: 1 }} />;
  if (!list.length) return <Invite title={doneToday ? tLauncher('w_agenda.feitas_hoje', { doneToday }) : tLauncher('w_agenda.nada_hoje')} hint={tLauncher('w_agenda.toque_criar_tarefa')} icon="check" compact={w < 2} onPress={() => go('tasks', 'editar', {})} />;
  if (w < 2) {
    return <Tap onPress={() => go('tasks')} label={tLauncher('w_agenda.tarefas_hoje', { listLength: list.length })} style={{ alignItems: 'center', justifyContent: 'center' }}><BigNum value={String(list.length)} size={30} /><T size={10} muted>tarefas</T></Tap>;
  }
  const rows = Math.max(1, h * 2 - 1);
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('tasks')} accessibilityRole="button" accessibilityLabel={tLauncher('w_agenda.abrir_tarefas')} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label accent>{tLauncher('w_agenda.hoje')}</Label>
        <T size={12} muted>{tLauncher('w_agenda.fazer', { listLength: list.length, v: doneToday ? tLauncher('w_agenda.feitas', { doneToday }) : '' })}</T>
      </Pressable>
      {list.slice(0, rows).map((t) => (
        <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 }}>
          <Pressable onPress={() => step('tarefas.tarefa.concluir', tLauncher('w_agenda.concluir_2', { title: t.title.slice(0, 40) }), { id: t.id, titulo: t.title })} {...press} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={tLauncher('w_agenda.concluir', { tTitle: t.title })} hitSlop={8}
            style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: t.priority >= 3 ? theme.accent : theme.ink, alignItems: 'center', justifyContent: 'center' }} />
          <Pressable onPress={() => go('tasks', 'editar', { id: t.id })} {...press} accessibilityRole="button" style={{ flex: 1 }}>
            <T size={14} numberOfLines={1}>{t.title}</T>
            {t.time ? <T size={11} muted>{t.time}</T> : null}
          </Pressable>
        </View>
      ))}
      {list.length > rows && <T size={12} muted>{tLauncher('w_agenda.mais', { v: list.length - rows })}</T>}
    </View>
  );
});

const NotaFixada = memo(function NotaFixada({ w, h, theme }: WProps) {
  const ns = useNotes();
  const { go } = useNav();
  const note = useMemo(() => [...(ns.notes ?? [])].filter((n) => n.pinned).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null, [ns.notes]);
  if (!ns.ready) return <View style={{ flex: 1 }} />;
  if (!note) return <Invite title={tLauncher('w_agenda.fixe_nota')} hint={tLauncher('w_agenda.notas_fixadas_aparecem_aqui')} icon="nota" compact={w < 2} onPress={() => go('notes')} />;
  const tone = note.color === 'accent' ? theme.accent : note.color === 'ink' ? theme.ink : theme.line;
  return (
    <Tap onPress={() => go('notes', 'ver', { id: note.id })} label={tLauncher('w_agenda.nota_fixada', { v: note.title || preview(note.body) })} style={{ padding: 16, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 4, height: 14, borderRadius: 2, backgroundColor: tone }} /><Label>{tLauncher('w_agenda.nota')}</Label></View>
      {!!note.title && <T size={15} weight="600" numberOfLines={w >= 2 ? 2 : 1}>{note.title}</T>}
      <T size={13} muted={!!note.title} numberOfLines={Math.max(1, h * 3 - (note.title ? 2 : 0))} style={{ lineHeight: 18 }}>{note.body.trim() || preview(note.body)}</T>
    </Tap>
  );
});

const Intencao = memo(function Intencao({ w, h, theme }: WProps) {
  const it = useIntent();
  const { go } = useNav();
  if (it.value === undefined) return <View style={{ flex: 1 }} />;
  if (!it.value) return <Invite title={tLauncher('w_agenda.intencao_dia')} hint={tLauncher('w_agenda.frase_guiar_dia_toque')} icon="estrela" compact={w < 2} onPress={() => go('motivation')} />;
  return (
    <Tap onPress={() => go('motivation')} label={tLauncher('w_agenda.intencao_hoje', { text: it.value.text })} style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: theme.accent, backgroundColor: it.value.done ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {it.value.done && <Icon name="check" size={12} color={theme.accentInk} />}
      </View>
      <View style={{ flex: 1 }}>
        <Label>{tLauncher('w_agenda.intencao')}</Label>
        <T size={h >= 2 ? 17 : 15} weight="600" numberOfLines={h >= 2 ? 3 : 1} style={{ textDecorationLine: it.value.done ? 'line-through' : 'none' }}>{it.value.text}</T>
      </View>
    </Tap>
  );
});

const Citacao = memo(function Citacao({ w, h, theme }: WProps) {
  const { go } = useNav();
  const q = getQuoteOfDay();
  const size = h >= 3 ? 22 : h >= 2 ? (w >= 4 ? 19 : 16) : 14;
  return (
    <Tap onPress={() => go('motivation')} label={`${q.text}. ${q.author}`} style={{ padding: 16, justifyContent: 'space-between' }}>
      {h >= 2 && <Dot size={36} color={theme.accent} style={{ lineHeight: 30 }}>“</Dot>}
      <T size={size} numberOfLines={Math.max(2, h * 3)} style={{ lineHeight: size * 1.35 }}>{q.text}</T>
      <T size={12} muted numberOfLines={1}>{q.author}{q.category ? `, ${q.category.toLowerCase()}` : ''}</T>
    </Tap>
  );
});

/** Dias inteiros até uma data no formato AAAA-MM-DD, contados à meia-noite local. */
export function daysUntil(iso: string, now: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const d = new Date(now);
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((target - today) / 86400000);
}

const Contagem = memo(function Contagem({ w, h, width, height, theme, opts }: WProps) {
  const now = useTick(3600000).getTime();
  const date = typeof opts.date === 'string' ? opts.date : '';
  const title = typeof opts.title === 'string' && opts.title.trim() ? opts.title.trim() : tLauncher('w_agenda.data_escolhida');
  const n = date ? daysUntil(date, now) : null;
  if (n === null) return <Invite title={tLauncher('w_agenda.contagem_decrescente')} hint={tLauncher('w_agenda.escolha_data_nas_definicoes')} icon="ampulheta" compact={w < 2} />;
  const text = String(Math.abs(n));
  const dot = Math.max(2, Math.min((width - 32) / (matrixWidth(text, 1) * 1.05), (height * (h >= 2 ? 0.45 : 0.55)) / 9.5));
  return (
    <View accessible accessibilityLabel={n === 0 ? tLauncher('w_agenda.hoje_2', { title }) : n > 0 ? tLauncher('w_agenda.faltam_dias', { n, title }) : tLauncher('w_agenda.foi_ha_dias', { title, v: -n })} style={{ flex: 1, padding: 16, justifyContent: 'space-between', alignItems: w >= 2 ? 'flex-start' : 'center' }}>
      {w >= 2 && <Label accent>{n > 0 ? tLauncher('w_agenda.faltam') : n === 0 ? tLauncher('w_agenda.hoje_3') : tLauncher('w_agenda.passaram')}</Label>}
      {n === 0 ? <Dot size={Math.min(32, height * 0.3) * Math.min(1, 4 / tLauncher('w_agenda.hoje').length)} color={theme.accent}>{tLauncher('w_agenda.hoje')}</Dot> : <Matrix text={text} dot={dot} accentColon />}
      <T size={12} muted numberOfLines={2} style={{ textAlign: w >= 2 ? 'left' : 'center' }}>{n === 0 ? title : `${n === 1 || n === -1 ? 'dia' : 'dias'}, ${title}`}</T>
    </View>
  );
});

export function registerAgenda() {
  registerWidget({ type: 'agenda-contagem', get label() { return tLauncher('w_agenda.proximo_evento'); }, family: 'agenda', sizes: ['1x1', '2x1', '4x1', '2x2', '4x2'], defaultSize: '4x1', render: AgendaContagem, heavy: true, get description() { return tLauncher('w_agenda.contagem_decrescente_ate_ao'); }, keywords: [tLauncher('w_agenda.calendario'), tLauncher('w_agenda.reuniao')], apps: ['calendar'] });
  registerWidget({ type: 'tarefas-hoje', get label() { return tLauncher('w_agenda.tarefas_hoje_2'); }, family: 'agenda', sizes: ['1x1', '2x2', '4x2', '4x3'], defaultSize: '4x2', render: TarefasHoje, get description() { return tLauncher('w_agenda.tarefas_hoje_atraso_toque'); }, keywords: ['afazeres', 'lista'], apps: ['tasks'] });
  registerWidget({ type: 'nota-fixada', get label() { return tLauncher('w_agenda.nota_fixada_2'); }, family: 'agenda', sizes: ['2x1', '2x2', '4x2', '4x3'], defaultSize: '2x2', render: NotaFixada, get description() { return tLauncher('w_agenda.nota_fixada_mais_recente'); }, keywords: ['apontamento'], apps: ['notes'] });
  registerWidget({ type: 'intencao', get label() { return tLauncher('w_agenda.intencao_dia'); }, family: 'agenda', sizes: ['2x1', '4x1', '4x2'], defaultSize: '4x1', render: Intencao, get description() { return tLauncher('w_agenda.frase_escolheu_hoje_motivacao'); }, keywords: ['objectivo', tLauncher('w_agenda.motivacao')], apps: ['motivation'] });
  registerWidget({ type: 'citacao', get label() { return tLauncher('w_agenda.citacao_motivacao'); }, family: 'leitura', sizes: ['2x1', '4x1', '2x2', '4x2', '4x3'], defaultSize: '4x2', render: Citacao, get description() { return tLauncher('w_agenda.citacao_dia_categoria_escolheu'); }, keywords: ['frase', 'pensamento'], apps: ['motivation'] });
  registerWidget({
    type: 'contagem', get label() { return tLauncher('w_agenda.contagem_decrescente'); }, family: 'agenda', sizes: ['1x1', '2x1', '2x2', '4x2'], defaultSize: '2x2', render: Contagem, description: tLauncher('w_agenda.dias_ate_data_importante'), keywords: [tLauncher('w_agenda.aniversario'), 'viagem', 'data'],
    settings: [
      { key: 'title', get label() { return tLauncher('w_agenda.nome'); }, kind: 'texto', get placeholder() { return tLauncher('w_agenda.exemplo_ferias'); }, max: 40 },
      { key: 'date', get label() { return tLauncher('w_agenda.data'); }, kind: 'data', get hint() { return tLauncher('w_agenda.formato_aaaa_mm_dd'); } },
    ],
  });
}

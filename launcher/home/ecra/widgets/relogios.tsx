import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Dot, T, tap } from '@nothing/ui/componentes';
import { CITIES, cityLine, localOffset } from '@nothing/app-relogio/logic';
import { fmtLeft, timerLeft, timerPaused, timerRunning, untilText } from '@nothing/services/relogio/logic';
import { pauseTimer, resumeTimer } from '@nothing/services/relogio/clock';
import { openAgentPanel } from '../../../agentico/store';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { refreshFonte, useTick } from '../base';
import { useAlarms, useCities, useStopwatch, useTimer } from '../dados';
import { BigNum, Icon, Invite, Label, Matrix, matrixHeight, matrixWidth, Pill, Ring, Tap } from '../primitivos';
import { capitalise } from '@nothing/services/dados/format';
import { tLauncher } from '../../../i18n';
import { formatDate } from '@nothing/core/i18n';

/*
 * Relógios: matriz de pontos grande, relógio mundial, próximo alarme, temporizador e cronómetro do Relógio do
 * NOTHING. O temporizador pausa e retoma com os botões da própria pessoa (mesmo efeito que na app); iniciar um
 * novo passa pelo agente, com Desfazer.
 */

const pad = (n: number) => String(n).padStart(2, '0');

const RelogioMatriz = memo(function RelogioMatriz({ w, h, width, height, opts }: WProps) {
  const seconds = opts.seconds === true && w >= 4;
  const now = useTick(seconds ? 1000 : 60000);
  const text = `${pad(now.getHours())}:${pad(now.getMinutes())}${seconds ? `:${pad(now.getSeconds())}` : ''}`;
  const showDate = h >= 2;
  const avail = height * (showDate ? 0.62 : 0.8);
  const dot = Math.max(2, Math.min((width - 24) / matrixWidth(text, 1, 0.35), avail / matrixHeight(1, 0.35)));
  return (
    <View accessible accessibilityLabel={tLauncher('w_relogios.sao', { now: now.getHours(), now2: now.getMinutes() })} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Matrix text={text} dot={dot} accentColon dim={opts.dim !== false} />
      {showDate && <T size={13} muted style={{ letterSpacing: 0.4 }}>{capitalise(formatDate(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</T>}
    </View>
  );
});

const RelogioMundial = memo(function RelogioMundial({ w, h, theme }: WProps) {
  const ids = useCities();
  const now = useTick(60000).getTime();
  const { go } = useNav();
  const cities = useMemo(() => (ids.value ?? []).map((id) => CITIES.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c), [ids.value]);
  if (ids.value && !cities.length) return <Invite title={tLauncher('w_relogios.relogio_mundial')} hint={tLauncher('w_relogios.junte_cidades_relogio')} icon="alarme" compact={w < 2} onPress={() => go('clock')} />;
  const off = localOffset(now);
  const rows = cities.slice(0, w >= 4 ? (h >= 2 ? 4 : 2) : h >= 2 ? 3 : 1);
  if (w >= 4 && h < 2) {
    return (
      <Tap onPress={() => go('clock')} label={tLauncher('w_relogios.abrir_relogio_mundial')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', padding: 12 }}>
        {rows.map((c) => { const l = cityLine(c, now, off); return <View key={c.id} style={{ alignItems: 'center' }}><Dot size={22}>{l?.time ?? '--:--'}</Dot><T size={11} muted numberOfLines={1}>{c.name}</T></View>; })}
      </Tap>
    );
  }
  return (
    <Tap onPress={() => go('clock')} label={tLauncher('w_relogios.abrir_relogio_mundial')} style={{ padding: 16, gap: 8, justifyContent: 'center' }}>
      {w >= 2 && h >= 2 && <Label accent>{tLauncher('w_relogios.mundo')}</Label>}
      {rows.map((c, i) => {
        const l = cityLine(c, now, off);
        return (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingTop: i ? 6 : 0, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
            <View style={{ flex: 1 }}><T size={14} weight="600" numberOfLines={1}>{c.name}</T>{w >= 2 && <T size={11} muted numberOfLines={1}>{l ? `${l.day}, ${l.diff}` : tLauncher('w_relogios.fuso_desconhecido')}</T>}</View>
            <Dot size={w >= 2 ? 22 : 18}>{l?.time ?? '--:--'}</Dot>
          </View>
        );
      })}
    </Tap>
  );
});

const Alarme = memo(function Alarme({ w, h, height, theme }: WProps) {
  const al = useAlarms();
  const now = useTick(60000).getTime();
  const { go } = useNav();
  if (al.error && !al.value) return <Invite title={tLauncher('w_relogios.alarmes')} hint={tLauncher('w_relogios.alarmes_nothing_precisam_app')} icon="alarme" compact={w < 2} onPress={() => go('clock')} />;
  const nx = al.value?.next ?? null;
  if (al.value && !nx) return <Invite title={tLauncher('w_relogios.sem_alarmes_ligados')} hint={tLauncher('w_relogios.toque_criar_relogio')} icon="alarme" compact={w < 2} onPress={() => go('clock', 'alarme', {})} />;
  if (!nx) return <View style={{ flex: 1 }} />;
  const d = new Date(nx.at);
  return (
    <Tap onPress={() => go('clock')} label={tLauncher('w_relogios.proximo_alarme', { v: pad(d.getHours()), v2: pad(d.getMinutes()), v3: untilText(nx.at, now) })} style={{ padding: 16, justifyContent: 'space-between', alignItems: w >= 2 ? 'flex-start' : 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="alarme" size={16} color={theme.accent} />{w >= 2 && <Label>{tLauncher('w_relogios.proximo_alarme_2')}</Label>}</View>
      <BigNum value={`${pad(d.getHours())}:${pad(d.getMinutes())}`} size={Math.min(34, height * (h >= 2 ? 0.26 : 0.36))} />
      <T size={12} muted numberOfLines={1}>{w >= 2 ? `${untilText(nx.at, now)}${nx.label ? `, ${nx.label}` : ''}` : untilText(nx.at, now)}</T>
    </Tap>
  );
});

const Temporizador = memo(function Temporizador({ w, h, width, height, theme }: WProps) {
  const t = useTimer();
  const running = !!t.value && timerRunning(t.value);
  const now = useTick(1000, running).getTime();
  const { go } = useNav();
  if (!t.value) return t.error ? <Invite title={tLauncher('w_relogios.temporizador')} hint={tLauncher('w_relogios.precisa_app_instalada_android')} icon="ampulheta" compact={w < 2} onPress={() => go('clock')} /> : <View style={{ flex: 1 }} />;
  const tm = t.value;
  const paused = timerPaused(tm);
  if (!running && !paused) {
    return (
      <View style={{ flex: 1, padding: 12, justifyContent: 'center', gap: 8, alignItems: w >= 2 ? 'flex-start' : 'center' }}>
        {w >= 2 && <Label accent>{tLauncher('w_relogios.temporizador')}</Label>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {(w >= 2 ? [1, 5, 10, 25] : [5]).map((m) => <Pill key={m} label={`${m} min`} onPress={() => { tap('light'); openAgentPanel({ kind: 'passo', tool: 'relogio.temporizador.iniciar', args: { duracao: `${m} minutos` }, label: tLauncher('w_relogios.temporizador_minutos', { m }) }); }} />)}
        </View>
      </View>
    );
  }
  const left = timerLeft(tm, now);
  const frac = tm.totalMs ? 1 - left / tm.totalMs : 0;
  const d = Math.min(height - 16, w >= 4 ? height - 16 : width - 16);
  const toggle = async () => { tap('light'); try { if (running) await pauseTimer(); else await resumeTimer(); } catch {} refreshFonte('temporizador'); };
  return (
    <View style={{ flex: 1, flexDirection: w >= 4 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', padding: 8, gap: 12 }}>
      <Tap onPress={toggle} label={tLauncher('w_relogios.temporizador_faltam', { v: running ? tLauncher('w_relogios.pausar') : tLauncher('w_relogios.retomar'), v2: fmtLeft(left) })} style={{ flex: 0 }}>
        <Ring size={d} progress={frac} dots={36} color={theme.accent} live={running}>
          <Dot size={d * 0.2}>{fmtLeft(left)}</Dot>
          {h >= 2 && <T size={10} muted>{running ? tLauncher('w_relogios.toque_pausar') : tLauncher('w_relogios.pausa')}</T>}
        </Ring>
      </Tap>
      {w >= 4 && <View style={{ flex: 1, gap: 8 }}><Label accent>{tLauncher('w_relogios.temporizador')}</Label><T size={15} weight="600" numberOfLines={2}>{tm.label || tLauncher('w_relogios.sem_nome')}</T><Pill label={tLauncher('w_relogios.abrir_relogio')} onPress={() => go('clock')} /></View>}
    </View>
  );
});

const Cronometro = memo(function Cronometro({ w, h, height }: WProps) {
  const sw = useStopwatch();
  const s = sw.value;
  const running = !!s?.running;
  const now = useTick(1000, running).getTime();
  const { go } = useNav();
  const ms = s ? s.accumulated + (s.running ? Math.max(0, now - s.startedAt) : 0) : 0;
  const totalS = Math.floor(ms / 1000);
  const text = `${pad(Math.floor(totalS / 3600) ? Math.floor(totalS / 3600) : Math.floor(totalS / 60))}:${pad(Math.floor(totalS / 3600) ? Math.floor((totalS % 3600) / 60) : totalS % 60)}`;
  return (
    <Tap onPress={() => go('clock')} label={running ? tLauncher('w_relogios.cronometro_contar', { text }) : tLauncher('w_relogios.abrir_cronometro')} style={{ padding: 16, justifyContent: 'space-between', alignItems: w >= 2 ? 'flex-start' : 'center' }}>
      {w >= 2 && <Label accent={running}>{tLauncher('w_relogios.cronometro')}</Label>}
      <BigNum value={text} size={Math.min(36, height * (h >= 2 ? 0.28 : 0.4))} />
      <T size={12} muted numberOfLines={1}>{running ? `${s!.laps.length} voltas` : ms ? tLauncher('w_relogios.pausa_2') : tLauncher('w_relogios.parado')}</T>
    </Tap>
  );
});

export function registerRelogios() {
  registerWidget({
    type: 'relogio-matriz', get label() { return tLauncher('w_relogios.relogio_matriz'); }, family: 'relogio', sizes: ['2x1', '4x1', '4x2', '4x3'], defaultSize: '4x2', render: RelogioMatriz, bg: 'transparente', description: tLauncher('w_relogios.horas_desenhadas_pontos_como'), keywords: ['hora', 'pontos', 'digital'], apps: ['clock'],
    settings: [
      { key: 'seconds', get label() { return tLauncher('w_relogios.segundos_so_largura_toda'); }, kind: 'interruptor' },
      { key: 'dim', get label() { return tLauncher('w_relogios.pontos_apagados_visiveis'); }, kind: 'interruptor' },
    ],
  });
  registerWidget({ type: 'relogio-mundial', get label() { return tLauncher('w_relogios.relogio_mundial'); }, family: 'relogio', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '4x2', render: RelogioMundial, get description() { return tLauncher('w_relogios.cidades_escolheu_relogio'); }, keywords: ['fuso', 'cidades'], apps: ['clock'] });
  registerWidget({ type: 'alarme', get label() { return tLauncher('w_relogios.proximo_alarme_2'); }, family: 'relogio', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Alarme, get description() { return tLauncher('w_relogios.hora_proximo_alarme_quanto'); }, keywords: ['despertador'], apps: ['clock'] });
  registerWidget({ type: 'temporizador', get label() { return tLauncher('w_relogios.temporizador'); }, family: 'relogio', sizes: ['1x1', '2x1', '2x2', '4x2'], defaultSize: '2x2', render: Temporizador, get description() { return tLauncher('w_relogios.anel_tempo_falta_toque'); }, keywords: ['contagem', 'cozinha'], apps: ['clock'] });
  registerWidget({ type: 'cronometro', get label() { return tLauncher('w_relogios.cronometro'); }, family: 'relogio', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Cronometro, get description() { return tLauncher('w_relogios.cronometro_relogio_contar'); }, keywords: ['voltas', 'tempo'], apps: ['clock'] });
}

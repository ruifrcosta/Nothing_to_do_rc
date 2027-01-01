import React, { memo, useMemo } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { T } from '@nothing/ui/componentes';
import { describe } from '@nothing/services/geo/weather';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { refreshFonte, useTick } from '../base';
import { usePlace, useSky } from '../dados';
import { daysToFullMoon, dayProgress, moonPhase, sunTimes } from '../astro';
import { BigNum, Icon, Invite, Label, Tap } from '../primitivos';
import { tLauncher } from '../../../i18n';
import { formatTime } from '@nothing/core/i18n';

/*
 * Tempo e céu: tempo actual com as próximas horas (Open-Meteo, a fonte que o NOTHING já usa), nascer e pôr do
 * sol e fase da lua, calculados no telefone sem rede.
 */

const hm = (t: number) => formatTime(new Date(t));

const TempoHoras = memo(function TempoHoras({ w, h, width, height, theme }: WProps) {
  const sky = useSky();
  const { go } = useNav();
  if (!sky.value) {
    return sky.error
      ? <Invite title={tLauncher('w_ceu.tempo_indisponivel')} hint={tLauncher('w_ceu.toque_tentar_novo')} icon="sol" compact={w < 2} onPress={() => refreshFonte('tempo')} />
      : <View style={{ flex: 1, padding: 16 }}><T muted size={13}>{tLauncher('w_ceu.ler_tempo')}</T></View>;
  }
  const { now, hours, place } = sky.value;
  const t = Math.min(height * (h >= 2 ? 0.3 : 0.5), width * (w >= 2 ? 0.24 : 0.4));
  if (w < 2) return <Tap onPress={() => go('assistant')} label={`${Math.round(now.temp)} graus, ${describe(now.code)}`} style={{ alignItems: 'center', justifyContent: 'center' }}><BigNum value={`${Math.round(now.temp)}°`} size={t} /><T size={10} muted numberOfLines={1}>{describe(now.code)}</T></Tap>;
  const shown = hours.slice(0, w >= 4 ? 6 : 4);
  const temps = shown.map((x) => x.temp);
  const lo = Math.min(...temps), hi = Math.max(...temps);
  return (
    <Tap onPress={() => go('assistant')} label={tLauncher('w_ceu.graus', { v: place.approximate ? place.label : tLauncher('w_ceu.aqui'), Math: Math.round(now.temp), v2: describe(now.code) })} style={{ padding: 16, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View><Label>{place.approximate ? place.label : tLauncher('w_ceu.aqui')}</Label><BigNum value={`${Math.round(now.temp)}°`} size={t} /></View>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          <T size={13} numberOfLines={1}>{describe(now.code)}</T>
          <T size={11} muted>{tLauncher('w_ceu.max_min', { Math: Math.round(now.max), Math2: Math.round(now.min) })}</T>
        </View>
      </View>
      {h >= 2 && shown.length > 0 && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {shown.map((x, i) => {
            const y = hi > lo ? (x.temp - lo) / (hi - lo) : 0.5;
            return (
              <View key={x.t} style={{ alignItems: 'center', gap: 4, width: (width - 28) / shown.length }}>
                <T size={11} weight="600">{`${Math.round(x.temp)}°`}</T>
                <View style={{ height: 28, justifyContent: 'flex-end' }}><View style={{ width: 6, height: 6 + y * 20, borderRadius: 3, backgroundColor: i === 0 ? theme.accent : theme.ink, opacity: 0.85 }} /></View>
                <T size={10} muted>{i === 0 ? 'agora' : `${new Date(x.t).getHours()}h`}</T>
              </View>
            );
          })}
        </View>
      )}
    </Tap>
  );
});

/** Lua desenhada: disco com a parte iluminada como sombra deslocada. */
function MoonDisc({ size, fraction }: { size: number; fraction: number }) {
  const { theme } = useTheme();
  const k = Math.cos(2 * Math.PI * fraction);
  const offset = (fraction < 0.5 ? -1 : 1) * size * (1 + k) / 2;
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.ink, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: theme.card, left: offset, opacity: 0.92 }} />
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: theme.line }} />
    </View>
  );
}

const Lua = memo(function Lua({ w, height }: WProps) {
  const now = useTick(3600000).getTime();
  const m = moonPhase(now);
  const d = Math.min(height - 28, 56);
  return (
    <View accessible accessibilityLabel={tLauncher('w_ceu.cento_iluminada', { mName: m.name, Math: Math.round(m.illumination * 100) })} style={{ flex: 1, padding: 12, flexDirection: w >= 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <MoonDisc size={d} fraction={m.fraction} />
      <View style={{ alignItems: w >= 2 ? 'flex-start' : 'center', flexShrink: 1 }}>
        <T size={w >= 2 ? 14 : 11} weight="600" numberOfLines={1}>{m.name}</T>
        {w >= 2 && <T size={11} muted numberOfLines={1}>{tLauncher('w_ceu.iluminada_cheia_dias', { Math: Math.round(m.illumination * 100), v: String(daysToFullMoon(now)).replace('.', ',') })}</T>}
      </View>
    </View>
  );
});

const SolLua = memo(function SolLua(p: WProps) {
  const { w, h, width, theme } = p;
  const pl = usePlace();
  const now = useTick(60000).getTime();
  const s = useMemo(() => (pl.value ? sunTimes(now, pl.value.lat, pl.value.lon) : null), [pl.value, Math.floor(now / 3600000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = moonPhase(now);
  if (!s) return <View style={{ flex: 1 }} />;
  const prog = dayProgress(now, s);
  const arcW = width - 28;
  if (w >= 2 && h < 2) {
    return (
      <View accessible accessibilityLabel={tLauncher('w_ceu.nascer_sol', { v: s.sunrise ? hm(s.sunrise) : tLauncher('w_ceu.sem_nascer'), v2: s.sunset ? hm(s.sunset) : tLauncher('w_ceu.sem'), mName: m.name })} style={{ flex: 1, padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="sol" size={16} color={theme.accent} /><T size={13} weight="600">{s.sunrise ? hm(s.sunrise) : '--'}</T></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="lua" size={16} /><T size={13} weight="600">{s.sunset ? hm(s.sunset) : '--'}</T></View>
        {w >= 4 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><MoonDisc size={16} fraction={m.fraction} /><T size={12} muted>{m.name}</T></View>}
      </View>
    );
  }
  if (w < 2) return <Lua {...p} />;
  return (
    <View accessible accessibilityLabel={tLauncher('w_ceu.nascer_sol', { v: s.sunrise ? hm(s.sunrise) : tLauncher('w_ceu.sem_nascer'), v2: s.sunset ? hm(s.sunset) : tLauncher('w_ceu.sem'), mName: m.name })} style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
      <Label accent>{tLauncher('w_ceu.sol_lua')}</Label>
      <View style={{ height: arcW / 3.2, justifyContent: 'flex-end' }}>
        <View style={{ height: arcW / 3.2, width: arcW, borderTopLeftRadius: arcW, borderTopRightRadius: arcW, borderWidth: 1, borderBottomWidth: 0, borderColor: theme.line, borderStyle: 'dashed' }} />
        {prog !== null && (() => {
          const a = Math.PI * (1 - prog);
          const r = arcW / 2;
          const x = r + r * Math.cos(a) - 6, y = arcW / 3.2 - (arcW / 3.2) * Math.sin(a) - 6;
          return <View style={{ position: 'absolute', left: x, top: y, width: 12, height: 12, borderRadius: 6, backgroundColor: theme.accent }} />;
        })()}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View><T size={11} muted>{tLauncher('w_ceu.nascer')}</T><T size={14} weight="600">{s.sunrise ? hm(s.sunrise) : '--'}</T></View>
        <MoonDisc size={22} fraction={m.fraction} />
        <View style={{ alignItems: 'flex-end' }}><T size={11} muted>{tLauncher('w_ceu.por')}</T><T size={14} weight="600">{s.sunset ? hm(s.sunset) : '--'}</T></View>
      </View>
    </View>
  );
});

export function registerCeu() {
  registerWidget({ type: 'tempo-horas', get label() { return tLauncher('w_ceu.tempo_horas'); }, family: 'tempo', sizes: ['1x1', '2x1', '2x2', '4x2'], defaultSize: '4x2', render: TempoHoras, heavy: true, get description() { return tLauncher('w_ceu.agora_proximas_horas_maxima'); }, keywords: ['meteorologia', tLauncher('w_ceu.previsao'), 'chuva'], apps: ['assistant'] });
  registerWidget({ type: 'sol-lua', get label() { return tLauncher('w_ceu.sol_lua'); }, family: 'tempo', sizes: ['1x1', '2x1', '4x1', '2x2', '4x2'], defaultSize: '2x2', render: SolLua, heavy: true, get description() { return tLauncher('w_ceu.arco_sol_dia_nascer'); }, keywords: ['nascer', tLauncher('w_ceu.sol'), 'luz'] });
  registerWidget({ type: 'lua', get label() { return tLauncher('w_ceu.fase_lua'); }, family: 'tempo', sizes: ['1x1', '2x1'], defaultSize: '2x1', render: Lua, get description() { return tLauncher('w_ceu.fase_iluminacao_lua_sem'); }, keywords: [tLauncher('w_ceu.lua_cheia'), tLauncher('w_ceu.lua_nova')] });
}

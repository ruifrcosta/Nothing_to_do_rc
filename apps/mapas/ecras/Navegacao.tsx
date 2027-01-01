/*
 * Navegação curva a curva: lê o GPS, segue a rota, fala as manobras em português (voz do Android pelo módulo
 * Ponto), mostra faixas e o limite de velocidade do OpenStreetMap, recalcula quando a pessoa sai da rota, avisa
 * dos relatos à frente e partilha a hora de chegada. Com o consentimento ligado, guarda amostras anónimas de
 * velocidade (multidao.ts) para enviar no fim.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ponto } from '@nothing/native';
import { useTheme } from '@nothing/core/theme';
import { Button, Dot, ESPACO, Glass, IconButton, T, alerta, aviso, tap } from '@nothing/ui/componentes';
import { fmtDistancia, haversineM, type LatLon } from '@nothing/services/mapas/geo';
import { fmtHora, horaSemana } from '@nothing/services/mapas/eta';
import { acumulados, chegou, deveRecalcular, fraseVoz, instrucao, limiaresAviso, mensagemChegada, posicoesManobras, progresso, setaFaixa, type Fix } from '@nothing/services/mapas/navegacao';
import { amostrasDaViagem, relatosNaRota, TIPOS_RELATO, type Leitura, type Relato } from '@nothing/services/mapas/multidao';
import { excesso, type Limite } from '@nothing/services/mapas/velocidade';
import type { Modo, Rota } from '@nothing/services/mapas/rotas';
import { calcularRotas, limiteAqui } from '../rede';
import { mudarPrefs, prefs, tokenDeHoje } from '../estado';
import { juntarAmostras } from '../multidaoRede';
import { fmtMin } from '../logica';
import { SetaManobra, SinalLimite } from './comum';
import { tMapas } from '../i18n';

export type Destino = { nome: string; lat: number; lon: number };

const vozPronta = () => Platform.OS === 'android' && !!Ponto && typeof Ponto.speakAsync === 'function';
function falar(t: string) {
  if (!prefs.agora().voz || !vozPronta()) return;
  Ponto!.speakAsync(t, 'pt-PT', 1, true).catch(() => {});
}

export function Navegacao({ rotaInicial, destino, modo, relatos, onPosicao, onRota, onFim, onRelatar }: {
  rotaInicial: Rota;
  destino: Destino;
  modo: Modo;
  relatos: Relato[];
  onPosicao: (p: (LatLon & { rumo: number | null }) | null) => void;
  onRota: (r: Rota) => void;
  onFim: () => void;
  onRelatar: (p: LatLon) => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const p = prefs.usar();
  const [rota, setRota] = useState(rotaInicial);
  const [fix, setFix] = useState<Fix | null>(null);
  const [limite, setLimite] = useState<Limite>(null);
  const [aRecalcular, setARecalcular] = useState(false);
  const [terminou, setTerminou] = useState(false);
  const acc = useMemo(() => acumulados(rota.linha), [rota]);
  const posM = useMemo(() => posicoesManobras(rota, acc), [rota, acc]);
  const ditos = useRef(new Set<string>());
  const fora = useRef(0);
  const ultimoCalculo = useRef(Date.now());
  const leituras = useRef<Leitura[]>([]);
  const ultimoLimite = useRef<{ p: LatLon; t: number } | null>(null);
  const avisadoExcesso = useRef(false);

  const prog = fix ? progresso(rota, fix, acc, posM) : null;
  const m = prog ? rota.manobras[prog.proxima] : rota.manobras[1] ?? rota.manobras[0];
  const depois = prog ? rota.manobras[prog.proxima + 1] : undefined;
  const vel = fix?.velocidadeMs != null && fix.velocidadeMs >= 0 ? fix.velocidadeMs * 3.6 : null;
  const chegadaMs = Date.now() + (prog?.segundosRestantes ?? rota.segundos) * 1000;

  // GPS: actualizações de segundo a segundo; sem serviços Google, o expo-location cai para o Android.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let vivo = true;
    falar(`${instrucao(rota.manobras[0])}. ${rota.manobras[1] ? fraseVoz(rota.manobras[1], rota.manobras[0].metros) : ''}`);
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({ status: 'denied' as const }));
      if (!vivo) return;
      if (status !== 'granted') { alerta(tMapas('navegacao.sem_localizacao'), tMapas('navegacao.navegacao_precisa_localizacao_telefone')); return; }
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 2 }, (l) => {
        const f: Fix = { lat: l.coords.latitude, lon: l.coords.longitude, precisaoM: l.coords.accuracy ?? undefined, rumo: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null, velocidadeMs: l.coords.speed };
        setFix(f);
        leituras.current.push({ lat: f.lat, lon: f.lon, t: l.timestamp, velocidadeMs: f.velocidadeMs });
        if (leituras.current.length > 20000) leituras.current.shift();
      }).catch(() => null);
    })();
    return () => { vivo = false; sub?.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A cada leitura: posição no mapa, voz, saída da rota, limite e chegada.
  useEffect(() => {
    if (!fix || !prog || terminou) return;
    onPosicao({ lat: fix.lat, lon: fix.lon, rumo: fix.rumo ?? null });
    if (chegou(prog, fix, destino)) {
      setTerminou(true);
      falar('Chegou ao destino');
      tap('success');
      return;
    }
    const lim = limiaresAviso(fix.velocidadeMs ?? 0);
    lim.forEach((d, i) => {
      const k = `${prog.proxima}:${i}`;
      if (prog.metrosAteManobra <= d && !ditos.current.has(k) && m) {
        // Só o aviso mais perto que ainda cabe: não repete os de longe depois de passar.
        for (let j = 0; j <= i; j++) ditos.current.add(`${prog.proxima}:${j}`);
        falar(fraseVoz(m, prog.metrosAteManobra));
      }
    });
    fora.current = prog.foraDaRota ? fora.current + 1 : 0;
    if (!aRecalcular && deveRecalcular(fora.current, Date.now() - ultimoCalculo.current)) {
      ultimoCalculo.current = Date.now();
      setARecalcular(true);
      falar('A recalcular a rota');
      calcularRotas(modo, [fix, destino], modo === 'carro' ? prefs.agora().evitar : {}).then((r) => {
        if (r.rotas[0]) { setRota(r.rotas[0]); onRota(r.rotas[0]); ditos.current.clear(); fora.current = 0; }
      }).catch(() => aviso(tMapas('navegacao.sem_rede_recalcular_siga'))).finally(() => setARecalcular(false));
    }
    const u = ultimoLimite.current;
    if (modo === 'carro' && (!u || haversineM(u.p, fix) > 250 || Date.now() - u.t > 30_000)) {
      ultimoLimite.current = { p: { lat: fix.lat, lon: fix.lon }, t: Date.now() };
      limiteAqui(fix).then(setLimite).catch(() => {});
    }
    const ex = vel != null && excesso(vel, limite);
    if (ex && !avisadoExcesso.current) { tap('warn'); avisadoExcesso.current = true; }
    if (!ex) avisadoExcesso.current = false;
  }, [fix]); // eslint-disable-line react-hooks/exhaustive-deps

  const aFrente = useMemo(() => {
    if (!fix || !prog) return null;
    const resto = rota.linha.slice(Math.max(0, Math.floor((prog.metrosRestantes > 0 ? 1 - prog.metrosRestantes / (acc[acc.length - 1] || 1) : 1) * rota.linha.length)));
    const rs = relatosNaRota(relatos, resto.slice(0, 80)).filter((r) => haversineM(r, fix) < 1500);
    return rs[0] ?? null;
  }, [fix, relatos, rota, prog, acc]);

  const terminar = async () => {
    onPosicao(null);
    if (prefs.agora().partilharVelocidade && leituras.current.length > 10) {
      const am = amostrasDaViagem(leituras.current, await tokenDeHoje(), (t) => horaSemana(new Date(t)));
      juntarAmostras(am).catch(() => {});
    }
    leituras.current = [];
    onFim();
  };
  const partilhar = () => {
    Share.share({ message: mensagemChegada(destino.nome, fmtHora(chegadaMs), prog?.metrosRestantes ?? rota.metros) }).catch(() => {});
  };

  const faixas = m?.faixas;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="box-none" style={{ paddingTop: insets.top + ESPACO.s, paddingHorizontal: ESPACO.m, gap: ESPACO.s }}>
        <View style={{ borderRadius: 24, overflow: 'hidden' }}>
          <Glass strong style={{ padding: ESPACO.l, gap: ESPACO.s, backgroundColor: theme.invert }}>
            {terminou ? (
              <View accessibilityLiveRegion="polite" style={{ gap: ESPACO.xs }}>
                <Dot size={28} color={theme.onInvert}>{tMapas('navegacao.chegou')}</Dot>
                <T size="apoio" style={{ color: theme.onInvert }}>{destino.nome}</T>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: ESPACO.l }} accessibilityLiveRegion="polite"
                accessibilityLabel={m ? `${prog ? fmtDistancia(prog.metrosAteManobra) : ''}, ${instrucao(m)}` : tMapas('navegacao.comecar')}>
                {m && <SetaManobra tipo={m.tipo} modificador={m.modificador} color={theme.onInvert} size={48} />}
                <View style={{ flex: 1, gap: ESPACO.xxs }}>
                  <Dot size={34} color={theme.onInvert}>{prog ? fmtDistancia(prog.metrosAteManobra) : fmtDistancia(rota.manobras[0]?.metros ?? 0)}</Dot>
                  <T size="corpo" weight="600" style={{ color: theme.onInvert }} numberOfLines={2}>{m ? instrucao(m) : tMapas('navegacao.siga_rota')}</T>
                </View>
              </View>
            )}
            {!terminou && faixas && faixas.length > 1 && (
              <View style={{ flexDirection: 'row', gap: ESPACO.xs }} accessibilityLabel={tMapas('navegacao.faixas', { v: faixas.map((f) => `${setaFaixa(f).join(' e ')}${f.valida ? tMapas('navegacao.use_esta') : ''}`).join(', ') })}>
                {faixas.map((f, i) => (
                  <View key={i} style={{ width: 28, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: f.valida ? theme.onInvert : theme.muted, opacity: f.valida ? 1 : 0.4 }}>
                    <SetaManobra tipo="turn" modificador={f.direccoes.includes('left') ? 'left' : f.direccoes.includes('right') ? 'right' : 'straight'} color={theme.onInvert} size={20} />
                  </View>
                ))}
              </View>
            )}
          </Glass>
        </View>
        {!terminou && depois && prog && prog.metrosAteManobra < 800 && (
          <View style={{ borderRadius: 16, overflow: 'hidden', alignSelf: 'flex-start' }}>
            <Glass strong style={{ paddingHorizontal: ESPACO.m, paddingVertical: ESPACO.s }}><T size="apoio">{tMapas('navegacao.depois', { v: instrucao(depois) })}</T></Glass>
          </View>
        )}
        {aRecalcular && <View style={{ borderRadius: 16, overflow: 'hidden', alignSelf: 'flex-start' }}><Glass strong style={{ paddingHorizontal: ESPACO.m, paddingVertical: ESPACO.s }}><T size="apoio">{tMapas('navegacao.recalcular_rota')}</T></Glass></View>}
        {aFrente && (
          <View style={{ borderRadius: 16, overflow: 'hidden', alignSelf: 'flex-start' }} accessibilityLiveRegion="polite">
            <Glass strong style={{ paddingHorizontal: ESPACO.m, paddingVertical: ESPACO.s, borderWidth: 1, borderColor: theme.warning }}>
              <T size="apoio" weight="600">{tMapas('navegacao.relatado_frente', { v: TIPOS_RELATO.find((t) => t.id === aFrente.tipo)?.nome ?? tMapas('navegacao.aviso'), v2: fmtDistancia(fix ? haversineM(aFrente, fix) : 0) })}</T>
            </Glass>
          </View>
        )}
      </View>

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: ESPACO.m, paddingBottom: insets.bottom + ESPACO.m, gap: ESPACO.s }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View style={{ gap: ESPACO.s, alignItems: 'flex-start' }}>
            {limite && <SinalLimite kmh={limite.kmh} excede={vel != null && excesso(vel, limite)} />}
            {vel != null && (
              <View style={{ borderRadius: 12, overflow: 'hidden' }}><Glass strong style={{ paddingHorizontal: ESPACO.m, paddingVertical: ESPACO.xs }}><T size="apoio" weight="700">{`${Math.round(vel)} km/h`}</T></Glass></View>
            )}
          </View>
          <IconButton label={tMapas('navegacao.relatar_problema_estrada')} size={48} onPress={() => fix && onRelatar(fix)}><T weight="800">!</T></IconButton>
        </View>
        <View style={{ borderRadius: 24, overflow: 'hidden' }}>
          <Glass strong style={{ padding: ESPACO.l, gap: ESPACO.m, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <View>
                <Dot size={28}>{fmtHora(chegadaMs)}</Dot>
                <T size="nota" muted>chegada</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T size="destaque" weight="700">{fmtMin((prog?.segundosRestantes ?? rota.segundos) / 60)}</T>
                <T size="nota" muted>{fmtDistancia(prog?.metrosRestantes ?? rota.metros)}</T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: ESPACO.s, flexWrap: 'wrap' }}>
              <Button kind={terminou ? 'solid' : 'ghost'} size="s" label={terminou ? tMapas('navegacao.concluir') : tMapas('navegacao.terminar')} onPress={terminar} />
              <Button kind="ghost" size="s" label={tMapas('navegacao.partilhar_chegada')} onPress={partilhar} />
              <Button kind="ghost" size="s" label={p.voz ? tMapas('navegacao.voz_ligada') : tMapas('navegacao.voz_desligada')} onPress={() => mudarPrefs({ voz: !p.voz })} accessibilityHint={tMapas('navegacao.liga_ou_desliga_instrucoes')} />
            </View>
            {!vozPronta() && <T size="legenda" muted>{tMapas('navegacao.voz_precisa_app_instalada')}</T>}
          </Glass>
        </View>
      </View>
    </View>
  );
}

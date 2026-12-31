// Família: peças de interface partilhadas pelos ecrãs (pontos de identidade, radar, estados, ajudas).
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { Card, T, tap } from '@nothing/ui/componentes';
import { radar, textoDistancia, distanciaM } from '@nothing/services/familia/geo';
import type { Ponto } from '@nothing/services/familia/tipos';

/** Há quanto tempo, em palavras simples. */
export function haQuanto(t: number | null | undefined, agora = Date.now()): string {
  if (!t) return 'nunca';
  const s = Math.max(0, Math.round((agora - t) / 1000));
  if (s < 60) return 'agora mesmo';
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}

export const hora = (t: number) => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

/** Iniciais num círculo, com a cor de destaque para quem está em SOS. */
export function Iniciais({ nome, tamanho = 40, alerta }: { nome: string; tamanho?: number; alerta?: boolean }) {
  const { theme } = useTheme();
  const ini = nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: alerta ? theme.danger : theme.invert }}>
      <T size={tamanho * 0.38} weight="700" style={{ color: alerta ? theme.onInvert : theme.onInvert }}>{ini}</T>
    </View>
  );
}

/** Pastilha pequena de estado. */
export function Pastilha({ texto, tom = 'neutro' }: { texto: string; tom?: 'neutro' | 'destaque' | 'aviso' | 'perigo' }) {
  const { theme } = useTheme();
  const cor = tom === 'destaque' ? theme.accent : tom === 'aviso' ? theme.warning : tom === 'perigo' ? theme.danger : theme.muted;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 26, borderRadius: 13, borderWidth: Math.max(1, theme.stroke), borderColor: theme.line }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: cor }} />
      <T size={12.5}>{texto}</T>
    </View>
  );
}

/**
 * Vista de radar: os membros como pontos à volta do centro (a minha posição ou a média), com anéis de escala.
 * Não precisa de mosaicos de mapa nem de rede; para o mapa completo há o botão para os Mapas.
 */
export function Radar({ centro, pontos, altura = 240 }: { centro: Ponto | null; pontos: { id: string; nome: string; p: Ponto; alerta?: boolean }[]; altura?: number }) {
  const { theme } = useTheme();
  const [w, setW] = useState(0);
  if (!pontos.length) return null;
  const c = centro ?? { lat: pontos.reduce((n, x) => n + x.p.lat, 0) / pontos.length, lon: pontos.reduce((n, x) => n + x.p.lon, 0) / pontos.length };
  const r = radar(c, pontos.map((x) => x.p));
  const lado = Math.min(w, altura);
  const descricao = pontos.map((x) => `${x.nome}, a ${textoDistancia(distanciaM(c, x.p))}`).join('; ');
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: altura, alignItems: 'center', justifyContent: 'center' }}
      accessible accessibilityLabel={`Radar da família. ${descricao}`}>
      {lado > 0 && (
        <View style={{ width: lado, height: lado }}>
          {[1, 0.66, 0.33].map((k) => (
            <View key={k} style={{ position: 'absolute', left: (lado * (1 - k)) / 2, top: (lado * (1 - k)) / 2, width: lado * k, height: lado * k, borderRadius: (lado * k) / 2, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} />
          ))}
          <View style={{ position: 'absolute', left: lado / 2 - 3, top: lado / 2 - 3, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.muted }} />
          {pontos.map((x, i) => {
            const p = r.posicoes[i];
            const px = Math.max(10, Math.min(lado - 10, p.x * lado)), py = Math.max(10, Math.min(lado - 10, p.y * lado));
            return (
              <View key={x.id} style={{ position: 'absolute', left: px - 16, top: py - 16, width: 32, alignItems: 'center' }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: x.alerta ? theme.danger : theme.accent, borderWidth: 2, borderColor: theme.bg }} />
                <T size={11} numberOfLines={1} style={{ marginTop: 2 }}>{x.nome.split(' ')[0]}</T>
              </View>
            );
          })}
          <T size={11} muted style={{ position: 'absolute', right: 0, bottom: 0 }}>{`anel exterior ${textoDistancia(r.escalaM)}`}</T>
        </View>
      )}
    </View>
  );
}

/** Corre uma acção com estado de ocupado e mensagem de erro. */
export function useAccao() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [info, setInfo] = useState('');
  const correr = useCallback(async (f: () => Promise<string | void>) => {
    setOcupado(true); setErro(''); setInfo('');
    try {
      const r = await f();
      if (typeof r === 'string') setInfo(r);
      tap('success');
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível concluir. Tente de novo.');
      tap('warn');
    } finally { setOcupado(false); }
  }, []);
  return { ocupado, erro, info, correr, setErro, setInfo };
}

export function Mensagens({ erro, info }: { erro?: string; info?: string }) {
  if (!erro && !info) return null;
  return <T size={14} muted={!erro} accessibilityLiveRegion="polite">{erro || info}</T>;
}

/** Os princípios, ditos de forma simples. Aparece no início, ao entrar e nas definições. */
export function Principios({ compacto }: { compacto?: boolean }) {
  const { theme } = useTheme();
  const linhas = [
    'Nada é partilhado sem a pessoa aceitar no próprio telefone, função a função.',
    'Enquanto partilha, uma notificação fica sempre visível. Pode pausar ou parar quando quiser.',
    'Cada pessoa vê exactamente o que partilha. As crianças também.',
    'Sem modo escondido: nada de ler mensagens, câmara, microfone, teclas ou capturas de ecrã.',
    'Tudo vai cifrado de telefone para telefone. O servidor não vê onde está nem que apps usa.',
    'A localização guarda 7 dias e apaga-se sozinha. Ao sair da família, os seus dados são apagados.',
  ];
  return (
    <Card>
      <T weight="700">Como funciona</T>
      <View style={{ gap: 8, marginTop: 12 }}>
        {(compacto ? linhas.slice(0, 3) : linhas).map((l) => (
          <View key={l} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: theme.accent, marginTop: 8 }} />
            <T size={14} style={{ flex: 1, lineHeight: 20 }}>{l}</T>
          </View>
        ))}
      </View>
    </Card>
  );
}

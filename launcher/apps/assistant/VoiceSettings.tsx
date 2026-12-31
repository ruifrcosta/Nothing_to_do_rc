import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { Ponto, type VoiceInfo } from '@nothing/native';
import { useNav } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { MIC_TEXT, ensureMic, setVoicePrefs, speakNow, useVoicePrefs, voiceSupported } from './voice';

/*
 * Definições de voz do FDAIE: o NOTHING como assistente do telefone, a conversa por voz,
 * a frase de activação "Olá NOTHING" (desligada por omissão) e o estado da voz neste telefone.
 */

const RATES: { label: string; value: number }[] = [{ label: 'Lenta', value: 0.85 }, { label: 'Normal', value: 1 }, { label: 'Rápida', value: 1.2 }];
const PAUSES: { label: string; value: number }[] = [{ label: 'Curta', value: 900 }, { label: 'Normal', value: 1300 }, { label: 'Longa', value: 2000 }];

function voiceName(lang: string | null | undefined): string {
  if (!lang) return 'Sem voz em português instalada. Instale-a nas definições de saída de texto para voz.';
  if (lang === 'pt-PT') return 'Voz de Portugal.';
  if (lang === 'pt-BR') return 'Voz do Brasil. Não há voz de Portugal instalada neste telefone.';
  return 'Voz em português.';
}

export function VoiceSettings() {
  const { theme } = useTheme();
  const { go } = useNav();
  const prefs = useVoicePrefs();
  const supported = voiceSupported();
  const [assistant, setAssistant] = useState<boolean | null>(null);
  const [info, setInfo] = useState<VoiceInfo | null>(null);
  const [ttsLang, setTtsLang] = useState<string | null | undefined>(undefined);
  const [chatVoice, setChatVoice] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const read = useCallback(() => {
    if (!supported) return;
    try { setAssistant(Ponto!.isAssistantApp()); } catch { setAssistant(null); }
    try { setInfo(Ponto!.voiceInfo()); } catch {}
  }, [supported]);

  useEffect(() => {
    read();
    load<boolean>('fdaie:voice', false).then(setChatVoice);
    if (supported) Ponto!.voicePrepare(prefs.lang).then((l) => setTtsLang(l)).catch(() => setTtsLang(null));
    // Ao voltar das definições do Android, o estado é lido de novo.
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') read(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read]);

  const setLang = (lang: 'pt-PT' | 'pt-BR') => {
    setVoicePrefs({ lang });
    if (supported) Ponto!.voicePrepare(lang).then((l) => setTtsLang(l)).catch(() => setTtsLang(null));
  };

  const toggleWake = async () => {
    setMsg(null);
    if (prefs.wake) { setVoicePrefs({ wake: false }); return; }
    const m = await ensureMic();
    if (m !== 'ok') { setMsg(MIC_TEXT[m]); return; }
    setVoicePrefs({ wake: true });
  };

  const openTts = () => {
    Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => {
      Linking.openSettings().catch(() => setMsg('Não consegui abrir as definições de voz do Android.'));
    });
  };

  const addTile = () => {
    if (!supported) return;
    let ok = false;
    try { ok = Ponto!.canRequestTile() && Ponto!.requestTile('voice'); } catch {}
    setMsg(ok ? 'O Android vai perguntar se quer juntar o atalho Falar com o FDAIE.' : 'Abra as Definições rápidas, toque no lápis e arraste Falar com o FDAIE para o painel.');
  };

  if (!supported) {
    return (
      <Screen title="Voz do FDAIE">
        <T muted>A voz do FDAIE precisa da versão mais recente do NOTHING instalada no Android. Actualize a app e volte a abrir este ecrã.</T>
      </Screen>
    );
  }

  const assistantText = assistant === true
    ? 'O NOTHING é o assistente do telefone. Mantenha premido o botão de início, ou use o gesto do assistente, para falar com o FDAIE.'
    : assistant === false
      ? 'Outro assistente está escolhido neste telefone.'
      : 'O Android não indica que assistente está escolhido.';

  return (
    <Screen title="Voz do FDAIE" subtitle="Conversar, controlar o telefone e responder em voz alta">
      <SectionTitle>Assistente do telefone</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: assistant ? theme.accent : theme.muted }} />
          <T style={{ flex: 1 }}>{assistantText}</T>
        </View>
        {assistant !== true && (
          <T size={13} muted style={{ marginTop: 12, lineHeight: 20 }}>
            Para o escolher: Definições do Android, Apps, Apps predefinidas, App de assistente digital, e escolha NOTHING. Nos Samsung: Definições, Aplicações, Escolher aplicações predefinidas, Aplicação de assistente digital.
          </T>
        )}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {assistant !== true && <Button label="Abrir as definições" onPress={() => { if (!Ponto!.openAssistantSettings()) setMsg('Não consegui abrir as definições. Procure App de assistente digital nas definições do Android.'); }} />}
          <Button kind="ghost" label="Experimentar agora" onPress={() => go('assistant', 'voice')} />
        </View>
      </Card>

      <SectionTitle>Conversa por voz</SectionTitle>
      <Card>
        <Row title="Conversa contínua" subtitle="Depois de responder, volta a ouvir. Diga obrigado ou pára para terminar." right={<T muted>{prefs.handsFree ? 'Ligada' : 'Desligada'}</T>} onPress={() => setVoicePrefs({ handsFree: !prefs.handsFree })} />
        <Row title="Respostas em voz no chat" subtitle="Lê em voz alta as respostas escritas." right={<T muted>{chatVoice ? 'Ligadas' : 'Desligadas'}</T>}
          onPress={() => { const v = !chatVoice; setChatVoice(v); save('fdaie:voice', v); if (!v) try { Ponto!.silence(); } catch {} }} />
      </Card>
      <T size={13} muted style={{ marginTop: 16, marginBottom: 8 }}>Língua</T>
      <Chips>
        <Chip label="Português de Portugal" active={prefs.lang === 'pt-PT'} onPress={() => setLang('pt-PT')} />
        <Chip label="Português do Brasil" active={prefs.lang === 'pt-BR'} onPress={() => setLang('pt-BR')} />
      </Chips>
      <T size={13} muted style={{ marginTop: 16, marginBottom: 8 }}>Velocidade da fala</T>
      <Chips>{RATES.map((r) => <Chip key={r.label} label={r.label} active={Math.abs(prefs.rate - r.value) < 0.01} onPress={() => setVoicePrefs({ rate: r.value })} />)}</Chips>
      <T size={13} muted style={{ marginTop: 16, marginBottom: 8 }}>Pausa que conta como fim da frase</T>
      <Chips>{PAUSES.map((p) => <Chip key={p.label} label={p.label} active={prefs.silenceMs === p.value} onPress={() => setVoicePrefs({ silenceMs: p.value })} />)}</Chips>

      <SectionTitle>Olá NOTHING</SectionTitle>
      <Card>
        <Row title="Frase de activação" subtitle='Diga "Olá NOTHING" para abrir o modo de voz.' right={<T muted>{prefs.wake ? 'Ligada' : 'Desligada'}</T>} onPress={toggleWake} />
        <T size={13} muted style={{ marginTop: 12, lineHeight: 20 }}>
          Só ouve com o NOTHING à frente e o ecrã ligado, fora do FDAIE. Gasta mais bateria enquanto está ligada, o indicador de microfone do Android fica aceso e, em alguns telefones, ouve-se um som curto sempre que volta a ouvir.
        </T>
      </Card>

      <SectionTitle>Atalhos</SectionTitle>
      <Card>
        <Row title="Definições rápidas" subtitle="Junta o botão Falar com o FDAIE ao painel do Android." onPress={addTile} />
      </Card>

      <SectionTitle>Neste telefone</SectionTitle>
      <Card>
        <Row title="Reconhecimento de fala" subtitle={info ? (info.onDevice ? 'No próprio telefone, com o serviço do Android como alternativa.' : info.recognition ? 'Serviço de voz do Android. Sem rede, funciona se o português estiver descarregado.' : 'Não há reconhecimento de fala instalado.') : 'A verificar.'} />
        <Row title="Voz" subtitle={ttsLang === undefined ? 'A verificar.' : voiceName(ttsLang)} right={<T muted>Ouvir</T>}
          onPress={() => { speakNow('Olá, sou o FDAIE. Em que posso ajudar?').then((r) => { if (r === 'unavailable') setMsg('Este telefone não tem voz em português. Instale-a nas definições de saída de texto para voz.'); }); }} />
        <Row title="Definições de texto para voz" subtitle="Instalar vozes e escolher o motor de voz." onPress={openTts} />
      </Card>
      {!!msg && <T size={14} style={{ marginTop: 16, color: theme.accent }}>{msg}</T>}
    </Screen>
  );
}

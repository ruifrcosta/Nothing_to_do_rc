import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { Ponto, type VoiceInfo } from '@nothing/native';
import { useNav } from '@nothing/core/nav';
import { load, save } from '@nothing/core/storage';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Chip, Chips, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { MIC_TEXT, ensureMic, setVoicePrefs, speakNow, speechLang, useVoicePrefs, voiceSupported } from './voice';
import { tLauncher } from '../../i18n';

/*
 * Definições de voz do FDAIE: o NOTHING como assistente do telefone, a conversa por voz,
 * a frase de activação "Olá NOTHING" (desligada por omissão) e o estado da voz neste telefone.
 */

const RATES: { label: string; value: number }[] = [{ get label() { return tLauncher('assistente_voz_def.lenta'); }, value: 0.85 }, { get label() { return tLauncher('assistente_voz_def.normal'); }, value: 1 }, { get label() { return tLauncher('assistente_voz_def.rapida'); }, value: 1.2 }];
const PAUSES: { label: string; value: number }[] = [{ get label() { return tLauncher('assistente_voz_def.curta'); }, value: 900 }, { get label() { return tLauncher('assistente_voz_def.normal'); }, value: 1300 }, { get label() { return tLauncher('assistente_voz_def.longa'); }, value: 2000 }];

function voiceName(lang: string | null | undefined): string {
  if (!lang) return tLauncher('assistente_voz_def.sem_voz_portugues_instalada');
  if (lang === 'pt-PT') return tLauncher('assistente_voz_def.voz_portugal');
  if (lang === 'pt-BR') return tLauncher('assistente_voz_def.voz_brasil_nao_ha');
  return tLauncher('assistente_voz_def.voz_portugues');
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
    if (supported) Ponto!.voicePrepare(speechLang(prefs.lang)).then((l) => setTtsLang(l)).catch(() => setTtsLang(null));
    // Ao voltar das definições do Android, o estado é lido de novo.
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') read(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read]);

  const setLang = (lang: 'pt-PT' | 'pt-BR') => {
    setVoicePrefs({ lang });
    if (supported) Ponto!.voicePrepare(speechLang(lang)).then((l) => setTtsLang(l)).catch(() => setTtsLang(null));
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
      Linking.openSettings().catch(() => setMsg(tLauncher('assistente_voz_def.nao_consegui_abrir_definicoes')));
    });
  };

  const addTile = () => {
    if (!supported) return;
    let ok = false;
    try { ok = Ponto!.canRequestTile() && Ponto!.requestTile('voice'); } catch {}
    setMsg(ok ? tLauncher('assistente_voz_def.android_vai_perguntar_quer') : tLauncher('assistente_voz_def.abra_definicoes_rapidas_toque'));
  };

  if (!supported) {
    return (
      <Screen title={tLauncher('assistente_voz_def.voz_fdaie')}>
        <T muted>{tLauncher('assistente_voz_def.voz_fdaie_precisa_versao')}</T>
      </Screen>
    );
  }

  const assistantText = assistant === true
    ? tLauncher('assistente_voz_def.nothing_assistente_telefone_mantenha')
    : assistant === false
      ? tLauncher('assistente_voz_def.outro_assistente_esta_escolhido')
      : tLauncher('assistente_voz_def.android_nao_indica_assistente');

  return (
    <Screen title={tLauncher('assistente_voz_def.voz_fdaie')} subtitle={tLauncher('assistente_voz_def.conversar_controlar_telefone_responder')}>
      <SectionTitle>{tLauncher('assistente_voz_def.assistente_telefone')}</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: assistant ? theme.accent : theme.muted }} />
          <T style={{ flex: 1 }}>{assistantText}</T>
        </View>
        {assistant !== true && (
          <T size={13} muted style={{ marginTop: 12, lineHeight: 20 }}>
            {tLauncher('assistente_voz_def.escolher_definicoes_android_apps')}</T>
        )}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {assistant !== true && <Button label={tLauncher('assistente_voz_def.abrir_definicoes')} onPress={() => { if (!Ponto!.openAssistantSettings()) setMsg(tLauncher('assistente_voz_def.nao_consegui_abrir_definicoes_2')); }} />}
          <Button kind="ghost" label={tLauncher('assistente_voz_def.experimentar_agora')} onPress={() => go('assistant', 'voice')} />
        </View>
      </Card>

      <SectionTitle>{tLauncher('assistente_voz_def.conversa_voz')}</SectionTitle>
      <Card>
        <Row title={tLauncher('assistente_voz_def.conversa_continua')} subtitle={tLauncher('assistente_voz_def.depois_responder_volta_ouvir')} right={<T muted>{prefs.handsFree ? tLauncher('assistente_voz_def.ligada') : tLauncher('assistente_voz_def.desligada')}</T>} onPress={() => setVoicePrefs({ handsFree: !prefs.handsFree })} />
        <Row title={tLauncher('assistente_voz_def.respostas_voz_chat')} subtitle={tLauncher('assistente_voz_def.le_voz_alta_respostas')} right={<T muted>{chatVoice ? tLauncher('assistente_voz_def.ligadas') : tLauncher('assistente_voz_def.desligadas')}</T>}
          onPress={() => { const v = !chatVoice; setChatVoice(v); save('fdaie:voice', v); if (!v) try { Ponto!.silence(); } catch {} }} />
      </Card>
      <T size={13} muted style={{ marginTop: 16, marginBottom: 8 }}>{tLauncher('assistente_voz_def.lingua')}</T>
      <Chips>
        <Chip label={tLauncher('assistente_voz_def.portugues_portugal')} active={prefs.lang === 'pt-PT'} onPress={() => setLang('pt-PT')} />
        <Chip label={tLauncher('assistente_voz_def.portugues_brasil')} active={prefs.lang === 'pt-BR'} onPress={() => setLang('pt-BR')} />
      </Chips>
      <T size={13} muted style={{ marginTop: 16, marginBottom: 8 }}>{tLauncher('assistente_voz_def.velocidade_fala')}</T>
      <Chips>{RATES.map((r) => <Chip key={r.label} label={r.label} active={Math.abs(prefs.rate - r.value) < 0.01} onPress={() => setVoicePrefs({ rate: r.value })} />)}</Chips>
      <T size={13} muted style={{ marginTop: 16, marginBottom: 8 }}>{tLauncher('assistente_voz_def.pausa_conta_como_fim')}</T>
      <Chips>{PAUSES.map((p) => <Chip key={p.label} label={p.label} active={prefs.silenceMs === p.value} onPress={() => setVoicePrefs({ silenceMs: p.value })} />)}</Chips>

      <SectionTitle>{tLauncher('assistente_voz_def.ola_nothing')}</SectionTitle>
      <Card>
        <Row title={tLauncher('assistente_voz_def.frase_activacao')} subtitle={tLauncher('assistente_voz_def.diga_ola_nothing_abrir')} right={<T muted>{prefs.wake ? tLauncher('assistente_voz_def.ligada') : tLauncher('assistente_voz_def.desligada')}</T>} onPress={toggleWake} />
        <T size={13} muted style={{ marginTop: 12, lineHeight: 20 }}>
          {tLauncher('assistente_voz_def.so_ouve_nothing_frente')}</T>
      </Card>

      <SectionTitle>{tLauncher('assistente_voz_def.atalhos')}</SectionTitle>
      <Card>
        <Row title={tLauncher('assistente_voz_def.definicoes_rapidas')} subtitle={tLauncher('assistente_voz_def.junta_botao_falar_fdaie')} onPress={addTile} />
      </Card>

      <SectionTitle>{tLauncher('assistente_voz_def.neste_telefone')}</SectionTitle>
      <Card>
        <Row title={tLauncher('assistente_voz_def.reconhecimento_fala')} subtitle={info ? (info.onDevice ? tLauncher('assistente_voz_def.proprio_telefone_servico_android') : info.recognition ? tLauncher('assistente_voz_def.servico_voz_android_sem') : tLauncher('assistente_voz_def.nao_ha_reconhecimento_fala')) : tLauncher('assistente_voz_def.verificar')} />
        <Row title={tLauncher('assistente_voz_def.voz')} subtitle={ttsLang === undefined ? tLauncher('assistente_voz_def.verificar') : voiceName(ttsLang)} right={<T muted>{tLauncher('assistente_voz_def.ouvir')}</T>}
          onPress={() => { speakNow(tLauncher('assistente_voz_def.ola_sou_fdaie_posso')).then((r) => { if (r === 'unavailable') setMsg(tLauncher('assistente_voz_def.este_telefone_nao_tem')); }); }} />
        <Row title={tLauncher('assistente_voz_def.definicoes_texto_voz')} subtitle={tLauncher('assistente_voz_def.instalar_vozes_escolher_motor')} onPress={openTts} />
      </Card>
      {!!msg && <T size={14} style={{ marginTop: 16, color: theme.accent }}>{msg}</T>}
    </Screen>
  );
}

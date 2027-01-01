import { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { Ponto } from '@nothing/native';
import { fold } from '@nothing/core/launcher';
import { load, save } from '@nothing/core/storage';
import { getLanguage } from '@nothing/core/i18n/engine';

/*
 * Voz do FDAIE, do lado do JavaScript: preferências, permissão do microfone, escuta, fala por frases
 * (a resposta começa a ser dita enquanto o modelo ainda escreve) e leitura de frases curtas:
 * sim ou não, frases para terminar e a frase de activação "Olá NOTHING".
 */

export type VoiceLang = 'pt-PT' | 'pt-BR';

/** Speech language: English interface speaks and listens in British English; Portuguese keeps the chosen variant. */
export const speechLang = (lang: VoiceLang): string => (getLanguage() === 'en' ? 'en-GB' : lang);
export type VoicePrefs = {
  /** Língua do reconhecimento e da voz. O Android usa a voz do Brasil quando não tem a de Portugal. */
  lang: VoiceLang;
  /** Velocidade da fala: 0,85 lenta, 1 normal, 1,2 rápida. */
  rate: number;
  /** Conversa contínua: depois de responder, volta a ouvir. */
  handsFree: boolean;
  /** Frase de activação "Olá NOTHING", só com o NOTHING à frente e o ecrã ligado. Desligada por omissão. */
  wake: boolean;
  /** Silêncio (ms) que conta como fim da frase. */
  silenceMs: number;
};

export const DEFAULT_VOICE: VoicePrefs = { lang: 'pt-PT', rate: 1, handsFree: true, wake: false, silenceMs: 1300 };
let prefs: VoicePrefs = DEFAULT_VOICE;
let loaded = false;
const subs = new Set<(p: VoicePrefs) => void>();

export async function loadVoicePrefs(): Promise<VoicePrefs> {
  if (!loaded) {
    const p = await load<Partial<VoicePrefs>>('fdaie:voiceprefs', {});
    prefs = { ...DEFAULT_VOICE, ...(p && typeof p === 'object' ? p : {}) };
    loaded = true;
    subs.forEach((f) => f(prefs));
  }
  return prefs;
}
export const getVoicePrefs = () => prefs;
export function setVoicePrefs(patch: Partial<VoicePrefs>) {
  prefs = { ...prefs, ...patch };
  save('fdaie:voiceprefs', prefs);
  subs.forEach((f) => f(prefs));
}
export function useVoicePrefs(): VoicePrefs {
  const [p, setP] = useState(prefs);
  useEffect(() => {
    subs.add(setP);
    loadVoicePrefs().then(setP).catch(() => {});
    return () => { subs.delete(setP); };
  }, []);
  return p;
}

/** A app instalada tem as funções de voz desta versão. */
export function voiceSupported(): boolean {
  return Platform.OS === 'android' && !!Ponto && typeof Ponto.voiceState === 'function' && typeof Ponto.speakAsync === 'function';
}
export function recognitionAvailable(): boolean {
  try { return voiceSupported() && Ponto!.voiceAvailable(); } catch { return false; }
}

export type MicResult = 'ok' | 'denied' | 'blocked';
/** Pede o microfone só quando a pessoa quer falar. */
export async function ensureMic(): Promise<MicResult> {
  if (Platform.OS !== 'android') return 'denied';
  const P = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  try {
    if (await PermissionsAndroid.check(P)) return 'ok';
    const r = await PermissionsAndroid.request(P, {
      title: 'Microfone para o FDAIE',
      message: 'O FDAIE usa o microfone só enquanto o ouve. O que diz é transcrito pelo reconhecimento de fala do telefone.',
      buttonPositive: 'Permitir',
      buttonNegative: 'Agora não',
    });
    if (r === PermissionsAndroid.RESULTS.GRANTED) return 'ok';
    return r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
  } catch { return 'denied'; }
}
export async function hasMic(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try { return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO); } catch { return false; }
}

export const MIC_TEXT: Record<Exclude<MicResult, 'ok'>, string> = {
  denied: 'Sem acesso ao microfone não consigo ouvir. Toque de novo e escolha Permitir.',
  blocked: 'O microfone está bloqueado para o NOTHING. Autorize-o em Definições do Android, Apps, NOTHING, Autorizações.',
};

/** Código de erro de uma escuta (ver Voice.kt). */
export const errorCode = (e: unknown): string => String((e as { code?: string })?.code ?? 'error');

export function voiceErrorText(code: string): string {
  switch (code) {
    case 'empty': return 'Não ouvi nada.';
    case 'permission': return MIC_TEXT.blocked;
    case 'unavailable': return 'Este telefone não tem reconhecimento de fala em português. Instale ou active um serviço de voz em Definições do Android, Sistema, Idiomas e introdução, e tente de novo.';
    case 'network': return 'O reconhecimento de fala precisa de internet neste telefone. Ligue os dados ou o Wi-Fi, ou descarregue o português nas definições de voz do Android para ouvir sem rede.';
    case 'audio': return 'O microfone está ocupado por outra app. Termine a chamada ou a gravação e tente de novo.';
    case 'busy': return 'O reconhecimento de fala está ocupado. Tente de novo dentro de momentos.';
    default: return 'Não consegui ouvir agora. Tente de novo.';
  }
}

/** Uma escuta, com a língua e o silêncio das preferências. */
export function hear(silenceMs?: number): Promise<string> {
  if (!voiceSupported()) return Promise.reject(Object.assign(new Error('unsupported'), { code: 'unavailable' }));
  return Ponto!.listen(speechLang(prefs.lang), Math.round(silenceMs ?? prefs.silenceMs));
}

/** Nível do microfone de 0 a 1, a partir do RMS em dB do Android (cerca de -2 a 10). */
export function micLevel(): { level: number; partial: string; phase: string } {
  try {
    const st = Ponto!.voiceState();
    return { level: Math.max(0, Math.min(1, (st.rms + 2) / 11)), partial: st.partial, phase: st.phase };
  } catch { return { level: 0, partial: '', phase: 'idle' }; }
}

export function silence() { try { Ponto?.silence(); } catch {} }
export function cancelListening() { try { Ponto?.cancelListening(); } catch {} }

/** Texto próprio para ser dito: sem marcas de formatação, ligações nem símbolos. */
export function speechText(s: string): string {
  return s
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, '').replace(/[\u2600-\u27BF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Para respostas longas, a voz diz as duas primeiras frases e o resto fica no ecrã. */
export function shortForSpeech(s: string, max = 360): string {
  const t = speechText(s);
  if (t.length <= max) return t;
  const parts = t.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [t];
  const head = parts.slice(0, 2).join('').trim() || t.slice(0, max);
  return `${head} O resto está no ecrã.`;
}

const STOP = /^(obrigad[oa]|muito obrigad[oa]|obrigad[oa] fdaie|obrigad[oa] nothing|para|pare|parar|chega|adeus|tchau|ate logo|ate ja|sair|fechar|cancelar|e tudo|mais nada|nada|esquece|ja esta)$/;
/** Frases que terminam a conversa por voz ("obrigado", "pára"). */
export function isStopPhrase(t: string): boolean {
  return STOP.test(fold(t).replace(/[.!?,]+/g, '').replace(/\s+/g, ' ').trim());
}

/** Sim ou não dito por voz; null quando não se percebe. */
export function parseYesNo(t: string): boolean | null {
  const n = fold(t).replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(nao|n|cancela|cancelar|negativo|nem pensar|para|pare|espera|deixa|nao faz|nao pode|nao quero)\b/.test(n)) return false;
  if (/^(sim|s|claro|pode|podes|confirmo|confirmar|confirma|ok|okay|esta bem|ta bem|certo|avanca|faz|faz isso|isso|exacto|exato|afirmativo|vai|pode ser|com certeza)\b/.test(n)) return true;
  return null;
}

/** "Olá NOTHING" (com as formas que o reconhecimento costuma escrever); devolve o pedido que vem a seguir, tal como foi dito. */
export function wakeMatch(t: string): { rest: string } | null {
  const words = t.trim().split(/\s+/);
  const f = words.map((w) => fold(w).replace(/[.!?,]+/g, ''));
  const greet = /^(ola|hola|oi|ok|ei|hey)$/;
  const name = /^(nothing|nossing|nothin|notin|noting|nofing|nathing)$/;
  const rest = (from: number) => ({ rest: words.slice(from).join(' ').replace(/^[,.!?\s]+/, '').trim() });
  for (let i = 0; i < f.length - 1; i++) {
    if (!greet.test(f[i])) continue;
    if (name.test(f[i + 1])) return rest(i + 2);
    if ((f[i + 1] === 'no' || f[i + 1] === 'na') && f[i + 2] === 'thing') return rest(i + 3);
  }
  return null;
}

export type SpeakResult = 'done' | 'stopped' | 'error' | 'unavailable';

/** Fala já, a cortar o que estava a ser dito. */
export async function speakNow(text: string): Promise<SpeakResult> {
  const t = speechText(text);
  if (!t || !voiceSupported()) return 'unavailable';
  try { return await Ponto!.speakAsync(t, speechLang(prefs.lang), prefs.rate, true); } catch { return 'error'; }
}

/**
 * Fala por frases enquanto o texto chega. feed() recebe o texto acumulado; finish() fala o que falta
 * e espera que tudo seja dito. stop() corta a fala (interromper com um toque).
 */
export function createSpeaker() {
  let spoken = '';
  let stopped = false;
  const pending: Promise<SpeakResult>[] = [];
  const enqueue = (text: string) => {
    const t = speechText(text);
    if (!t || stopped || !voiceSupported()) return;
    pending.push(Ponto!.speakAsync(t, speechLang(prefs.lang), prefs.rate, false).catch(() => 'error' as SpeakResult));
  };
  const wait = async (): Promise<SpeakResult> => {
    const all = await Promise.all(pending);
    if (stopped || all.includes('stopped')) return 'stopped';
    if (all.includes('unavailable')) return 'unavailable';
    return all.includes('error') ? 'error' : 'done';
  };
  return {
    /** Texto acumulado do modelo: fala cada frase acabada. */
    feed(full: string) {
      if (stopped || !full.startsWith(spoken)) return;
      const rest = full.slice(spoken.length);
      let cut = -1;
      const re = /[.!?;:](?=\s)|\n/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(rest))) cut = m.index + 1;
      if (cut <= 0) return;
      const chunk = rest.slice(0, cut);
      if (speechText(chunk).length < 2) return;
      spoken += chunk;
      enqueue(chunk);
    },
    /** Fala uma frase inteira e espera que acabe (por exemplo, o que vai fazer antes de agir). */
    async say(text: string): Promise<SpeakResult> {
      enqueue(text);
      return wait();
    },
    /** Fala o que falta da resposta final e espera. */
    async finish(final: string): Promise<SpeakResult> {
      if (stopped) return 'stopped';
      if (!spoken) enqueue(shortForSpeech(final));
      else if (final.startsWith(spoken)) enqueue(final.slice(spoken.length));
      else if (!final.includes(spoken.trim())) enqueue(shortForSpeech(final));
      spoken = final;
      return wait();
    },
    wait,
    stop() { stopped = true; silence(); },
    /** Deixa de falar o que falta, sem cortar outra fala que já tenha começado. */
    abandon() { stopped = true; },
    get stopped() { return stopped; },
  };
}
export type Speaker = ReturnType<typeof createSpeaker>;

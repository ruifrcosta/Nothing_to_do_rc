// Ditado para o jogo Explica como FDAIE: o reconhecimento de fala do telefone pelo módulo nativo do NOTHING, quando
// existe. Sem ele (web, testes, telefones sem serviço de voz), a pessoa escreve ou usa o ditado do teclado.
import { PermissionsAndroid, Platform } from 'react-native';
import { Ponto } from '@nothing/native';

export function podeDitar(): boolean {
  try { return Platform.OS === 'android' && !!Ponto && typeof Ponto.listen === 'function' && Ponto.voiceAvailable(); } catch { return false; }
}

const ERROS: Record<string, string> = {
  empty: 'Não ouvi nada. Toque e fale de novo.',
  permission: 'O microfone está bloqueado. Autorize-o nas definições do Android.',
  unavailable: 'Este telefone não tem reconhecimento de fala em português. Pode escrever ou usar o ditado do teclado.',
  network: 'O reconhecimento de fala precisa de internet neste telefone.',
  audio: 'O microfone está ocupado por outra app.',
};

/** Uma escuta em português. Devolve o texto ou lança um erro com uma frase clara. */
export async function ditar(): Promise<string> {
  if (!podeDitar()) throw new Error(ERROS.unavailable);
  const P = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  if (!(await PermissionsAndroid.check(P))) {
    const r = await PermissionsAndroid.request(P, { title: 'Microfone para a Academia', message: 'A Academia usa o microfone só enquanto dita a sua explicação. O texto é transcrito pelo telefone.', buttonPositive: 'Permitir', buttonNegative: 'Agora não' });
    if (r !== PermissionsAndroid.RESULTS.GRANTED) throw new Error(ERROS.permission);
  }
  try { return await Ponto!.listen('pt-PT', 1600); } catch (e) {
    const code = String((e as { code?: string })?.code ?? '');
    throw new Error(ERROS[code] ?? 'Não consegui ouvir agora. Tente de novo.');
  }
}

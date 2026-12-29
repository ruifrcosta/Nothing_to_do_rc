// Partilha do resumo de um treino como imagem em pontos (gerada no telefone) pela folha de partilha do Android.
// Sem o módulo nativo (pré-visualização web ou versão antiga), partilha o mesmo resumo em texto.
import { Platform, Share } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import type { Theme } from '@nothing/core/theme';
import { NothingFicheiros } from '@nothing/native/ficheiros';
import { displayName, type WorkoutSession } from '../store';
import { summaryPng, base64 } from '../logica/png';
import { prsIn } from '../logica/registos';
import { workSets } from '../logica/progressao';
import { sessionMinutes, sessionSets, sessionVolume } from '../logica/volume';

const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const kg = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

export function summaryLines(s: WorkoutSession): string[] {
  return s.exercises.map((e) => {
    const w = workSets(e.sets);
    const best = w.reduce((a, b) => (b.kg * b.reps > a.kg * a.reps ? b : a), w[0] ?? e.sets[0]);
    if (!best) return displayName(e.ex);
    const detail = e.ex.kind === 'forca' ? `${w.length} X ${best.reps}${best.kg ? ` ${kg(best.kg)} KG` : ''}` : e.ex.kind === 'cardio' ? `${Math.round(best.seconds / 60)} MIN` : `${w.length} X ${best.seconds} S`;
    return `${displayName(e.ex)} ${detail}`;
  });
}

export function summaryText(s: WorkoutSession): string {
  const lines = summaryLines(s).map((l) => `- ${l.toLowerCase()}`);
  return [`${s.name}: ${sessionMinutes(s)} min, ${sessionSets(s)} séries, ${Math.round(sessionVolume(s))} kg de volume.`, ...lines, 'Registado no NOTHING Treino.'].join('\n');
}

export async function shareSession(s: WorkoutSession, theme: Theme) {
  const d = new Date(s.startedAt);
  try {
    if (Platform.OS === 'android' && NothingFicheiros && FS.cacheDirectory) {
      const png = summaryPng({
        title: s.name, date: `${d.getDate()} ${MES[d.getMonth()]} ${d.getFullYear()}`,
        minutes: sessionMinutes(s), volumeKg: sessionVolume(s), sets: sessionSets(s), prs: prsIn(s), lines: summaryLines(s),
      }, [theme.bg, theme.mode === 'dark' ? '#2A2A2A' : '#DDDDDD', theme.ink, theme.accent]);
      const file = `${FS.cacheDirectory}treino-${s.id}.png`;
      await FS.writeAsStringAsync(file, base64(png), { encoding: FS.EncodingType.Base64 });
      const uri = await FS.getContentUriAsync(file);
      if (NothingFicheiros.share([uri], 'Partilhar treino')) return;
    }
  } catch {}
  Share.share({ message: summaryText(s) }).catch(() => {});
}

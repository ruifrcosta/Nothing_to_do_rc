// Predefinições do Centro de som (decibéis em cinco frequências), partilhadas pelo ecrã e pelas ferramentas do FDAIE.
import { save } from '@nothing/core/storage';
import { fold } from '@nothing/core/launcher';
import { Ponto } from '@nothing/native';

export type Preset = { id: string; name: string; db: [number, number, number, number, number]; bass?: number; virt?: number };
export const REF_HZ = [60, 230, 910, 3600, 14000];
export const SOUND_PRESETS: Preset[] = [
  { id: 'normal', name: 'Normal', db: [0, 0, 0, 0, 0], bass: 0, virt: 0 },
  { id: 'graves', name: 'Graves', db: [6, 4, 0, 0, 1], bass: 500 },
  { id: 'voz', name: 'Voz', db: [-2, 0, 4, 3, 0] },
  { id: 'agudos', name: 'Agudos', db: [0, 0, 0, 4, 6] },
  { id: 'kizomba', name: 'Kizomba', db: [5, 3, 0, 1, 2], bass: 400 },
  { id: 'rock', name: 'Rock', db: [4, 2, -1, 2, 4] },
  { id: 'pop', name: 'Pop', db: [-1, 2, 4, 2, -1] },
  { id: 'classica', name: 'Clássica', db: [3, 1, 0, 2, 3] },
  { id: 'noite', name: 'Noite', db: [-2, -1, 1, 0, -3], virt: 300 },
  { id: 'filmes', name: 'Filmes', db: [4, 1, 1, 2, 3], virt: 600, bass: 300 },
];

/** dB da predefinição na frequência pedida, por interpolação em escala logarítmica. */
export function gainAt(p: Preset, hz: number) {
  const x = Math.log10(Math.max(20, hz));
  const xs = REF_HZ.map((f) => Math.log10(f));
  if (x <= xs[0]) return p.db[0];
  if (x >= xs[xs.length - 1]) return p.db[p.db.length - 1];
  for (let i = 0; i < xs.length - 1; i++) {
    if (x >= xs[i] && x <= xs[i + 1]) return p.db[i] + ((x - xs[i]) / (xs[i + 1] - xs[i])) * (p.db[i + 1] - p.db[i]);
  }
  return 0;
}

/** Aplica uma predefinição (também usado pelo FDAIE). Devolve o nome aplicado, ou null. */
export function applySoundPreset(query: string): string | null {
  if (!Ponto) return null;
  const p = SOUND_PRESETS.find((x) => x.id === fold(query) || fold(x.name) === fold(query) || fold(x.name).startsWith(fold(query)));
  if (!p) return null;
  try {
    Ponto.soundEnable(true);
    const info = Ponto.soundInfo();
    for (const b of info.bands) Ponto.soundBand(b.index, Math.round(Math.max(info.min, Math.min(info.max, gainAt(p, b.hz) * 100))));
    if (info.bassSupported) Ponto.soundBass(p.bass ?? 0);
    if (info.virtualizerSupported) Ponto.soundVirtualizer(p.virt ?? 0);
    save('sound:preset', p.id);
    return p.name;
  } catch { return null; }
}

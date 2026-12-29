// Ferramentas do FDAIE no Centro de som: ver o estado do equalizador e aplicar uma predefinição.
// Aplicar guarda as bandas, os graves e o som envolvente anteriores, para desfazer exactamente.
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { SOUND_PRESETS, applySoundPreset } from './presets';

const APP = 'sound';
const ok = (text: string, data?: unknown, undo?: ToolResult['undo']): ToolResult => ({ ok: true, text, ...(data !== undefined ? { data } : {}), ...(undo ? { undo } : {}) });
const fail = (text: string): ToolResult => ({ ok: false, text });
const UNAVAILABLE = 'O Centro de som só funciona na app instalada num telefone Android com os efeitos de som do sistema.';

registerTool({
  name: 'som.equalizador.ver',
  app: APP,
  description: 'Estado do equalizador do telefone e as predefinições que se podem aplicar.',
  params: {},
  risk: 'read',
  run: async () => {
    const names = SOUND_PRESETS.map((p) => p.name);
    if (!Ponto) return ok(`${UNAVAILABLE} Predefinições: ${names.join(', ')}.`, { disponivel: false, predefinicoes: names });
    try {
      const info = Ponto.soundInfo();
      if (!info.available) return ok(`${info.error ?? UNAVAILABLE} Predefinições: ${names.join(', ')}.`, { disponivel: false, predefinicoes: names });
      const id = await load<string | null>('sound:preset', null);
      const current = SOUND_PRESETS.find((p) => p.id === id)?.name ?? null;
      return ok(`Equalizador ${info.enabled ? 'ligado' : 'desligado'}${current ? `, predefinição ${current}` : ''}. Predefinições: ${names.join(', ')}.`, {
        disponivel: true, ligado: info.enabled, predefinicao: current, predefinicoes: names, graves: info.bassSupported ? info.bass : null,
      });
    } catch { return fail(UNAVAILABLE); }
  },
});

registerTool({
  name: 'som.predefinicao.aplicar',
  app: APP,
  description: 'Aplica uma predefinição de som ao telefone, por exemplo Graves, Voz, Kizomba, Filmes ou Normal.',
  params: {
    nome: { type: 'string', description: `Nome da predefinição: ${SOUND_PRESETS.map((p) => p.name).join(', ')}.`, required: true },
  },
  risk: 'write',
  run: async (a) => {
    if (!Ponto) return fail(UNAVAILABLE);
    let before: ReturnType<NonNullable<typeof Ponto>['soundInfo']>;
    try { before = Ponto.soundInfo(); } catch { return fail(UNAVAILABLE); }
    if (!before.available) return fail(before.error ?? UNAVAILABLE);
    const prevId = await load<string | null>('sound:preset', null);
    const name = applySoundPreset(String(a.nome ?? ''));
    if (!name) return fail('Não foi possível aplicar essa predefinição.');
    return ok(`Predefinição ${name} aplicada.`, { predefinicao: name }, async () => {
      const P = Ponto;
      if (!P) return;
      try {
        P.soundEnable(before.enabled);
        for (const b of before.bands) P.soundBand(b.index, b.level);
        if (before.bassSupported) P.soundBass(before.bass);
        if (before.virtualizerSupported) P.soundVirtualizer(before.virtualizer);
        await save('sound:preset', prevId);
      } catch {}
    });
  },
});

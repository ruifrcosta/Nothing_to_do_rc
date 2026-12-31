// Ferramentas do FDAIE no Centro de som: ver o estado, aplicar uma predefinição ou um perfil guardado, ligar e desligar.
// Aplicar guarda as bandas, os graves e o som envolvente anteriores, para desfazer exactamente.
import { Ponto } from '@nothing/native';
import { load, save } from '@nothing/core/storage';
import { registerTool, type ToolResult } from '@nothing/services/agente/tools';
import { SOUND_PRESETS, applySoundPreset } from './presets';
import { limparPerfis, niveisPara } from './logica';

const PERFIS_KEY = 'sound:profiles';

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

type Info = ReturnType<NonNullable<typeof Ponto>['soundInfo']>;
/** Repõe exactamente o estado lido antes de uma mudança (para desfazer). */
async function restore(before: Info, prevId: string | null) {
  const P = Ponto;
  if (!P) return;
  try {
    P.soundEnable(before.enabled);
    for (const b of before.bands) P.soundBand(b.index, b.level);
    if (before.bassSupported) P.soundBass(before.bass);
    if (before.virtualizerSupported) P.soundVirtualizer(before.virtualizer);
    if (before.loudnessSupported) P.soundLoudness(before.loudness);
    await save('sound:preset', prevId);
  } catch {}
}

registerTool({
  name: 'som.equalizador.ligar',
  app: APP,
  description: 'Liga ou desliga o equalizador e os efeitos de som do telefone.',
  params: { ligado: { type: 'boolean', description: 'true para ligar, false para desligar.', required: true } },
  risk: 'write',
  run: async (a) => {
    if (!Ponto) return fail(UNAVAILABLE);
    let before: Info;
    try { before = Ponto.soundInfo(); } catch { return fail(UNAVAILABLE); }
    if (!before.available) return fail(before.error ?? UNAVAILABLE);
    const on = a.ligado === true || a.ligado === 'true';
    try { Ponto.soundEnable(on); } catch { return fail('Não foi possível mudar o equalizador.'); }
    return ok(on ? 'Equalizador ligado.' : 'Equalizador desligado.', { ligado: on }, async () => { try { Ponto?.soundEnable(before.enabled); } catch {} });
  },
});

registerTool({
  name: 'som.perfil.aplicar',
  app: APP,
  description: 'Aplica um perfil de som guardado pela pessoa no Centro de som (por exemplo Auscultadores ou Carro).',
  params: { nome: { type: 'string', description: 'Nome do perfil guardado.', required: true } },
  risk: 'write',
  run: async (a) => {
    if (!Ponto) return fail(UNAVAILABLE);
    const perfis = limparPerfis(await load<unknown>(PERFIS_KEY, []));
    const q = String(a.nome ?? '').trim().toLowerCase();
    const p = perfis.find((x) => x.name.toLowerCase() === q) ?? perfis.find((x) => x.name.toLowerCase().startsWith(q));
    if (!p) return fail(perfis.length ? `Não há um perfil com esse nome. Perfis: ${perfis.map((x) => x.name).join(', ')}.` : 'Ainda não há perfis guardados no Centro de som.');
    let before: Info;
    try { before = Ponto.soundInfo(); } catch { return fail(UNAVAILABLE); }
    if (!before.available) return fail(before.error ?? UNAVAILABLE);
    const prevId = await load<string | null>('sound:preset', null);
    try {
      Ponto.soundEnable(true);
      for (const n of niveisPara(p.points, before.bands, before.min, before.max)) Ponto.soundBand(n.index, n.level);
      if (before.bassSupported) Ponto.soundBass(p.bass);
      if (before.virtualizerSupported) Ponto.soundVirtualizer(p.virt);
      if (before.loudnessSupported) Ponto.soundLoudness(p.loud);
      await save('sound:preset', null);
    } catch { return fail('Não foi possível aplicar o perfil.'); }
    return ok(`Perfil ${p.name} aplicado.`, { perfil: p.name }, () => restore(before, prevId));
  },
});

import React, { memo, useMemo } from 'react';
import { useTheme } from '@nothing/core/theme';
import { Pressable, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { T, tap } from '@nothing/ui/componentes';
import { catalogoActual } from '@nothing/services/gerador/catalogo';
import { comporPorRegras } from '@nothing/services/gerador/compor';
import { validarEspec } from '@nothing/services/gerador/validar';
import { conceitosDaEspec } from '@nothing/services/gerador/aprender';
import { SIZE_IDS, registerWidget, sizeIdOf, type SizeId, type WProps, type WidgetOpts } from '../home/widgetRegistry';
import { usePress, useIsPreview } from '../home/ecra/base';
import type { Espec } from '@nothing/services/gerador/espec';
import { lerBiblioteca, aoMudar, registarObservacoes, registarUso, useBiblioteca } from '@nothing/services/gerador/store';
import type { Guardado } from '@nothing/services/gerador/aprender';
import { GeneratedWidget } from './GeneratedWidget';
import { tLauncher } from '../i18n';

/*
 * Os widgets gerados no ecrã inicial, pelo registo de widgets (launcher/home/widgetRegistry.ts):
 * - tipo 'gerado': a especificação fica em cada instância (opts.espec), ou vem do pedido escrito nas Definições do
 *   widget (opts.pedido), ou de um widget da biblioteca (opts.guardado);
 * - um tipo 'gerado.<id>' por widget da biblioteca, para aparecer com o seu nome na folha de adicionar.
 */

export const TIPO = 'gerado';

/** Especificação de uma instância: a guardada nela, a da biblioteca ou a composta pelo pedido. Sempre validada. */
export function especDeOpcoes(opts: WidgetOpts, biblioteca: Guardado[]): Espec | null {
  const cat = catalogoActual();
  if (opts.espec) { const v = validarEspec(opts.espec, cat); if (v.ok) return v.espec; }
  if (typeof opts.guardado === 'string') { const g = biblioteca.find((x) => x.id === opts.guardado); if (g) { const v = validarEspec(g.espec, cat); if (v.ok) return v.espec; } }
  if (typeof opts.pedido === 'string' && opts.pedido.trim()) return comporPorRegras(opts.pedido, cat).espec;
  return null;
}

function Convite({ compacto }: { compacto: boolean }) {
  const { theme } = useTheme();
  const { go } = useNav();
  const press = usePress();
  return (
    <Pressable onPress={() => { tap('light'); go('gerador', 'index', { criar: true }); }} onLongPress={press.onLongPress} onPressOut={press.onPressOut} delayLongPress={press.delayLongPress ?? 350}
      accessibilityRole="button" accessibilityLabel={tLauncher('gerador_inicio.criar_widget_pedido')} accessibilityHint={tLauncher('gerador_inicio.descreva_quer_ver_fdaie')}
      style={{ flex: 1, padding: 16, justifyContent: 'center', gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: i === 0 ? theme.accent : theme.line }} />)}</View>
      <T size={compacto ? 13 : 15} weight="600" numberOfLines={2}>{tLauncher('gerador_inicio.widget_pedido')}</T>
      {!compacto && <T size={12} muted numberOfLines={2}>{tLauncher('gerador_inicio.toque_descreva_quer_ver')}</T>}
    </Pressable>
  );
}

const GeradoNoInicio = memo(function GeradoNoInicio({ width, height, opts, w, h, preview }: WProps) {
  const biblioteca = useBiblioteca();
  const press = usePress();
  const emPrevia = useIsPreview() || !!preview;
  const espec = useMemo(() => especDeOpcoes(opts ?? {}, biblioteca), [opts, biblioteca]);
  if (!espec) return <Convite compacto={w < 2 || h < 2} />;
  const guardado = typeof opts?.guardado === 'string' ? opts.guardado : null;
  return (
    <GeneratedWidget spec={espec} size={{ width, height }} semFundo activo={!emPrevia} titulo={h >= 3 && height >= 220}
      aoTocarSemLargar={press.onLongPress}
      aoAgir={(r) => {
        if (r.estado !== 'feito') return;
        if (guardado) registarUso(guardado).catch(() => {});
        registarObservacoes(conceitosDaEspec(espec).map((c) => ({ at: Date.now(), c }))).catch(() => {});
      }} />
  );
});

/** Tamanhos propostos para uma especificação: o seu e os maiores que ainda fazem sentido. */
function tamanhosDe(e: Espec): SizeId[] {
  const base = sizeIdOf(e.tamanho.w, e.tamanho.h);
  const maiores = SIZE_IDS.filter((s) => { const [w, h] = s.split('x').map(Number); return w >= e.tamanho.w && h >= e.tamanho.h; });
  return [...new Set([base, ...maiores])].filter((s) => SIZE_IDS.includes(s));
}

let removerGuardados: (() => void)[] = [];
let ligado = false;

/**
 * Regista o tipo 'gerado' e um tipo por widget da biblioteca. Pode chamar-se várias vezes; os tipos da biblioteca
 * acompanham as mudanças (guardar, apagar).
 */
export function registarWidgetsGerados() {
  registerWidget({
    type: TIPO, get label() { return tLauncher('gerador_inicio.widget_pedido'); }, family: 'fdaie', sizes: [...SIZE_IDS], defaultSize: '2x2', render: GeradoNoInicio,
    description: tLauncher('gerador_inicio.descreva_quer_ver_fdaie_2'),
    keywords: ['gerado', 'pedido', 'personalizado', 'criar', 'jejum', tLauncher('gerador_inicio.agua'), 'agenda'],
    settings: [{ key: 'pedido', get label() { return tLauncher('gerador_inicio.quer_ver'); }, kind: 'texto', get placeholder() { return tLauncher('gerador_inicio.jejum_agua_lado_lado'); }, max: 120, get hint() { return tLauncher('gerador_inicio.usado_quando_widget_nao'); } }],
    heavy: true, legacyPresets: true, min: [1, 1], max: [4, 4], apps: ['gerador'],
  });
  if (ligado) return;
  ligado = true;
  const sincronizar = () => {
    lerBiblioteca().then((lista) => {
      removerGuardados.forEach((f) => f());
      removerGuardados = lista.map((g) => {
        const tamanhos = tamanhosDe(g.espec);
        const Render = (p: WProps) => <GeradoNoInicio {...p} opts={{ ...(p.opts ?? {}), guardado: g.id }} />;
        return registerWidget({
          type: `${TIPO}.${g.id}`, label: g.espec.titulo, family: 'fdaie', sizes: tamanhos, defaultSize: tamanhos[0], render: Render,
          description: g.pedido ? tLauncher('gerador_inicio.criado_pedido', { pedido: g.pedido }).slice(0, 90) : tLauncher('gerador_inicio.criado_pedido_2'), keywords: ['gerado', 'biblioteca'], heavy: true, legacyPresets: true,
          min: [g.espec.tamanho.w, g.espec.tamanho.h], max: [4, 4], apps: ['gerador'],
        });
      });
    }).catch(() => {});
  };
  sincronizar();
  aoMudar(sincronizar);
}

// ------------------------------------------------------------------ pôr no início a partir do gerador

/** Função do ecrã inicial que junta um widget com opções (definida por quem gere as páginas). */
export type JuntarAoInicio = (tipo: string, opts: WidgetOpts, tamanho: { w: number; h: number }) => Promise<boolean> | boolean;
let juntar: JuntarAoInicio | null = null;
/** Chamado pelo ecrã inicial para o gerador poder pôr widgets nas páginas. */
export function definirJuntarAoInicio(fn: JuntarAoInicio | null) { juntar = fn; }
export const podeJuntarAoInicio = () => !!juntar;

/** Põe um widget gerado no início, com a especificação guardada na instância. */
export async function porNoInicio(espec: Espec, o: { guardado?: string; pedido?: string } = {}): Promise<boolean> {
  if (!juntar) return false;
  try { return !!(await juntar(TIPO, { espec, ...(o.guardado ? { guardado: o.guardado } : {}), ...(o.pedido ? { pedido: o.pedido } : {}) }, espec.tamanho)); } catch { return false; }
}

/** Texto curto para quando o ecrã inicial ainda não aceita widgets vindos do gerador. */
export const COMO_JUNTAR = 'Guardado na biblioteca. No ecrã inicial: editar, juntar widget, FDAIE, e escolha-o pelo nome.';


import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { T, surfaceStyle, tap } from '@nothing/ui/componentes';
import { isReduced } from '@nothing/ui/motion';
import { eContentor, NOME_PECA, type Espec, type No } from '@nothing/services/gerador/espec';
import { tamanhoMinimo } from '@nothing/services/gerador/validar';
import { formatarNumero, resolver, rotuloAcessivel, type Leituras, type Valor } from '@nothing/services/gerador/ligacoes';
import { infoMetrica, useLeituras, useRelogio } from './dados';
import { executarAccao, type ResultadoAccao } from './accoes';
import { AnelPontos, BarrasPontos, Matriz, Rotulo, TendenciaPontos, caps } from './pecas';
import { tLauncher } from '../i18n';

/*
 * Desenho seguro de uma especificação gerada: só os componentes conhecidos (o resto é ignorado), cores e cantos do
 * tema, leituras partilhadas, relógios partilhados, rótulos para o leitor de ecrã e menos movimento quando pedido.
 * As acções passam pelo motor do agente (accoes.ts). Em Ajustar, tocar numa peça escolhe-a em vez de agir.
 */

export type Tamanho = { width: number; height: number };
export type Edicao = { seleccionado: number[] | null; aoTocar: (caminho: number[]) => void };

type Props = {
  spec: Espec;
  size: Tamanho;
  modo?: 'widget' | 'painel';
  /** Lê os dados (desligado nas miniaturas que só mostram a forma). */
  activo?: boolean;
  edicao?: Edicao;
  /** Toque sem largar passa ao ecrã inicial (editar, mover). */
  aoTocarSemLargar?: () => void;
  /** Mostra o título (por omissão, quando há altura para ele). */
  titulo?: boolean;
  /** Sem a superfície do cartão (o ecrã inicial já a desenha). */
  semFundo?: boolean;
  /** Chamado depois de cada acção, com o resultado (por exemplo para aprender o que é usado). */
  aoAgir?: (r: ResultadoAccao) => void;
};

type Ctx = { activo: boolean; leituras: Leituras; agora: number; actualizar: () => void; edicao?: Edicao; aoTocarSemLargar?: () => void; aoAgir?: (r: ResultadoAccao) => void; chave: string; painel: boolean; importado: boolean };

const GAP = 8;

function iguais(a: number[] | null | undefined, b: number[]) { return !!a && a.length === b.length && a.every((x, i) => x === b[i]); }

/** Peso de cada peça na altura de uma coluna: anéis, números e gráficos crescem; botões e interruptores ficam baixos. */
const PESO: Partial<Record<No['t'], number>> = { anel: 1.6, temporizador: 1.6, numero: 1.4, barras: 1.4, tendencia: 1.4, lista: 2, texto: 1, botao: 1, interruptor: 1 };
const pesoAltura = (f: No) => (eContentor(f) ? tamanhoMinimo(f).h * 1.4 : PESO[f.t] ?? 1);

/** Caixas dos filhos de um contentor, pela regra do formato (linha em partes iguais, coluna proporcional ao mínimo). */
function caixas(n: Extract<No, { filhos: No[] }>, w: number, h: number, gap: number): Tamanho[] {
  const k = n.filhos.length;
  if (n.t === 'linha') return n.filhos.map(() => ({ width: (w - gap * (k - 1)) / k, height: h }));
  if (n.t === 'coluna') {
    const pesos = n.filhos.map(pesoAltura);
    const soma = pesos.reduce((a, x) => a + x, 0) || 1;
    return pesos.map((p) => ({ width: w, height: ((h - gap * (k - 1)) * p) / soma }));
  }
  if (n.t === 'grelha') {
    const c = Math.min(n.colunas ?? 2, k);
    const r = Math.ceil(k / c);
    return n.filhos.map(() => ({ width: (w - gap * (c - 1)) / c, height: (h - gap * (r - 1)) / r }));
  }
  return n.filhos.map(() => ({ width: w, height: h }));
}

function Arvore({ no, caminho, w, h, ctx }: { no: No; caminho: number[]; w: number; h: number; ctx: Ctx }) {
  const { theme } = useTheme();
  const gap = theme.sp(GAP);
  if (eContentor(no)) {
    const cx = caixas(no, w, h, gap);
    if (no.t === 'pilha') {
      return (
        <View style={{ width: w, height: h }}>
          {no.filhos.map((f, i) => <View key={i} style={{ position: 'absolute', left: 0, top: 0 }}><Arvore no={f} caminho={[...caminho, i]} w={w} h={h} ctx={ctx} /></View>)}
        </View>
      );
    }
    if (no.t === 'grelha') {
      return (
        <View style={{ width: w, height: h, flexDirection: 'row', flexWrap: 'wrap', gap }}>
          {no.filhos.map((f, i) => <Arvore key={i} no={f} caminho={[...caminho, i]} w={cx[i].width} h={cx[i].height} ctx={ctx} />)}
        </View>
      );
    }
    const linha = no.t === 'linha';
    return (
      <View style={{ width: w, height: h, flexDirection: linha ? 'row' : 'column', gap }}>
        {no.filhos.map((f, i) => <Arvore key={i} no={f} caminho={[...caminho, i]} w={cx[i].width} h={cx[i].height} ctx={ctx} />)}
      </View>
    );
  }
  const valor = resolver(no, ctx.leituras, ctx.agora, infoMetrica);
  const sel = ctx.edicao ? iguais(ctx.edicao.seleccionado, caminho) : false;
  const corpo = <Folha no={no} valor={valor} w={w} h={h} ctx={ctx} caminho={caminho} />;
  if (ctx.edicao) {
    return (
      <Pressable onPress={() => { tap('select'); ctx.edicao!.aoTocar(caminho); }} accessibilityRole="button" accessibilityState={{ selected: sel }}
        accessibilityLabel={tLauncher('gerador_widget.tocar_ajustar', { v: NOME_PECA[no.t], v2: rotuloAcessivel(no, valor) })}
        style={{ width: w, height: h, borderRadius: theme.r.m, borderWidth: sel ? 2 : 1, borderStyle: sel ? 'solid' : 'dashed', borderColor: sel ? theme.accent : theme.line }}>
        <View pointerEvents="none" style={{ flex: 1, padding: 2 }}>{corpo}</View>
      </Pressable>
    );
  }
  return corpo;
}

/** Entrada suave de um valor novo (sem movimento quando reduzido). */
function useEntrada(chave: string) {
  const v = useRef(new Animated.Value(1)).current;
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (isReduced()) return;
    v.setValue(0.35);
    Animated.timing(v, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [chave, v]);
  return v;
}

const Folha = memo(function Folha({ no, valor, w, h, ctx, caminho }: { no: No; valor: Valor; w: number; h: number; ctx: Ctx; caminho: number[] }) {
  const { theme } = useTheme();
  const rotulo = 'rotulo' in no ? no.rotulo : undefined;
  const opac = useEntrada(valor.k === 'numero' || valor.k === 'progresso' ? valor.texto : valor.k);
  const a11y = rotuloAcessivel(no, valor);
  const caixa = { width: w, height: h, overflow: 'hidden' as const };
  const comRotulo = h >= 48 && !!rotulo;

  switch (no.t) {
    case 'numero': {
      const texto = valor.k === 'numero' ? valor.texto : valor.k === 'texto' ? valor.texto : valor.k === 'nada' ? (valor.texto || '-') : '-';
      const unidade = valor.k === 'numero' ? valor.unidade : undefined;
      const altNum = Math.max(14, (comRotulo ? h - 20 : h) * 0.62);
      return (
        <Animated.View accessible accessibilityLabel={a11y} style={[caixa, { justifyContent: 'space-between', opacity: opac }]}>
          {comRotulo ? <Rotulo>{rotulo}</Rotulo> : <View />}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Matriz texto={texto} altura={Math.min(altNum, 64)} largura={w - (unidade ? 28 : 0)} />
            {unidade && texto !== 'Sem dados' ? <T size={12} muted style={{ marginBottom: 1 }}>{unidade}</T> : null}
          </View>
        </Animated.View>
      );
    }
    case 'anel': {
      const v = valor.k === 'progresso' ? valor : null;
      const lado = Math.max(36, Math.min(w, comRotulo ? h - 18 : h));
      return (
        <View accessible accessibilityLabel={a11y} style={[caixa, { alignItems: 'center', justifyContent: 'center', gap: 2 }]}>
          <AnelPontos tamanho={lado} fraccao={v?.fraccao ?? 0} vivo={!!v && v.fraccao > 0 && v.fraccao < 1}>
            <Animated.View style={{ alignItems: 'center', opacity: opac }}>
              <Matriz texto={v?.texto ?? '-'} altura={lado * 0.24} largura={lado * 0.6} />
              {v?.unidade && lado >= 64 ? <T size={10.5} muted style={{ lineHeight: 13 }}>{v.meta ? `de ${formatarNumero(v.meta)} ${v.unidade}` : v.unidade}</T> : null}
            </Animated.View>
          </AnelPontos>
          {comRotulo ? <Rotulo>{rotulo}</Rotulo> : null}
        </View>
      );
    }
    case 'barras':
    case 'tendencia': {
      const valores = valor.k === 'serie' ? valor.valores : [];
      const ultimo = valor.k === 'serie' && valor.ultimo !== null ? formatarNumero(valor.ultimo, 1) : null;
      const alto = h - (comRotulo || ultimo ? 20 : 0);
      return (
        <View accessible accessibilityLabel={a11y} style={[caixa, { justifyContent: 'space-between' }]}>
          {(comRotulo || ultimo) ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Rotulo>{rotulo ?? ''}</Rotulo>
              {ultimo ? <T size={11} style={{ color: theme.accent }}>{ultimo}</T> : null}
            </View>
          ) : null}
          {valores.some((x) => x > 0)
            ? (no.t === 'barras' ? <BarrasPontos valores={valores} largura={w} altura={alto} /> : <TendenciaPontos valores={valores} largura={w} altura={alto} />)
            : <T size={12} muted>{tLauncher('gerador_widget.ainda_sem_dados')}</T>}
        </View>
      );
    }
    case 'lista': {
      const itens = valor.k === 'itens' ? valor.itens : [];
      const linha = 22;
      const cabem = Math.max(1, Math.floor((h - (comRotulo ? 18 : 0)) / linha));
      return (
        <View accessible accessibilityLabel={a11y} style={[caixa, { gap: 2 }]}>
          {comRotulo ? <Rotulo destaque={itens.length > 0}>{rotulo}</Rotulo> : null}
          {itens.length ? itens.slice(0, cabem).map((it, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: linha }}>
              {it.detalhe ? <T size={11.5} muted style={{ width: 46, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{it.detalhe}</T> : <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.ink, marginHorizontal: 2 }} />}
              <T size={13.5} numberOfLines={1} style={{ flex: 1 }}>{it.titulo}</T>
            </View>
          )) : <T size={12.5} muted numberOfLines={Math.max(1, cabem)}>{valor.k === 'itens' ? valor.vazio : tLauncher('gerador_widget.ler')}</T>}
        </View>
      );
    }
    case 'texto': {
      const texto = valor.k === 'texto' ? valor.texto : valor.k === 'nada' ? valor.texto || tLauncher('gerador_widget.ler') : '';
      const tam = no.tam === 'g' ? 22 : no.tam === 'p' ? 13 : 16;
      const linhas = Math.max(1, Math.floor(h / (tam * 1.4)));
      return (
        <View accessible accessibilityLabel={a11y} style={[caixa, { justifyContent: 'center' }]}>
          <T size={tam} numberOfLines={linhas} weight={no.tam === 'g' ? '600' : undefined}>{texto}</T>
        </View>
      );
    }
    case 'botao': return <Botao rotulo={no.rotulo} accao={no.accao} w={w} h={h} ctx={ctx} />;
    case 'interruptor': return <Interruptor no={no} valor={valor} w={w} h={h} ctx={ctx} />;
    case 'temporizador': return <Temporizador no={no} w={w} h={h} ctx={ctx} chave={`${ctx.chave}:${caminho.join('.')}`} />;
    default: return null;
  }
});

function useAccao(ctx: Ctx) {
  const [estado, setEstado] = useState<{ k: 'livre' } | { k: 'a fazer' } | { k: 'fim'; r: ResultadoAccao; at: number }>({ k: 'livre' });
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);
  useEffect(() => {
    if (estado.k !== 'fim') return;
    const id = setTimeout(() => { if (vivo.current) setEstado({ k: 'livre' }); }, estado.r.estado === 'feito' && estado.r.desfazer ? 6000 : 3500);
    return () => clearTimeout(id);
  }, [estado]);
  const correr = async (accao: Parameters<typeof executarAccao>[0], rotulo: string) => {
    if (estado.k === 'a fazer' || ctx.edicao || !ctx.activo) return;
    tap('light');
    setEstado({ k: 'a fazer' });
    const r = await executarAccao(accao, rotulo, { importado: ctx.importado });
    if (!vivo.current) return;
    tap(r.estado === 'feito' ? 'success' : r.estado === 'fdaie' ? 'select' : 'warn');
    setEstado({ k: 'fim', r, at: Date.now() });
    ctx.aoAgir?.(r);
    if (r.estado === 'feito') ctx.actualizar();
  };
  const desfazer = async () => {
    if (estado.k !== 'fim' || estado.r.estado !== 'feito' || !estado.r.desfazer) return;
    const d = estado.r.desfazer;
    setEstado({ k: 'a fazer' });
    try { await d(); } catch {}
    if (!vivo.current) return;
    setEstado({ k: 'fim', r: { estado: 'falhou', texto: tLauncher('gerador_widget.desfeito') }, at: Date.now() });
    ctx.actualizar();
  };
  return { estado, correr, desfazer };
}

const textoFim = (r: ResultadoAccao) => (r.estado === 'feito' ? tLauncher('gerador_widget.feito') : r.estado === 'fdaie' ? tLauncher('gerador_widget.confirme_fdaie') : r.texto);

function Botao({ rotulo, accao, w, h, ctx }: { rotulo: string; accao: { ferramenta: string; args?: Record<string, string | number | boolean> }; w: number; h: number; ctx: Ctx }) {
  const { theme } = useTheme();
  const { estado, correr, desfazer } = useAccao(ctx);
  const alt = Math.max(36, Math.min(h, 52));
  const fim = estado.k === 'fim' ? estado.r : null;
  const label = estado.k === 'a fazer' ? tLauncher('gerador_widget.fazer_2') : fim ? textoFim(fim) : rotulo;
  return (
    <View style={{ width: w, height: h, justifyContent: 'center', gap: 4 }}>
      <Pressable onPress={() => correr(accao, rotulo)} onLongPress={ctx.aoTocarSemLargar} delayLongPress={350} disabled={estado.k === 'a fazer'}
        accessibilityRole="button" accessibilityLabel={rotulo} accessibilityHint={fim ? fim.texto : undefined} accessibilityState={{ busy: estado.k === 'a fazer' }}
        style={({ pressed }) => ({ height: alt, borderRadius: theme.r.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: fim?.estado === 'feito' ? theme.accent : theme.invert, opacity: estado.k === 'a fazer' ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <T size={13.5} weight="600" numberOfLines={1} style={{ color: fim?.estado === 'feito' ? theme.accentInk : theme.onInvert }}>{label}</T>
      </Pressable>
      {fim?.estado === 'feito' && fim.desfazer && h >= alt + 22 ? (
        <Pressable onPress={desfazer} accessibilityRole="button" accessibilityLabel={tLauncher('gerador_widget.desfazer')} hitSlop={8} style={{ alignSelf: 'center', minHeight: 20, justifyContent: 'center' }}>
          <T size={12} style={[caps, { color: theme.accent }]}>{tLauncher('gerador_widget.desfazer')}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

function Interruptor({ no, valor, w, h, ctx }: { no: Extract<No, { t: 'interruptor' }>; valor: Valor; w: number; h: number; ctx: Ctx }) {
  const { theme } = useTheme();
  const { estado, correr } = useAccao(ctx);
  const est = valor.k === 'estado' ? valor : null;
  const ligado = !!est?.ligado;
  const disponivel = !!est && est.disponivel && est.ligado !== null;
  const ocupado = estado.k === 'a fazer';
  const fim = estado.k === 'fim' ? estado.r : null;
  return (
    <Pressable disabled={!disponivel || ocupado} onPress={() => (ligado ? correr(no.desligar, tLauncher('gerador_widget.desligar', { rotulo: no.rotulo })) : correr(no.ligar, tLauncher('gerador_widget.ligar', { rotulo: no.rotulo })))}
      onLongPress={ctx.aoTocarSemLargar} delayLongPress={350}
      accessibilityRole="switch" accessibilityLabel={no.rotulo} accessibilityState={{ checked: ligado, disabled: !disponivel, busy: ocupado }} accessibilityHint={!disponivel && est ? est.texto : fim?.texto}
      style={{ width: w, height: h, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T size={14} weight="500" numberOfLines={1}>{no.rotulo}</T>
        {h >= 44 ? <T size={11.5} muted numberOfLines={1}>{fim ? textoFim(fim) : !est ? tLauncher('gerador_widget.ler') : !disponivel ? est.texto : ligado ? tLauncher('gerador_widget.ligado') : tLauncher('gerador_widget.desligado')}</T> : null}
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, padding: 4, justifyContent: 'center', backgroundColor: ligado ? theme.accent : 'transparent', borderWidth: Math.max(1, theme.stroke), borderColor: ligado ? theme.accent : theme.line, opacity: disponivel ? (ocupado ? 0.6 : 1) : 0.35 }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: ligado ? theme.accentInk : theme.ink, alignSelf: ligado ? 'flex-end' : 'flex-start' }} />
      </View>
    </Pressable>
  );
}

// Estado dos temporizadores: sobrevive a redesenhos e à troca de página, não ao fecho da app (o Relógio trata disso).
const temporizadores = new Map<string, { fim: number | null; resta: number }>();

function Temporizador({ no, w, h, ctx, chave }: { no: Extract<No, { t: 'temporizador' }>; w: number; h: number; ctx: Ctx; chave: string }) {
  const { theme } = useTheme();
  const total = no.minutos * 60000;
  const [st, setSt] = useState(() => temporizadores.get(chave) ?? { fim: null, resta: total });
  const [, forcar] = useState(0);
  useEffect(() => { temporizadores.set(chave, st); }, [chave, st]);
  useRelogio(st.fim ? 1000 : null, () => forcar((x) => x + 1));
  const resta = st.fim ? Math.max(0, st.fim - Date.now()) : st.resta;
  useEffect(() => { if (st.fim && resta <= 0) { tap('success'); setSt({ fim: null, resta: total }); } }, [resta, st.fim, total]);
  const mm = Math.floor(resta / 60000); const ss = Math.floor((resta % 60000) / 1000);
  const texto = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  const comecar = () => {
    if (ctx.edicao || !ctx.activo) return;
    tap('light');
    setSt({ fim: Date.now() + resta, resta });
    // O Relógio do NOTHING toca no fim mesmo com a app fechada (acção de escrita, com Desfazer).
    if (no.accao && resta === total) executarAccao(no.accao, tLauncher('gerador_widget.minutos', { v: no.rotulo ?? tLauncher('gerador_widget.temporizador'), minutos: no.minutos }), { importado: ctx.importado }).then((r) => ctx.aoAgir?.(r)).catch(() => {});
  };
  const pausar = () => { tap('light'); setSt({ fim: null, resta }); };
  const repor = () => { tap('select'); setSt({ fim: null, resta: total }); };
  const botoes = h >= 70;
  return (
    <View accessible={!botoes} accessibilityLabel={tLauncher('gerador_widget.minutos_segundos', { v: no.rotulo ?? tLauncher('gerador_widget.temporizador'), mm, ss })} style={{ width: w, height: h, justifyContent: 'space-between' }}>
      {h >= 90 && no.rotulo ? <Rotulo destaque={!!st.fim}>{no.rotulo}</Rotulo> : null}
      <Pressable onPress={st.fim ? pausar : comecar} onLongPress={ctx.aoTocarSemLargar} delayLongPress={350} accessibilityRole="button" accessibilityLabel={st.fim ? tLauncher('gerador_widget.pausar_faltam_minutos', { mm }) : tLauncher('gerador_widget.comecar')}>
        <Matriz texto={texto} altura={Math.min(56, h * (botoes ? 0.42 : 0.7))} largura={w} cor={st.fim ? theme.ink : theme.muted} />
      </Pressable>
      {botoes ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={st.fim ? pausar : comecar} accessibilityRole="button" accessibilityLabel={st.fim ? tLauncher('gerador_widget.pausar') : resta < total ? tLauncher('gerador_widget.continuar') : tLauncher('gerador_widget.comecar')}
            style={{ flex: 1, minHeight: 36, borderRadius: theme.r.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: st.fim ? 'transparent' : theme.invert, borderWidth: st.fim ? Math.max(1, theme.stroke) : 0, borderColor: theme.line }}>
            <T size={13} weight="600" style={{ color: st.fim ? theme.ink : theme.onInvert }}>{st.fim ? tLauncher('gerador_widget.pausar') : resta < total ? tLauncher('gerador_widget.continuar') : tLauncher('gerador_widget.comecar')}</T>
          </Pressable>
          {resta < total && w >= 150 ? (
            <Pressable onPress={repor} accessibilityRole="button" accessibilityLabel={tLauncher('gerador_widget.repor')} style={{ minHeight: 36, paddingHorizontal: 16, borderRadius: theme.r.pill, alignItems: 'center', justifyContent: 'center', borderWidth: Math.max(1, theme.stroke), borderColor: theme.line }}>
              <T size={13}>{tLauncher('gerador_widget.repor')}</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Widget ou painel gerado a partir de uma especificação já validada. */
export const GeneratedWidget = memo(function GeneratedWidget({ spec, size, modo = 'widget', activo = true, edicao, aoTocarSemLargar, titulo, semFundo, aoAgir }: Props) {
  const { theme } = useTheme();
  const { leituras, agora, actualizar } = useLeituras(spec, activo);
  const chave = useMemo(() => JSON.stringify(spec.raiz).length.toString(36) + spec.titulo, [spec]);
  const pad = theme.sp(modo === 'painel' ? 18 : 14);
  const mostraTitulo = titulo ?? (modo === 'painel' || size.height >= 220);
  const altTitulo = mostraTitulo ? 22 : 0;
  const w = Math.max(0, size.width - pad * 2);
  const h = Math.max(0, size.height - pad * 2 - altTitulo);
  const ctx: Ctx = { activo, leituras, agora, actualizar, edicao, aoTocarSemLargar, aoAgir, chave, painel: modo === 'painel', importado: spec.origem === 'partilha' };
  return (
    <View accessibilityLabel={spec.titulo} style={[semFundo ? null : surfaceStyle(theme), { width: size.width, height: size.height, borderRadius: theme.r.l, padding: pad, overflow: 'hidden' }]}>
      {mostraTitulo ? (
        <View style={{ height: altTitulo, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: theme.accent }} />
          <T size={11} muted numberOfLines={1} style={caps} accessibilityRole="header">{spec.titulo}</T>
        </View>
      ) : null}
      <Arvore no={spec.raiz} caminho={[]} w={w} h={h} ctx={ctx} />
    </View>
  );
});

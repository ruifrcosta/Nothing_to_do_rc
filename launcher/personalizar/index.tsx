import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, Share, StyleSheet, View, useColorScheme, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBackIntercept, useNav } from '@nothing/core/nav';
import { useTheme } from '@nothing/core/theme';
import { RASCUNHO_BASE, aplicarConjunto, exportarEstilo, importarEstilo, NOME_SECCAO, resumoMudancas, type Conjunto, type Rascunho } from '@nothing/core/personalizar';
import { LETRA_BASE } from '@nothing/core/temas/letra';
import { Ponto } from '@nothing/native';
import { Button, Field, LanguageSection, Row, Sheet, T, alerta, tap } from '@nothing/ui/kit';
import { DUR, EASE_OUT, isReduced } from '@nothing/ui/motion';
import { Aviso, FolhaPersonalizar, Passagem, Separadores } from '@nothing/ui/personalizar';
import { PRESETS } from '../home/ecra/disposicoes';
import { createProfile, type Profile } from '../home/profiles';
import { modoDoRascunho, rascunhoDeSetup, temaDoRascunho, usePersonalizar } from './estado';
import { EcraPrevia, moverWidget, type Zona } from './previa';
import { SepCentro, SepCores, SepDisposicao, SepEstilo, SepFundo, SepIcones, SepLetra, SepTeclado, SepWidgets } from './separadores';
import { tLauncher } from '../i18n';

/*
 * Personalizar: uma só entrada para o aspecto do FDAIE (docs/PERSONALIZAR.md). Em cima, o ecrã inicial e o
 * bloqueio verdadeiros, reduzidos, com o rascunho; desliza-se entre os dois. Em baixo, uma folha com os
 * separadores. Tudo se vê logo; Aplicar escreve no telefone, com Desfazer.
 */

export type Sep = 'estilo' | 'cores' | 'letra' | 'fundo' | 'icones' | 'widgets' | 'disposicao' | 'teclado' | 'centro';
const SEPARADORES = (): [Sep, string][] => ([
  ['estilo', tLauncher('personalizar.estilo')], ['cores', tLauncher('personalizar.cores')], ['letra', tLauncher('personalizar.letra')], ['fundo', tLauncher('personalizar.fundo')], ['icones', tLauncher('personalizar.icones')], ['widgets', tLauncher('personalizar.widgets')],
  ['disposicao', tLauncher('personalizar.disposicao')], ['teclado', tLauncher('personalizar.teclado')], ['centro', tLauncher('personalizar.centro')],
]);
const ZONA_SEP: Record<Zona, Sep> = { letra: 'letra', fundo: 'fundo', icones: 'icones', widgets: 'widgets', disposicao: 'disposicao', cores: 'cores' };

/** Separadores antigos (Temas, Definições) que continuam a chegar por ligações. */
export function sepDe(p: Record<string, unknown> | undefined): { sep: Sep; lado: 'inicio' | 'bloqueio' } {
  const s = String(p?.sep ?? p?.tab ?? p?.section ?? '');
  if (SEPARADORES().some(([k]) => k === s)) return { sep: s as Sep, lado: p?.lado === 'bloqueio' ? 'bloqueio' : 'inicio' };
  if (s === 'bloqueio') return { sep: 'disposicao', lado: 'bloqueio' };
  if (s === 'inicio' || s === 'fundo') return { sep: 'fundo', lado: 'inicio' };
  if (s === 'aparencia' || s === 'estilos') return { sep: 'estilo', lado: 'inicio' };
  if (s === 'disposicao' || s === 'posicoes' || s === 'predefinicoes') return { sep: s === 'predefinicoes' ? 'estilo' : 'disposicao', lado: 'inicio' };
  return { sep: 'estilo', lado: 'inicio' };
}

function Glifo({ tipo, cor }: { tipo: 'fechar' | 'desfazer' | 'refazer' | 'mais'; cor: string }) {
  if (tipo === 'fechar') return <View style={{ width: 16, height: 16 }}>{[45, -45].map((r) => <View key={r} style={{ position: 'absolute', top: 7, width: 16, height: 1.8, borderRadius: 1, backgroundColor: cor, transform: [{ rotate: `${r}deg` }] }} />)}</View>;
  if (tipo === 'mais') return <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 4.5, height: 4.5, borderRadius: 3, backgroundColor: cor }} />)}</View>;
  const esq = tipo === 'desfazer';
  return (
    <View style={{ width: 18, height: 14, justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: 2, right: 2, top: 3, height: 9, borderTopWidth: 1.8, borderColor: cor, [esq ? 'borderRightWidth' : 'borderLeftWidth']: 1.8, [esq ? 'borderTopRightRadius' : 'borderTopLeftRadius']: 6 } as any} />
      <View style={{ position: 'absolute', top: 0, [esq ? 'left' : 'right']: 0, width: 7, height: 7, borderLeftWidth: esq ? 1.8 : 0, borderBottomWidth: esq ? 1.8 : 0, borderRightWidth: esq ? 0 : 1.8, borderTopWidth: esq ? 0 : 1.8, borderColor: cor, transform: [{ rotate: '45deg' }] } as any} />
    </View>
  );
}

export function PersonalizarScreen({ params }: { params?: Record<string, unknown> }) {
  const { theme, custom, saveCustom } = useTheme();
  const nav = useNav();
  const sistema = useColorScheme();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const st = usePersonalizar(custom);
  const r = st.rascunho;
  const inicial = useMemo(() => sepDe(params), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [sep, setSep] = useState<Sep>(inicial.sep);
  const [lado, setLado] = useState<'inicio' | 'bloqueio'>(inicial.lado);
  const [aberta, setAberta] = useState(false);
  const [mais, setMais] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: boolean } | null>(null);
  const [montar, setMontar] = useState(false);
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erroCodigo, setErroCodigo] = useState<string | null>(null);
  // A folha monta depois do primeiro desenho: a pré-visualização aparece logo.
  useEffect(() => { const id = requestAnimationFrame(() => setMontar(true)); return () => cancelAnimationFrame(id); }, []);
  // A pré-visualização do bloqueio só se desenha depois de a do início e a folha estarem à vista.
  const [segunda, setSegunda] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSegunda(true), 400); return () => clearTimeout(t); }, []);

  const tema = useMemo(() => temaDoRascunho(r, custom), [r, custom]);
  const modo = modoDoRascunho(r, sistema);

  // Medidas: a folha baixa deixa a pré-visualização inteira à vista.
  const topo = insets.top + 52;
  const baixa = Math.round(Math.max(250, H * 0.36));
  const alta = Math.round(H - topo - 8);
  const areaPrevia = H - topo - 48 - baixa - 12;
  const largura = Math.max(120, Math.min(W * 0.66, (areaPrevia * W) / H));
  const editarWidgets = sep === 'widgets' && lado === 'inicio';

  const pager = useRef<any>(null);
  const indicador = useRef(new Animated.Value(inicial.lado === 'bloqueio' ? 1 : 0)).current;
  const irPara = useCallback((l: 'inicio' | 'bloqueio', animar = true) => {
    setLado(l);
    (pager.current as any)?.scrollTo?.({ x: l === 'bloqueio' ? W : 0, animated: animar && !isReduced() });
    Animated.timing(indicador, { toValue: l === 'bloqueio' ? 1 : 0, duration: isReduced() ? 0 : DUR.small, easing: EASE_OUT, useNativeDriver: false }).start();
  }, [W, indicador]);
  useEffect(() => { if (inicial.lado === 'bloqueio') setTimeout(() => irPara('bloqueio', false), 0); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pendentes = st.pendentes;
  const fechar = () => {
    if (!pendentes.length) { nav.back(); return; }
    alerta(tLauncher('personalizar.sair_sem_aplicar'), tLauncher('personalizar.aplicar', { v: resumoMudancas(pendentes) }), [
      { text: tLauncher('personalizar.continuar'), style: 'cancel' },
      { text: tLauncher('personalizar.sair_sem_aplicar_2'), style: 'destructive', onPress: () => nav.back() },
      { text: tLauncher('personalizar.aplicar_sair'), onPress: () => { aplicar().then((ok) => { if (ok) nav.back(); }).catch(() => {}); } },
    ]);
  };
  useBackIntercept(() => {
    if (mais) { setMais(false); return true; }
    if (aberta) { setAberta(false); return true; }
    if (pendentes.length) { fechar(); return true; }
    return false;
  });

  const aplicar = async (): Promise<boolean> => {
    if (!pendentes.length || st.aplicando) return false;
    tap('light');
    const res = await st.aplicar();
    if (res.ok) {
      tap('success');
      setAviso({ texto: res.avisos[0] ?? tLauncher('personalizar.aplicado_todo_fdaie'), desfazer: true });
      return true;
    }
    tap('warn');
    setAviso({ texto: tLauncher('personalizar.nao_foi_possivel_mudar', { v: NOME_SECCAO[res.falhou ?? 'tema'] }) });
    return false;
  };

  const zona = useCallback((z: Zona) => { tap('select'); setSep(ZONA_SEP[z]); setAberta(false); }, []);
  const mover = useCallback((id: string, para: string) => { tap('select'); st.mudar((x) => ({ ...x, paginas: moverWidget(x.paginas, pagina, id, para) })); }, [st.mudar, pagina]); // eslint-disable-line react-hooks/exhaustive-deps
  const perfil = useCallback((p: Profile) => st.mudar((x) => rascunhoDeSetup(p.setup, x)), [st.mudar]); // eslint-disable-line react-hooks/exhaustive-deps
  const repor = () => {
    tap('select');
    const fdaie = PRESETS.find((p) => p.id === 'fdaie') as Conjunto | undefined;
    st.mudar((x) => {
      const base = fdaie ? aplicarConjunto(x, fdaie, Date.now().toString(36)) : x;
      return { ...base, letra: LETRA_BASE, icones: RASCUNHO_BASE.icones, fundo: { ...x.fundo, tipo: 'tema' }, bloqueio: RASCUNHO_BASE.bloqueio, teclado: RASCUNHO_BASE.teclado, modo: 'system' };
    });
    setMais(false);
    setAviso({ texto: tLauncher('personalizar.estilo_origem_fdaie_esta') });
  };
  const especTema = () => { const m = custom.find((c) => c.id === r.tema); return m ? m.espec : null; };
  const importar = () => {
    const res = importarEstilo(codigo, r);
    if (!res.ok) { setErroCodigo(res.motivo); tap('warn'); return; }
    let novo: Rascunho = res.rascunho;
    if (res.especTema) { const t = saveCustom(tLauncher('personalizar.recebido'), res.especTema); novo = { ...novo, tema: t.id }; }
    st.mudar(() => novo);
    tap('success'); setCodigo(''); setErroCodigo(null); setMais(false);
    setAviso({ texto: res.tipo === 'tema' ? tLauncher('personalizar.tema_codigo_pre_visualizacao') : tLauncher('personalizar.estilo_codigo_pre_visualizacao') });
  };
  const guardar = async () => {
    const n = nome.trim() || tLauncher('personalizar.meu_estilo');
    if (pendentes.length && !(await aplicar())) return;
    await createProfile(n);
    tap('success'); setNome(''); setMais(false);
    setAviso({ texto: tLauncher('personalizar.guardado_como_estilo_meus', { n }) });
  };

  const props = { r, mudar: st.mudar, tema, modo, meus: custom, lado };
  const conteudo = !montar || !st.pronto ? null
    : sep === 'estilo' ? <SepEstilo {...props} onPerfil={perfil} />
    : sep === 'cores' ? <SepCores {...props} />
    : sep === 'letra' ? <SepLetra {...props} />
    : sep === 'fundo' ? <SepFundo {...props} />
    : sep === 'icones' ? <SepIcones {...props} />
    : sep === 'widgets' ? <SepWidgets {...props} pagina={pagina} setPagina={setPagina} escolhido={escolhido} setEscolhido={setEscolhido} />
    : sep === 'disposicao' ? <SepDisposicao {...props} />
    : sep === 'teclado' ? <SepTeclado {...props} />
    : <SepCentro {...props} />;

  const botao = (tipo: 'fechar' | 'desfazer' | 'refazer' | 'mais', label: string, onPress: () => void, desligado = false) => (
    <Pressable onPress={() => { if (desligado) return; tap('light'); onPress(); }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: desligado }} hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: desligado ? 0.3 : pressed ? 0.5 : 1 })}>
      <Glifo tipo={tipo} cor={theme.ink} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.solid }}>
      {/* Barra de cima: fechar, título com o que muda, desfazer, refazer, mais e aplicar. */}
      <View style={{ paddingTop: insets.top, height: topo, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 2 }}>
        {botao('fechar', tLauncher('personalizar.fechar'), fechar)}
        <View style={{ flex: 1, paddingLeft: 4 }}>
          <T size={17} weight="700" accessibilityRole="header" numberOfLines={1}>{tLauncher('personalizar.personalizar')}</T>
          <T size={11} muted numberOfLines={1} style={{ fontFamily: theme.label, marginTop: -1 }}>{pendentes.length ? resumoMudancas(pendentes) : tLauncher('personalizar.sem_mudancas')}</T>
        </View>
        {botao('desfazer', tLauncher('personalizar.desfazer'), st.desfazer, !st.podeDesfazer)}
        {botao('refazer', tLauncher('personalizar.refazer'), st.refazer, !st.podeRefazer)}
        {botao('mais', tLauncher('personalizar.mais_opcoes'), () => setMais(true))}
        <Pressable onPress={() => { aplicar().catch(() => {}); }} disabled={!pendentes.length || st.aplicando} accessibilityRole="button" accessibilityLabel={st.aplicando ? tLauncher('personalizar.aplicar_2') : tLauncher('personalizar.aplicar_3')} accessibilityState={{ disabled: !pendentes.length }}
          style={({ pressed }) => ({ height: 38, paddingHorizontal: 16, borderRadius: 19, justifyContent: 'center', marginLeft: 4, marginRight: 8, backgroundColor: pendentes.length ? theme.accent : theme.card, opacity: st.aplicando ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
          <T size={14} weight="700" style={{ color: pendentes.length ? theme.accentInk : theme.muted }}>{st.aplicando ? tLauncher('personalizar.aplicar_2') : tLauncher('personalizar.aplicar_3')}</T>
        </Pressable>
      </View>

      {/* Início ou Bloqueio. */}
      <View style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', padding: 4, borderRadius: 20, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line }} accessibilityRole="tablist">
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: 96, borderRadius: 16, backgroundColor: theme.invert, transform: [{ translateX: indicador.interpolate({ inputRange: [0, 1], outputRange: [0, 96] }) }] }} />
          {(['inicio', 'bloqueio'] as const).map((l) => (
            <Pressable key={l} onPress={() => { if (lado !== l) { tap('select'); irPara(l); } }} accessibilityRole="tab" accessibilityState={{ selected: lado === l }} accessibilityLabel={l === 'inicio' ? tLauncher('personalizar.inicio') : tLauncher('personalizar.bloqueio')}
              style={{ width: 96, height: 34, alignItems: 'center', justifyContent: 'center' }}>
              <T size={13} weight="700" style={{ color: lado === l ? theme.onInvert : theme.ink }}>{l === 'inicio' ? tLauncher('personalizar.inicio') : tLauncher('personalizar.bloqueio')}</T>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Pré-visualização: desliza entre o início e o bloqueio (no separador Widgets, os widgets arrastam-se). */}
      <ScrollView ref={pager} horizontal pagingEnabled scrollEnabled={!editarWidgets} showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, height: areaPrevia + 12 }}
        onMomentumScrollEnd={(e) => { const l = e.nativeEvent.contentOffset.x > W / 2 ? 'bloqueio' : 'inicio'; if (l !== lado) { tap('select'); irPara(l, false); } }}>
        {(['inicio', 'bloqueio'] as const).map((l) => (
          <View key={l} style={{ width: W, alignItems: 'center', paddingTop: 4 }}>
            {st.pronto && (l === 'inicio' || segunda || lado === 'bloqueio')
              ? <EcraPrevia r={r} tema={tema} modo={modo} lado={l} W={W} H={H} largura={largura} pagina={pagina} editarWidgets={editarWidgets && l === 'inicio'} escolhido={escolhido}
                  onEscolher={setEscolhido} onMover={mover} onZona={zona} />
              : <View style={{ width: largura, height: (largura * H) / W, borderRadius: 30, backgroundColor: theme.card }} />}
          </View>
        ))}
      </ScrollView>

      <FolhaPersonalizar baixa={baixa} alta={alta} aberta={aberta} onAberta={setAberta}
        topo={<Separadores valor={sep} opcoes={SEPARADORES()} onMudar={(k) => { setSep(k); if (k !== 'widgets') setEscolhido(null); }} />}>
        <Passagem chave={sep}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 20, paddingBottom: insets.bottom + 40 + (alta - baixa) * (aberta ? 0 : 1) }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {conteudo}
          </ScrollView>
        </Passagem>
      </FolhaPersonalizar>

      <Aviso texto={aviso?.texto ?? null} accao={aviso?.desfazer ? tLauncher('personalizar.desfazer') : undefined} fundo={baixa}
        onAccao={() => { setAviso(null); st.desfazerAplicar().then((res) => { if (res) setAviso({ texto: res.ok ? tLauncher('personalizar.voltou_ao_estava') : tLauncher('personalizar.nao_foi_possivel_desfazer') }); }).catch(() => {}); }}
        onFim={() => setAviso(null)} />

      <Sheet visible={mais} onClose={() => setMais(false)} style={{ paddingHorizontal: 24, gap: 12 }}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
          <T size={20} weight="700">{tLauncher('personalizar.mais')}</T>
          <Field label={tLauncher('personalizar.guardar_como_estilo')} value={nome} onChangeText={setNome} placeholder={tLauncher('personalizar.meu_estilo')} maxLength={30} returnKeyType="done" onSubmitEditing={() => { guardar().catch(() => {}); }} />
          <Button kind="accent" label={pendentes.length ? tLauncher('personalizar.aplicar_guardar') : tLauncher('personalizar.guardar')} onPress={() => { guardar().catch(() => {}); }} />
          <Row title={tLauncher('personalizar.partilhar_codigo_deste_estilo')} subtitle={tLauncher('personalizar.leva_tema_cor_letra')} onPress={() => { Share.share({ message: exportarEstilo(r, especTema()) }).catch(() => {}); }} />
          <Field label={tLauncher('personalizar.colar_codigo')} value={codigo} onChangeText={(v) => { setCodigo(v); setErroCodigo(null); }} placeholder="FD1-..." autoCapitalize="none" autoCorrect={false} error={erroCodigo} />
          <Button kind="ghost" label={tLauncher('personalizar.ver_codigo_pre_visualizacao')} disabled={!codigo.trim()} onPress={importar} />
          <Row title={tLauncher('personalizar.repor_estilo_origem')} subtitle={tLauncher('personalizar.poe_fdaie_origem_pre')} onPress={repor} />
          {!!Ponto && <Row title={tLauncher('personalizar.widgets_fundos_outro_ecra')} subtitle={tLauncher('personalizar.tema_ponto_fundos_pontos')} onPress={() => { setMais(false); nav.go('ponto', 'classico'); }} />}
          {Platform.OS === 'web' && <T size={12} muted>{tLauncher('personalizar.web_fundo_android_bloqueio')}</T>}
          <LanguageSection disabled={pendentes.length > 0} hint={tLauncher('personalizar.lingua_com_mudancas')} />
        </ScrollView>
      </Sheet>
    </View>
  );
}

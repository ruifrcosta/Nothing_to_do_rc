import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { shade, type CentroEstadoNative, type CentroOpcoes, type CentroTemaPayload, type CentroZona } from '@nothing/native/centro';
import { useTheme } from '@nothing/core/theme';
import { useNav } from '@nothing/core/nav';
import { FONTE_PONTOS } from '@nothing/core/temas/tokens';
import { registerSetupProvider } from '@nothing/services/setup';
import {
  MODO_TEXTO, centroPronto, definirPaletaSegueTema, iniciarTemaDoCentro, paletaSegueTema, reenviarTemaDoCentro, resumoCentro, temaParaCentro,
} from '@nothing/services/centro';
import { Button, Card, Chip, Chips, Row, Screen, SectionTitle, T, alerta, SwitchRow } from '@nothing/ui/componentes';
import { tLauncher } from './i18n';

/*
 * Centro do NOTHING nas Definições (Notificações e atalhos) e em nothingapp://m/ponto/centro (botão das
 * definições dentro do próprio centro). Explica porque o painel do telefone não muda de cor, liga o centro
 * próprio, mostra uma pré-visualização com o tema activo e o que cada controlo consegue fazer neste telefone.
 * Ao ser importado, começa a enviar o tema ao centro nativo e regista o passo opcional da configuração inicial.
 */

iniciarTemaDoCentro();
if (shade.available()) {
  registerSetupProvider('centro_proprio', {
    read: () => centroPronto(shade.status()),
    open: () => {
      shade.enable();
      reenviarTemaDoCentro();
      if (!shade.status()?.servico) shade.openSetup();
    },
  });
}

function useEstado(): [CentroEstadoNative | null, () => void] {
  const [e, setE] = useState<CentroEstadoNative | null>(() => shade.status());
  const ler = useCallback(() => setE(shade.status()), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') ler(); });
    return () => sub.remove();
  }, [ler]);
  return [e, ler];
}

const ZONAS = (): [CentroZona, string][] => ([['toda', tLauncher('centro.toda_largura')], ['esquerda', tLauncher('centro.metade_esquerda')], ['direita', tLauncher('centro.metade_direita')]]);

/** Linha com interruptor. */
function Interruptor({ title, subtitle, value, onChange }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <SwitchRow title={title} subtitle={subtitle} value={value} onValueChange={onChange} />;
}

/**
 * Pré-visualização do centro com o tema activo: as mesmas cores, cantos e letras que o centro nativo recebe
 * (temaParaCentro), em pequeno.
 */
export function CentroPreview({ p }: { p: CentroTemaPayload }) {
  const { theme } = useTheme();
  const k = p.densidade;
  const raio = (r: number) => r * 0.8;
  const cartao = p.superficie === 'contorno' || p.superficie === 'plano'
    ? { borderWidth: Math.max(1, p.traco), borderColor: p.linha }
    : { backgroundColor: p.cartao };
  const titulo = p.titulosPontos ? FONTE_PONTOS : theme.fontBold;
  const mosaico = (nome: string, aceso: boolean, painel: boolean) => (
    <View key={nome} style={[{ flex: 1, minHeight: 58 * k, padding: 8 * k, borderRadius: raio(p.raioL * 0.75), justifyContent: 'flex-end' }, aceso ? { backgroundColor: p.destaque } : cartao]}>
      <View style={{ flexDirection: 'row', gap: 2, position: 'absolute', top: 8 * k, left: 8 * k }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 3, height: 3, borderRadius: p.pontos || p.raioS > 4 ? 2 : 0, backgroundColor: aceso ? p.sobreDestaque : p.tinta }} />)}
      </View>
      {painel && <View style={{ position: 'absolute', top: 7, right: 7, width: 6, height: 6, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: aceso ? p.sobreDestaque : p.apagado }} />}
      <Text numberOfLines={1} style={{ color: aceso ? p.sobreDestaque : p.tinta, fontSize: 10, fontWeight: '700' }}>{nome}</Text>
    </View>
  );
  return (
    <View accessibilityLabel={tLauncher('centro.pre_visualizacao_centro_tema', { nome: p.nome })} style={{ backgroundColor: p.fundo, borderRadius: raio(p.raioL), padding: 12 * k, gap: 8 * k, borderWidth: 1, borderColor: p.linha }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ color: p.tinta, fontSize: 30, fontFamily: titulo, fontWeight: titulo ? undefined : '700' }}>09:41</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: p.apagado, fontSize: 11 }}>segunda-feira</Text>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: p.destaque }} />
            <Text style={{ color: p.apagado, fontSize: 11 }}>87 %</Text>
          </View>
        </View>
        <View style={{ paddingHorizontal: 12, paddingVertical: 4, borderRadius: p.pilula ? 999 : p.raioS, borderWidth: 1, borderColor: p.linha }}>
          <Text style={{ color: p.tinta, fontSize: 10, fontWeight: '700' }}>Android</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>{mosaico('Wi-Fi', true, true)}{mosaico(tLauncher('centro.dados'), false, true)}{mosaico(tLauncher('centro.lanterna'), false, false)}</View>
      <View style={{ height: 22 * k, borderRadius: p.pilula ? 999 : p.raioS, backgroundColor: p.superficie === 'cartao' || p.superficie === 'vidro' ? p.cartao : p.linha, overflow: 'hidden' }}>
        <View style={{ width: '62%', height: '100%', backgroundColor: p.destaque, borderRadius: p.pilula ? 999 : p.raioS }} />
      </View>
      <View style={[{ borderRadius: raio(p.raioL), padding: 12 * k, gap: 4 }, cartao]}>
        <Text style={{ color: p.suave, fontSize: 10, fontWeight: '700' }}>{tLauncher('centro.conversas_ana')}</Text>
        <Text style={{ color: p.tinta, fontSize: 12, fontWeight: '700' }}>{tLauncher('centro.ana')}</Text>
        <Text style={{ color: p.suave, fontSize: 11 }}>{tLauncher('centro.chego_oito')}</Text>
      </View>
    </View>
  );
}

/** Definições do centro próprio. */
export function CentroProprioSettings() {
  const { tema, theme } = useTheme();
  const { go } = useNav();
  const [e, ler] = useEstado();
  const [paleta, setPaleta] = useState(false);
  const payload = useMemo(() => temaParaCentro(tema, theme.mode), [tema, theme.mode]);
  useEffect(() => { paletaSegueTema().then(setPaleta).catch(() => {}); }, []);

  if (!e || !e.disponivel) {
    return (
      <>
        <SectionTitle>{tLauncher('centro.centro_nothing')}</SectionTitle>
        <T size={14} muted>
          {e === null
            ? tLauncher('centro.disponivel_app_instalada_android')
            : tLauncher('centro.esta_versao_nothing_nao')}
        </T>
      </>
    );
  }

  const ligar = (on: boolean) => {
    if (!on) { shade.disable(); ler(); return; }
    shade.enable();
    reenviarTemaDoCentro();
    ler();
    if (!shade.status()?.servico) {
      alerta(
        tLauncher('centro.ligar_centro_nothing'),
        tLauncher('centro.android_so_deixa_app'),
        [{ text: tLauncher('centro.agora_nao'), style: 'cancel' }, { text: tLauncher('centro.abrir_acessibilidade'), onPress: () => shade.openSetup() }],
      );
    }
  };
  const opcao = (o: Partial<CentroOpcoes>) => { shade.setOptions(o); ler(); };
  const op = e.opcoes;
  const caps = e.capacidades.filter((c) => c.modo !== 'indisponivel');

  return (
    <>
      <SectionTitle>{tLauncher('centro.centro_nothing')}</SectionTitle>
      <T size={14} muted>
        {tLauncher('centro.painel_notificacoes_definicoes_rapidas')}</T>
      <CentroPreview p={payload} />
      <T size={13} muted>{resumoCentro(e)}</T>
      <Card style={{ gap: 0 }}>
        <Interruptor title={tLauncher('centro.centro_nothing')} subtitle={tLauncher('centro.puxar_topo_abre_centro')} value={e.ligado} onChange={ligar} />
        <Row title={tLauncher('centro.servico_acessibilidade')} value={e.servico ? tLauncher('centro.ligado') : tLauncher('centro.desligado')} subtitle={tLauncher('centro.fdaie_centro_notificacoes_controlo')} onPress={() => shade.openSetup()} />
        <Row title={tLauncher('centro.acesso_notificacoes')} value={e.acessoNotificacoes ? tLauncher('centro.ligado') : tLauncher('centro.desligado')} subtitle={tLauncher('centro.sem_ele_centro_mostra')} onPress={() => shade.openNotificationAccess()} />
        <Row title={e.escreverDefinicoes ? tLauncher('centro.brilho_rotacao_autorizados') : tLauncher('centro.brilho_rotacao_autorizar')} subtitle={tLauncher('centro.modificar_definicoes_sistema')} onPress={() => shade.openWriteSettings()} />
        <Row title={e.dndAutorizado ? tLauncher('centro.nao_incomodar_autorizado') : tLauncher('centro.nao_incomodar_autorizar')} subtitle={tLauncher('centro.ligar_nao_incomodar_centro')} onPress={() => shade.openDndAccess()} />
      </Card>
      {e.ligado && e.servico && <Button label={tLauncher('centro.abrir_centro_agora')} kind="ghost" onPress={() => shade.open()} />}

      <SectionTitle>{tLauncher('centro.margem_topo')}</SectionTitle>
      <T size={13} muted>{tLauncher('centro.metade_largura_outra_metade')}</T>
      <Chips>{ZONAS().map(([z, nome]) => <Chip key={z} label={nome} active={op.zona === z} onPress={() => opcao({ zona: z })} />)}</Chips>
      <Card style={{ gap: 0 }}>
        <Interruptor title={tLauncher('centro.ecra_bloqueio')} subtitle={tLauncher('centro.telefone_bloqueado_abre_controlos')} value={op.noBloqueio} onChange={(v) => opcao({ noBloqueio: v })} />
        <Interruptor title={tLauncher('centro.conteudo_notificacoes_bloqueio')} subtitle={tLauncher('centro.mostra_texto_notificacoes_privadas')} value={op.conteudoNoBloqueio} onChange={(v) => opcao({ conteudoNoBloqueio: v })} />
        <Interruptor title={tLauncher('centro.livre_ecra_completo')} subtitle={tLauncher('centro.videos_jogos_toque_topo')} value={op.livreEmEcraCompleto} onChange={(v) => opcao({ livreEmEcraCompleto: v })} />
      </Card>

      <SectionTitle>{tLauncher('centro.cada_controlo_faz_neste')}</SectionTitle>
      <T size={13} muted>{tLauncher('centro.android_reserva_alguns_controlos')}</T>
      <Card style={{ gap: 0 }}>
        {caps.map((c) => <Row key={c.id} title={c.nome} subtitle={[MODO_TEXTO[c.modo] ?? c.texto, c.nota].filter(Boolean).join('. ')} />)}
      </Card>

      <SectionTitle>{tLauncher('centro.painel_telefone')}</SectionTitle>
      <T size={13} muted>
        {tLauncher('centro.quando_abre_painel_proprio')}</T>
      <Card style={{ gap: 0 }}>
        <Interruptor
          title={tLauncher('centro.paleta_telefone_acompanha_tema')}
          subtitle={tLauncher('centro.fundo_animado_nothing_android')}
          value={paleta}
          onChange={(v) => { setPaleta(v); definirPaletaSegueTema(v).catch(() => {}); }}
        />
        <Row title={tLauncher('centro.aplicar_tema_ao_fundo')} subtitle={tLauncher('centro.aparencia_aplicar_ao_telefone')} onPress={() => go(null, 'settings', { section: 'aparencia' })} />
      </Card>
    </>
  );
}

/** Ecrã próprio (nothingapp://m/ponto/centro), aberto pelo botão das definições dentro do centro. */
export function CentroScreen() {
  return <Screen title={tLauncher('centro.centro_nothing')}><CentroProprioSettings /></Screen>;
}

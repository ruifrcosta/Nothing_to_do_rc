import React, { memo, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Ponto } from '@nothing/native';
import { Dot, T, tap, MEDIA } from '@nothing/ui/componentes';
import { openSetup } from '@nothing/services/setup/store';
import { useWallet, balanceOf, money } from '@nothing/app-carteira/store';
import { setViewerList } from '@nothing/app-ficheiros/media';
import { registerWidget, type WProps } from '../../widgetRegistry';
import { controlPoll, usePoller, usePress } from '../base';
import { useAdBlock, useAppStorage, useInbox, usePhotos, useRecentFiles } from '../dados';
import { BigNum, Icon, Invite, Label, Progress, Ring, Tap, type IconName } from '../primitivos';
import { tLauncher } from '../../../i18n';
import { formatDate, formatNumber } from '@nothing/core/i18n';

/*
 * Conversas, Carteira, Ficheiros e o telefone: mensagens por ler, contactos favoritos, saldo e despesas do mês,
 * ficheiros recentes, fotografia do dia, bateria em anel de luz, atalhos rápidos, rede, espaço do NOTHING e o
 * contador do bloqueio de anúncios. Os atalhos são a própria pessoa a mexer no telefone, como na Central.
 */

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase() ?? '').join('') || '?';

const PorLer = memo(function PorLer({ w, h, height, theme }: WProps) {
  const inbox = useInbox();
  const { go } = useNav();
  if (inbox.value === undefined) return inbox.error ? <Invite title={tLauncher('w_telefone.conversas')} hint={tLauncher('w_telefone.entre_nas_conversas_ver')} icon="mensagem" compact={w < 2} onPress={() => go('chat')} /> : <View style={{ flex: 1 }} />;
  const unread = inbox.value.filter((c) => c.unread > 0);
  const total = unread.reduce((a, c) => a + (Number(c.unread) || 0), 0);
  if (w < 2 || h < 2) {
    return (
      <Tap onPress={() => go('chat')} label={total ? tLauncher('w_telefone.mensagens_ler', { total }) : tLauncher('w_telefone.sem_mensagens_ler')} style={{ flexDirection: w >= 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 }}>
        <View><Icon name="mensagem" size={Math.min(26, height * 0.3)} />{total > 0 && <View style={{ position: 'absolute', right: -4, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />}</View>
        <BigNum value={String(total)} size={Math.min(26, height * 0.32)} />
        {w >= 2 && <T size={12} muted>{tLauncher('w_telefone.ler')}</T>}
      </Tap>
    );
  }
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('chat')} accessibilityRole="button" accessibilityLabel={tLauncher('w_telefone.abrir_conversas')} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label accent={total > 0}>{tLauncher('w_telefone.ler_2')}</Label><T size={12} muted>{String(total)}</T>
      </Pressable>
      {!unread.length && <T size={13} muted>{tLauncher('w_telefone.esta_tudo_lido')}</T>}
      {unread.slice(0, h * 2 - 1).map((c) => (
        <Pressable key={c.conversation_id} onPress={() => go('chat')} accessibilityRole="button" accessibilityLabel={tLauncher('w_telefone.ler_3', { v: c.title ?? c.other_name ?? tLauncher('w_telefone.conversa'), unread: c.unread })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}><T size={11} weight="700" style={{ color: theme.onInvert }}>{initials(c.title ?? c.other_name ?? '')}</T></View>
          <View style={{ flex: 1 }}>
            <T size={13} weight="600" numberOfLines={1}>{c.title ?? c.other_name ?? tLauncher('w_telefone.conversa')}</T>
            <T size={11} muted numberOfLines={1}>{c.last_deleted ? tLauncher('w_telefone.mensagem_apagada') : c.last_body ?? ''}</T>
          </View>
          <Dot size={12} color={theme.accent}>{String(c.unread)}</Dot>
        </Pressable>
      ))}
    </View>
  );
});

const Contactos = memo(function Contactos({ w, h, width, theme }: WProps) {
  const inbox = useInbox();
  const { go } = useNav();
  const press = usePress();
  const people = useMemo(() => (inbox.value ?? []).filter((c) => !c.is_group).sort((a, b) => b.last_at.localeCompare(a.last_at)).slice(0, w >= 4 ? (h >= 2 ? 8 : 4) : h >= 2 ? 4 : 2), [inbox.value, w, h]);
  if (inbox.value === undefined) return <View style={{ flex: 1 }} />;
  if (!people.length) return <Invite title={tLauncher('w_telefone.contactos_favoritos')} hint={tLauncher('w_telefone.pessoas_quem_fala_mais')} icon="pessoa" compact={w < 2} onPress={() => go('chat')} />;
  const cols = w >= 4 ? 4 : 2;
  const d = Math.min(52, (width - 28) / cols - 14);
  return (
    <View style={{ flex: 1, padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'space-around', rowGap: 8 }}>
      {people.map((c) => (
        <Pressable key={c.conversation_id} onPress={() => go('chat')} {...press} accessibilityRole="button" accessibilityLabel={tLauncher('w_telefone.abrir_conversas_2', { v: c.other_name ?? 'contacto' })} style={{ width: (width - 24) / cols, alignItems: 'center', gap: 4 }}>
          <View style={{ width: d, height: d, borderRadius: d / 2, borderWidth: 1.5, borderColor: c.unread ? theme.accent : theme.line, alignItems: 'center', justifyContent: 'center' }}>
            <Dot size={d * 0.34}>{initials(c.other_name ?? c.title ?? '')}</Dot>
          </View>
          <T size={11} numberOfLines={1}>{(c.other_name ?? c.title ?? '').split(' ')[0]}</T>
        </Pressable>
      ))}
    </View>
  );
});

const CarteiraMes = memo(function CarteiraMes({ w, h, height, theme }: WProps) {
  const wl = useWallet();
  const { go } = useNav();
  const data = useMemo(() => {
    const base = wl.prefs?.base ?? 'AOA';
    const same = wl.accounts.filter((a) => a.currency === base);
    const total = same.reduce((s, a) => s + balanceOf(a, wl.txs), 0);
    const ids = new Set(same.map((a) => a.id));
    const month = new Date().toISOString().slice(0, 7);
    const spent = wl.txs.filter((t) => t.type === 'despesa' && ids.has(t.accountId) && t.date.startsWith(month)).reduce((s, t) => s + t.amount, 0);
    const byCat: Record<string, number> = {};
    wl.txs.filter((t) => t.type === 'despesa' && ids.has(t.accountId) && t.date.startsWith(month)).forEach((t) => { byCat[t.category] = (byCat[t.category] ?? 0) + t.amount; });
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const budget = Object.values(wl.budgets ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    return { base, total, spent, top, budget, others: wl.accounts.length - same.length };
  }, [wl]);
  if (!wl.ready) return <View style={{ flex: 1 }} />;
  if (!wl.accounts.length) return <Invite title={tLauncher('w_telefone.carteira')} hint={tLauncher('w_telefone.crie_conta_ver_saldo')} icon="carteira" compact={w < 2} onPress={() => go('wallet')} />;
  return (
    <Tap onPress={() => go('wallet')} label={tLauncher('w_telefone.saldo_despesas_mes', { v: money(data.total, data.base), v2: money(data.spent, data.base) })} style={{ padding: 16, justifyContent: 'space-between', gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Label accent>{tLauncher('w_telefone.carteira')}</Label>{data.others > 0 && <T size={11} muted>{tLauncher('w_telefone.noutras_moedas', { others: data.others })}</T>}</View>
      <BigNum value={money(data.total, data.base)} size={Math.min(26, height * (h >= 2 ? 0.17 : 0.3))} />
      <T size={12} muted numberOfLines={1}>{tLauncher('w_telefone.gasto_este_mes', { v: money(data.spent, data.base) })}</T>
      {data.budget > 0 && <Progress value={data.spent / data.budget} color={data.spent > data.budget ? theme.accent : theme.ink} />}
      {h >= 2 && w >= 2 && data.top.map(([cat, v]) => (
        <View key={cat} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T size={12} numberOfLines={1} style={{ flex: 1 }}>{cat}</T><T size={12} muted>{money(v, data.base)}</T></View>
      ))}
    </Tap>
  );
});

const FicheirosRecentes = memo(function FicheirosRecentes({ w, h, theme }: WProps) {
  const files = useRecentFiles();
  const { go } = useNav();
  if (files.value === undefined) return <View style={{ flex: 1 }} />;
  if (!files.value) return <Invite title={tLauncher('w_telefone.ficheiros_recentes')} hint={tLauncher('w_telefone.autorize_acesso_aos_ficheiros')} icon="ficheiro" compact={w < 2} onPress={() => { if (!openSetup('multimedia')) go('files'); }} />;
  if (!files.value.length) return <Invite title={tLauncher('w_telefone.sem_documentos_recentes')} icon="ficheiro" compact={w < 2} onPress={() => go('files')} />;
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('files')} accessibilityRole="button" accessibilityLabel={tLauncher('w_telefone.abrir_ficheiros')}><Label accent>{tLauncher('w_telefone.recentes')}</Label></Pressable>
      {files.value.slice(0, Math.max(1, h * 2 - 1)).map((f) => (
        <Pressable key={f.id} onPress={() => go('files', f.mime === 'application/pdf' ? 'pdf' : 'index', f.mime === 'application/pdf' ? { uri: f.uri, title: f.name.replace(/\.pdf$/i, '') } : {})} accessibilityRole="button" accessibilityLabel={f.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 30 }}>
          <Icon name="ficheiro" size={16} color={theme.muted} />
          <T size={13} numberOfLines={1} style={{ flex: 1 }}>{f.name}</T>
          {w >= 4 && <T size={11} muted>{formatDate(new Date(f.modified), { day: 'numeric', month: 'short' })}</T>}
        </Pressable>
      ))}
    </View>
  );
});

const FotoDia = memo(function FotoDia({ w, width, height }: WProps) {
  const photos = usePhotos();
  const { go } = useNav();
  const list = photos.value;
  const pick = useMemo(() => {
    if (!list?.length) return null;
    // Uma fotografia diferente por dia, escolhida entre as 40 mais recentes.
    const day = Math.floor(Date.now() / 86400000);
    return list[day % list.length];
  }, [list]);
  if (list === undefined) return <View style={{ flex: 1 }} />;
  if (list === null) return <Invite title={tLauncher('w_telefone.fotografia_dia')} hint={tLauncher('w_telefone.autorize_fotografias_ver_dia')} icon="foto" compact={w < 2} onPress={() => go('gallery')} />;
  if (!pick) return <Invite title={tLauncher('w_telefone.sem_fotografias')} icon="foto" compact={w < 2} onPress={() => go('gallery')} />;
  return (
    <Tap onPress={() => { setViewerList(list ?? [pick]); go('files', 'foto', { uri: pick.uri }); }} label={tLauncher('w_telefone.fotografia_dia_abrir_galeria')} style={{ padding: 0 }}>
      <Image source={{ uri: pick.uri }} style={{ width, height }} resizeMode="cover" accessibilityIgnoresInvertColors />
      {w >= 2 && <View style={{ position: 'absolute', left: 12, bottom: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.45)' }}><T size={11} style={{ color: MEDIA.texto }}>{formatDate(new Date(pick.taken || pick.modified), { day: 'numeric', month: 'long', year: 'numeric' })}</T></View>}
    </Tap>
  );
});

const BateriaGlifo = memo(function BateriaGlifo({ w, h, width, height, theme }: WProps) {
  const s = usePoller(controlPoll);
  const pct = typeof s?.battery === 'number' ? s.battery : null;
  const charging = !!s?.charging;
  const low = pct !== null && pct <= 15 && !charging;
  const d = Math.min(height - 12, w >= 2 && h < 2 ? height - 12 : width - 12);
  const ring = (
    <Ring size={d} progress={pct === null ? null : pct / 100} dots={w >= 2 && h >= 2 ? 40 : 24} color={low ? theme.accent : theme.ink} live={charging} label={pct === null ? tLauncher('w_telefone.bateria_sem_leitura') : tLauncher('w_telefone.bateria_cento', { pct, v: charging ? tLauncher('w_telefone.carregar') : '' })}>
      <BigNum value={pct === null ? '--' : String(pct)} unit="%" size={d * 0.26} />
      {h >= 2 && w >= 2 && <T size={10} muted>{charging ? tLauncher('w_telefone.carregar_2') : s?.powerSave ? tLauncher('w_telefone.poupanca') : 'bateria'}</T>}
    </Ring>
  );
  if (w >= 2 && h < 2) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', padding: 8, gap: 12 }}>
        {ring}
        <View style={{ flex: 1 }}><T size={14} weight="600">{charging ? tLauncher('w_telefone.carregar_3') : low ? tLauncher('w_telefone.bateria_baixa') : tLauncher('w_telefone.bateria')}</T><T size={12} muted>{s?.powerSave ? tLauncher('w_telefone.poupanca_energia_ligada') : pct === null ? tLauncher('w_telefone.sem_leitura_neste_aparelho') : `${pct}%`}</T></View>
      </View>
    );
  }
  return <Pressable onPress={() => { try { Ponto?.openPanel('battery'); } catch {} }} accessibilityRole="button" accessibilityLabel={tLauncher('w_telefone.abrir_definicoes_bateria')} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{ring}</Pressable>;
});

type Toggle = { id: string; label: string; icon: IconName; on: boolean | null; run: () => void };
const Atalhos = memo(function Atalhos({ w, h, width, theme }: WProps) {
  const s = usePoller(controlPoll);
  const press = usePress();
  const [, force] = useState(0);
  const after = () => { controlPoll.read(); force((n) => n + 1); };
  const toggles: Toggle[] = [
    { id: 'lanterna', get label() { return tLauncher('w_telefone.lanterna'); }, icon: 'raio', on: s ? !!s.torch : null, run: () => { try { Ponto?.setTorch(!s?.torch); } catch {} after(); } },
    { id: 'dnd', get label() { return tLauncher('w_telefone.nao_incomodar'); }, icon: 'lua', on: s ? !!s.dnd : null, run: () => { if (!s?.dndAccess) { try { Ponto?.openDndAccess(); } catch {} return; } try { Ponto?.setDnd(!s.dnd); } catch {} after(); } },
    { id: 'wifi', label: 'Wi-Fi', icon: 'rede', on: s?.wifi ?? null, run: () => { try { Ponto?.openPanel('wifi'); } catch {} } },
    { id: 'bt', label: 'Bluetooth', icon: 'onda', on: s?.bluetooth ?? null, run: () => { try { Ponto?.openPanel('bluetooth'); } catch {} } },
    { id: 'rodar', get label() { return tLauncher('w_telefone.rodar_ecra'); }, icon: 'foto', on: s ? !!s.autoRotate : null, run: () => { if (!s?.canWriteSettings) { try { Ponto?.openWriteSettings(); } catch {} return; } try { Ponto?.setAutoRotate(!s.autoRotate); } catch {} after(); } },
    { id: 'local', get label() { return tLauncher('w_telefone.localizacao'); }, icon: 'estrela', on: s?.location ?? null, run: () => { try { Ponto?.openPanel('location'); } catch {} } },
    { id: 'som', label: s?.ringer === 'silent' ? tLauncher('w_telefone.silencio') : s?.ringer === 'vibrate' ? tLauncher('w_telefone.vibrar') : tLauncher('w_telefone.som'), icon: 'onda', on: s ? s.ringer === 'normal' : null, run: () => { const next = s?.ringer === 'normal' ? 'vibrate' : s?.ringer === 'vibrate' ? 'silent' : 'normal'; try { Ponto?.setRinger(next); } catch {} after(); } },
    { id: 'dados', get label() { return tLauncher('w_telefone.internet'); }, icon: 'rede', on: s ? s.network === 'mobile' || s.network === 'wifi' : null, run: () => { try { Ponto?.openPanel('internet'); } catch {} } },
  ];
  if (!Ponto) return <Invite title={tLauncher('w_telefone.atalhos_rapidos')} hint={tLauncher('w_telefone.disponiveis_app_instalada_android')} icon="raio" compact={w < 2} />;
  const n = w >= 4 ? (h >= 2 ? 8 : 4) : h >= 2 ? 4 : 2;
  const cols = w >= 4 ? 4 : 2;
  const size = Math.min(56, (width - 24) / cols - 12);
  return (
    <View style={{ flex: 1, padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'space-around', rowGap: 8 }}>
      {toggles.slice(0, n).map((t) => (
        <Pressable key={t.id} onPress={() => { tap('light'); t.run(); }} {...press} accessibilityRole="switch" accessibilityState={{ checked: !!t.on }} accessibilityLabel={t.label}
          style={{ width: (width - 20) / cols, alignItems: 'center', gap: 4 }}>
          <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.on ? theme.invert : 'transparent', borderWidth: t.on ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={t.icon} size={size * 0.4} color={t.on ? theme.onInvert : theme.ink} />
          </View>
          {h >= 2 || w >= 4 ? <T size={10} numberOfLines={1}>{t.label}</T> : null}
        </Pressable>
      ))}
    </View>
  );
});

const Rede = memo(function Rede({ w, theme }: WProps) {
  const s = usePoller(controlPoll);
  const kind = s?.network ?? 'unknown';
  const label = kind === 'wifi' ? 'Wi-Fi' : kind === 'mobile' ? tLauncher('w_telefone.dados_moveis') : kind === 'ethernet' ? tLauncher('w_telefone.cabo') : kind === 'none' ? tLauncher('w_telefone.sem_rede') : s?.airplane ? tLauncher('w_telefone.modo_aviao') : tLauncher('w_telefone.rede');
  return (
    <Tap onPress={() => { try { Ponto?.openPanel('internet'); } catch {} }} label={tLauncher('w_telefone.ligacao', { label })} style={{ padding: 12, flexDirection: w >= 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Icon name="rede" size={22} color={kind === 'none' ? theme.accent : theme.ink} />
      <View style={{ alignItems: w >= 2 ? 'flex-start' : 'center' }}>
        <T size={w >= 2 ? 14 : 11} weight="600" numberOfLines={1}>{label}</T>
        {w >= 2 && <T size={11} muted numberOfLines={1}>{s?.bluetooth ? tLauncher('w_telefone.bluetooth_ligado') : s?.airplane ? tLauncher('w_telefone.aviao_ligado') : tLauncher('w_telefone.toque_painel_rede')}</T>}
      </View>
    </Tap>
  );
});

const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(b / 1e6)} MB`);
const Espaco = memo(function Espaco({ w, h, theme }: WProps) {
  const st = useAppStorage();
  const { go } = useNav();
  if (st.value === undefined) return <View style={{ flex: 1 }} />;
  if (!st.value) return <Invite title={tLauncher('w_telefone.espaco_nothing')} hint={tLauncher('w_telefone.disponivel_app_instalada_android')} icon="disco" compact={w < 2} />;
  const total = st.value.cache + st.value.data;
  return (
    <Tap onPress={() => go(null, 'settings', { section: 'desempenho' })} label={tLauncher('w_telefone.nothing_ocupa_cache', { v: mb(total), v2: mb(st.value.cache) })} style={{ padding: 16, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="disco" size={16} />{w >= 2 && <Label>{tLauncher('w_telefone.espaco_nothing')}</Label>}</View>
      <BigNum value={mb(total)} size={h >= 2 ? 26 : 20} />
      {w >= 2 && <><Progress value={total ? st.value.cache / total : 0} color={theme.ink} /><T size={11} muted>{tLauncher('w_telefone.cache_dados', { v: mb(st.value.cache), v2: mb(st.value.data) })}</T></>}
    </Tap>
  );
});

const Anuncios = memo(function Anuncios({ w, h, height, theme }: WProps) {
  const ad = useAdBlock();
  const { go } = useNav();
  if (ad.value === undefined) return <View style={{ flex: 1 }} />;
  if (!ad.value) return <Invite title={tLauncher('w_telefone.bloqueio_anuncios')} hint={tLauncher('w_telefone.disponivel_app_instalada_android')} icon="escudo" compact={w < 2} />;
  if (!ad.value.running) return <Invite title={tLauncher('w_telefone.bloqueio_desligado')} hint={tLauncher('w_telefone.toque_ligar_nas_definicoes')} icon="escudo" compact={w < 2} onPress={() => { if (!openSetup('vpn')) go(null, 'settings', { section: 'anuncios' }); }} />;
  return (
    <Tap onPress={() => go(null, 'settings', { section: 'anuncios' })} label={tLauncher('w_telefone.anuncios_bloqueados_hoje', { today: ad.value.today })} style={{ padding: 16, justifyContent: 'space-between', alignItems: w >= 2 ? 'flex-start' : 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="escudo" size={16} color={theme.accent} />{w >= 2 && <Label>{tLauncher('w_telefone.anuncios_bloqueados')}</Label>}</View>
      <BigNum value={formatNumber(ad.value.today)} size={Math.min(32, height * (h >= 2 ? 0.26 : 0.36))} />
      <T size={11} muted numberOfLines={1}>{w >= 2 ? tLauncher('w_telefone.hoje_total', { total: formatNumber(ad.value.total) }) : 'hoje'}</T>
    </Tap>
  );
});

export function registerTelefone() {
  registerWidget({ type: 'por-ler', get label() { return tLauncher('w_telefone.mensagens_ler_2'); }, family: 'conversas', sizes: ['1x1', '2x1', '2x2', '4x2'], defaultSize: '2x2', render: PorLer, get description() { return tLauncher('w_telefone.conversas_mensagens_novas'); }, keywords: ['chat', 'mensagens'], apps: ['chat'] });
  registerWidget({ type: 'contactos', get label() { return tLauncher('w_telefone.contactos_favoritos'); }, family: 'conversas', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '4x1', render: Contactos, get description() { return tLauncher('w_telefone.pessoas_quem_fala_mais'); }, keywords: ['pessoas', 'amigos'], apps: ['chat'] });
  registerWidget({ type: 'carteira-mes', get label() { return tLauncher('w_telefone.carteira_mes'); }, family: 'carteira', sizes: ['2x1', '2x2', '4x2'], defaultSize: '2x2', render: CarteiraMes, get description() { return tLauncher('w_telefone.saldo_despesas_mes_maiores'); }, keywords: ['dinheiro', 'gastos', tLauncher('w_telefone.orcamento')], apps: ['wallet'] });
  registerWidget({ type: 'ficheiros-recentes', get label() { return tLauncher('w_telefone.ficheiros_recentes'); }, family: 'ficheiros', sizes: ['2x2', '4x2', '4x3'], defaultSize: '4x2', render: FicheirosRecentes, heavy: true, get description() { return tLauncher('w_telefone.documentos_mudaram_ha_menos'); }, keywords: ['documentos', 'pdf'], apps: ['files'] });
  registerWidget({ type: 'foto-dia', get label() { return tLauncher('w_telefone.fotografia_dia'); }, family: 'ficheiros', sizes: ['1x1', '2x2', '4x2', '4x4'], defaultSize: '2x2', render: FotoDia, heavy: true, bg: 'cartao', get description() { return tLauncher('w_telefone.fotografia_galeria_diferente_cada'); }, keywords: ['galeria', tLauncher('w_telefone.memoria')], apps: ['gallery'] });
  registerWidget({ type: 'bateria-glifo', get label() { return tLauncher('w_telefone.bateria_anel'); }, family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x2', render: BateriaGlifo, get description() { return tLauncher('w_telefone.anel_luz_carga_ponto'); }, keywords: ['carga', 'energia'] });
  registerWidget({ type: 'atalhos', get label() { return tLauncher('w_telefone.atalhos_rapidos'); }, family: 'sistema', sizes: ['2x1', '2x2', '4x1', '4x2'], defaultSize: '2x2', render: Atalhos, get description() { return tLauncher('w_telefone.lanterna_nao_incomodar_wi'); }, keywords: [tLauncher('w_telefone.definicoes'), 'lanterna', 'wifi'] });
  registerWidget({ type: 'rede', get label() { return tLauncher('w_telefone.rede'); }, family: 'sistema', sizes: ['1x1', '2x1'], defaultSize: '2x1', render: Rede, get description() { return tLauncher('w_telefone.wi_fi_dados_moveis'); }, keywords: ['internet', 'wifi', 'dados'] });
  registerWidget({ type: 'espaco', get label() { return tLauncher('w_telefone.espaco_nothing'); }, family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Espaco, get description() { return tLauncher('w_telefone.quanto_ocupam_dados_cache'); }, keywords: ['armazenamento', 'cache'] });
  registerWidget({ type: 'anuncios', get label() { return tLauncher('w_telefone.anuncios_bloqueados'); }, family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Anuncios, get description() { return tLauncher('w_telefone.contador_bloqueio_anuncios_nothing'); }, keywords: ['publicidade', 'privacidade'], apps: ['browser'] });
}

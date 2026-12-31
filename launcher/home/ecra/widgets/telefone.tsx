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

/*
 * Conversas, Carteira, Ficheiros e o telefone: mensagens por ler, contactos favoritos, saldo e despesas do mês,
 * ficheiros recentes, fotografia do dia, bateria em anel de luz, atalhos rápidos, rede, espaço do NOTHING e o
 * contador do bloqueio de anúncios. Os atalhos são a própria pessoa a mexer no telefone, como na Central.
 */

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase() ?? '').join('') || '?';

const PorLer = memo(function PorLer({ w, h, height, theme }: WProps) {
  const inbox = useInbox();
  const { go } = useNav();
  if (inbox.value === undefined) return inbox.error ? <Invite title="Conversas" hint="Entre nas Conversas para ver as mensagens." icon="mensagem" compact={w < 2} onPress={() => go('chat')} /> : <View style={{ flex: 1 }} />;
  const unread = inbox.value.filter((c) => c.unread > 0);
  const total = unread.reduce((a, c) => a + (Number(c.unread) || 0), 0);
  if (w < 2 || h < 2) {
    return (
      <Tap onPress={() => go('chat')} label={total ? `${total} mensagens por ler` : 'Sem mensagens por ler'} style={{ flexDirection: w >= 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 }}>
        <View><Icon name="mensagem" size={Math.min(26, height * 0.3)} />{total > 0 && <View style={{ position: 'absolute', right: -4, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent }} />}</View>
        <BigNum value={String(total)} size={Math.min(26, height * 0.32)} />
        {w >= 2 && <T size={12} muted>por ler</T>}
      </Tap>
    );
  }
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('chat')} accessibilityRole="button" accessibilityLabel="Abrir as Conversas" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label accent={total > 0}>Por ler</Label><T size={12} muted>{String(total)}</T>
      </Pressable>
      {!unread.length && <T size={13} muted>Está tudo lido.</T>}
      {unread.slice(0, h * 2 - 1).map((c) => (
        <Pressable key={c.conversation_id} onPress={() => go('chat')} accessibilityRole="button" accessibilityLabel={`${c.title ?? c.other_name ?? 'Conversa'}, ${c.unread} por ler`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: theme.invert, alignItems: 'center', justifyContent: 'center' }}><T size={11} weight="700" style={{ color: theme.onInvert }}>{initials(c.title ?? c.other_name ?? '')}</T></View>
          <View style={{ flex: 1 }}>
            <T size={13} weight="600" numberOfLines={1}>{c.title ?? c.other_name ?? 'Conversa'}</T>
            <T size={11} muted numberOfLines={1}>{c.last_deleted ? 'Mensagem apagada' : c.last_body ?? ''}</T>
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
  if (!people.length) return <Invite title="Contactos favoritos" hint="As pessoas com quem fala mais nas Conversas." icon="pessoa" compact={w < 2} onPress={() => go('chat')} />;
  const cols = w >= 4 ? 4 : 2;
  const d = Math.min(52, (width - 28) / cols - 14);
  return (
    <View style={{ flex: 1, padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'space-around', rowGap: 8 }}>
      {people.map((c) => (
        <Pressable key={c.conversation_id} onPress={() => go('chat')} {...press} accessibilityRole="button" accessibilityLabel={`Abrir as Conversas com ${c.other_name ?? 'contacto'}`} style={{ width: (width - 24) / cols, alignItems: 'center', gap: 4 }}>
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
  if (!wl.accounts.length) return <Invite title="Carteira" hint="Crie uma conta para ver o saldo aqui." icon="carteira" compact={w < 2} onPress={() => go('wallet')} />;
  return (
    <Tap onPress={() => go('wallet')} label={`Saldo ${money(data.total, data.base)}, despesas do mês ${money(data.spent, data.base)}`} style={{ padding: 16, justifyContent: 'space-between', gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Label accent>Carteira</Label>{data.others > 0 && <T size={11} muted>{`+${data.others} noutras moedas`}</T>}</View>
      <BigNum value={money(data.total, data.base)} size={Math.min(26, height * (h >= 2 ? 0.17 : 0.3))} />
      <T size={12} muted numberOfLines={1}>{`Gasto este mês: ${money(data.spent, data.base)}`}</T>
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
  if (!files.value) return <Invite title="Ficheiros recentes" hint="Autorize o acesso aos ficheiros." icon="ficheiro" compact={w < 2} onPress={() => { if (!openSetup('multimedia')) go('files'); }} />;
  if (!files.value.length) return <Invite title="Sem documentos recentes" icon="ficheiro" compact={w < 2} onPress={() => go('files')} />;
  return (
    <View style={{ flex: 1, padding: 16, gap: 8 }}>
      <Pressable onPress={() => go('files')} accessibilityRole="button" accessibilityLabel="Abrir os Ficheiros"><Label accent>Recentes</Label></Pressable>
      {files.value.slice(0, Math.max(1, h * 2 - 1)).map((f) => (
        <Pressable key={f.id} onPress={() => go('files', f.mime === 'application/pdf' ? 'pdf' : 'index', f.mime === 'application/pdf' ? { uri: f.uri, title: f.name.replace(/\.pdf$/i, '') } : {})} accessibilityRole="button" accessibilityLabel={f.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 30 }}>
          <Icon name="ficheiro" size={16} color={theme.muted} />
          <T size={13} numberOfLines={1} style={{ flex: 1 }}>{f.name}</T>
          {w >= 4 && <T size={11} muted>{new Date(f.modified).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}</T>}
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
  if (list === null) return <Invite title="Fotografia do dia" hint="Autorize as fotografias para ver uma por dia." icon="foto" compact={w < 2} onPress={() => go('gallery')} />;
  if (!pick) return <Invite title="Sem fotografias" icon="foto" compact={w < 2} onPress={() => go('gallery')} />;
  return (
    <Tap onPress={() => { setViewerList(list ?? [pick]); go('files', 'foto', { uri: pick.uri }); }} label="Fotografia do dia. Abrir na Galeria" style={{ padding: 0 }}>
      <Image source={{ uri: pick.uri }} style={{ width, height }} resizeMode="cover" accessibilityIgnoresInvertColors />
      {w >= 2 && <View style={{ position: 'absolute', left: 12, bottom: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.45)' }}><T size={11} style={{ color: MEDIA.texto }}>{new Date(pick.taken || pick.modified).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })}</T></View>}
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
    <Ring size={d} progress={pct === null ? null : pct / 100} dots={w >= 2 && h >= 2 ? 40 : 24} color={low ? theme.accent : theme.ink} live={charging} label={pct === null ? 'Bateria sem leitura' : `Bateria a ${pct} por cento${charging ? ', a carregar' : ''}`}>
      <BigNum value={pct === null ? '--' : String(pct)} unit="%" size={d * 0.26} />
      {h >= 2 && w >= 2 && <T size={10} muted>{charging ? 'a carregar' : s?.powerSave ? 'poupança' : 'bateria'}</T>}
    </Ring>
  );
  if (w >= 2 && h < 2) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', padding: 8, gap: 12 }}>
        {ring}
        <View style={{ flex: 1 }}><T size={14} weight="600">{charging ? 'A carregar' : low ? 'Bateria baixa' : 'Bateria'}</T><T size={12} muted>{s?.powerSave ? 'Poupança de energia ligada' : pct === null ? 'Sem leitura neste aparelho' : `${pct}%`}</T></View>
      </View>
    );
  }
  return <Pressable onPress={() => { try { Ponto?.openPanel('battery'); } catch {} }} accessibilityRole="button" accessibilityLabel="Abrir as definições da bateria" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{ring}</Pressable>;
});

type Toggle = { id: string; label: string; icon: IconName; on: boolean | null; run: () => void };
const Atalhos = memo(function Atalhos({ w, h, width, theme }: WProps) {
  const s = usePoller(controlPoll);
  const press = usePress();
  const [, force] = useState(0);
  const after = () => { controlPoll.read(); force((n) => n + 1); };
  const toggles: Toggle[] = [
    { id: 'lanterna', label: 'Lanterna', icon: 'raio', on: s ? !!s.torch : null, run: () => { try { Ponto?.setTorch(!s?.torch); } catch {} after(); } },
    { id: 'dnd', label: 'Não incomodar', icon: 'lua', on: s ? !!s.dnd : null, run: () => { if (!s?.dndAccess) { try { Ponto?.openDndAccess(); } catch {} return; } try { Ponto?.setDnd(!s.dnd); } catch {} after(); } },
    { id: 'wifi', label: 'Wi-Fi', icon: 'rede', on: s?.wifi ?? null, run: () => { try { Ponto?.openPanel('wifi'); } catch {} } },
    { id: 'bt', label: 'Bluetooth', icon: 'onda', on: s?.bluetooth ?? null, run: () => { try { Ponto?.openPanel('bluetooth'); } catch {} } },
    { id: 'rodar', label: 'Rodar ecrã', icon: 'foto', on: s ? !!s.autoRotate : null, run: () => { if (!s?.canWriteSettings) { try { Ponto?.openWriteSettings(); } catch {} return; } try { Ponto?.setAutoRotate(!s.autoRotate); } catch {} after(); } },
    { id: 'local', label: 'Localização', icon: 'estrela', on: s?.location ?? null, run: () => { try { Ponto?.openPanel('location'); } catch {} } },
    { id: 'som', label: s?.ringer === 'silent' ? 'Silêncio' : s?.ringer === 'vibrate' ? 'Vibrar' : 'Som', icon: 'onda', on: s ? s.ringer === 'normal' : null, run: () => { const next = s?.ringer === 'normal' ? 'vibrate' : s?.ringer === 'vibrate' ? 'silent' : 'normal'; try { Ponto?.setRinger(next); } catch {} after(); } },
    { id: 'dados', label: 'Internet', icon: 'rede', on: s ? s.network === 'mobile' || s.network === 'wifi' : null, run: () => { try { Ponto?.openPanel('internet'); } catch {} } },
  ];
  if (!Ponto) return <Invite title="Atalhos rápidos" hint="Disponíveis na app instalada no Android." icon="raio" compact={w < 2} />;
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
  const label = kind === 'wifi' ? 'Wi-Fi' : kind === 'mobile' ? 'Dados móveis' : kind === 'ethernet' ? 'Cabo' : kind === 'none' ? 'Sem rede' : s?.airplane ? 'Modo de avião' : 'Rede';
  return (
    <Tap onPress={() => { try { Ponto?.openPanel('internet'); } catch {} }} label={`Ligação: ${label}`} style={{ padding: 12, flexDirection: w >= 2 ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Icon name="rede" size={22} color={kind === 'none' ? theme.accent : theme.ink} />
      <View style={{ alignItems: w >= 2 ? 'flex-start' : 'center' }}>
        <T size={w >= 2 ? 14 : 11} weight="600" numberOfLines={1}>{label}</T>
        {w >= 2 && <T size={11} muted numberOfLines={1}>{s?.bluetooth ? 'Bluetooth ligado' : s?.airplane ? 'Avião ligado' : 'Toque para o painel de rede'}</T>}
      </View>
    </Tap>
  );
});

const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(b / 1e6)} MB`);
const Espaco = memo(function Espaco({ w, h, theme }: WProps) {
  const st = useAppStorage();
  const { go } = useNav();
  if (st.value === undefined) return <View style={{ flex: 1 }} />;
  if (!st.value) return <Invite title="Espaço do NOTHING" hint="Disponível na app instalada no Android." icon="disco" compact={w < 2} />;
  const total = st.value.cache + st.value.data;
  return (
    <Tap onPress={() => go(null, 'settings', { section: 'desempenho' })} label={`O NOTHING ocupa ${mb(total)}, ${mb(st.value.cache)} em cache`} style={{ padding: 16, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="disco" size={16} />{w >= 2 && <Label>Espaço do NOTHING</Label>}</View>
      <BigNum value={mb(total)} size={h >= 2 ? 26 : 20} />
      {w >= 2 && <><Progress value={total ? st.value.cache / total : 0} color={theme.ink} /><T size={11} muted>{`${mb(st.value.cache)} em cache, ${mb(st.value.data)} em dados`}</T></>}
    </Tap>
  );
});

const Anuncios = memo(function Anuncios({ w, h, height, theme }: WProps) {
  const ad = useAdBlock();
  const { go } = useNav();
  if (ad.value === undefined) return <View style={{ flex: 1 }} />;
  if (!ad.value) return <Invite title="Bloqueio de anúncios" hint="Disponível na app instalada no Android." icon="escudo" compact={w < 2} />;
  if (!ad.value.running) return <Invite title="Bloqueio desligado" hint="Toque para o ligar nas definições." icon="escudo" compact={w < 2} onPress={() => { if (!openSetup('vpn')) go(null, 'settings', { section: 'anuncios' }); }} />;
  return (
    <Tap onPress={() => go(null, 'settings', { section: 'anuncios' })} label={`${ad.value.today} anúncios bloqueados hoje`} style={{ padding: 16, justifyContent: 'space-between', alignItems: w >= 2 ? 'flex-start' : 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="escudo" size={16} color={theme.accent} />{w >= 2 && <Label>Anúncios bloqueados</Label>}</View>
      <BigNum value={ad.value.today.toLocaleString('pt-PT')} size={Math.min(32, height * (h >= 2 ? 0.26 : 0.36))} />
      <T size={11} muted numberOfLines={1}>{w >= 2 ? `hoje, ${ad.value.total.toLocaleString('pt-PT')} no total` : 'hoje'}</T>
    </Tap>
  );
});

export function registerTelefone() {
  registerWidget({ type: 'por-ler', label: 'Mensagens por ler', family: 'conversas', sizes: ['1x1', '2x1', '2x2', '4x2'], defaultSize: '2x2', render: PorLer, description: 'Conversas com mensagens novas.', keywords: ['chat', 'mensagens'], apps: ['chat'] });
  registerWidget({ type: 'contactos', label: 'Contactos favoritos', family: 'conversas', sizes: ['2x1', '4x1', '2x2', '4x2'], defaultSize: '4x1', render: Contactos, description: 'As pessoas com quem fala mais nas Conversas.', keywords: ['pessoas', 'amigos'], apps: ['chat'] });
  registerWidget({ type: 'carteira-mes', label: 'Carteira do mês', family: 'carteira', sizes: ['2x1', '2x2', '4x2'], defaultSize: '2x2', render: CarteiraMes, description: 'Saldo, despesas do mês e as maiores categorias.', keywords: ['dinheiro', 'gastos', 'orçamento'], apps: ['wallet'] });
  registerWidget({ type: 'ficheiros-recentes', label: 'Ficheiros recentes', family: 'ficheiros', sizes: ['2x2', '4x2', '4x3'], defaultSize: '4x2', render: FicheirosRecentes, heavy: true, description: 'Os documentos que mudaram há menos tempo.', keywords: ['documentos', 'pdf'], apps: ['files'] });
  registerWidget({ type: 'foto-dia', label: 'Fotografia do dia', family: 'ficheiros', sizes: ['1x1', '2x2', '4x2', '4x4'], defaultSize: '2x2', render: FotoDia, heavy: true, bg: 'cartao', description: 'Uma fotografia da Galeria, diferente cada dia.', keywords: ['galeria', 'memória'], apps: ['gallery'] });
  registerWidget({ type: 'bateria-glifo', label: 'Bateria em anel', family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x2', render: BateriaGlifo, description: 'Anel de luz da carga; o ponto seguinte pisca ao carregar.', keywords: ['carga', 'energia'] });
  registerWidget({ type: 'atalhos', label: 'Atalhos rápidos', family: 'sistema', sizes: ['2x1', '2x2', '4x1', '4x2'], defaultSize: '2x2', render: Atalhos, description: 'Lanterna, não incomodar, Wi-Fi, Bluetooth e mais.', keywords: ['definições', 'lanterna', 'wifi'] });
  registerWidget({ type: 'rede', label: 'Rede', family: 'sistema', sizes: ['1x1', '2x1'], defaultSize: '2x1', render: Rede, description: 'Wi-Fi, dados móveis ou sem rede.', keywords: ['internet', 'wifi', 'dados'] });
  registerWidget({ type: 'espaco', label: 'Espaço do NOTHING', family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Espaco, description: 'Quanto ocupam os dados e a cache do NOTHING.', keywords: ['armazenamento', 'cache'] });
  registerWidget({ type: 'anuncios', label: 'Anúncios bloqueados', family: 'sistema', sizes: ['1x1', '2x1', '2x2'], defaultSize: '2x1', render: Anuncios, description: 'Contador do bloqueio de anúncios do NOTHING.', keywords: ['publicidade', 'privacidade'], apps: ['browser'] });
}

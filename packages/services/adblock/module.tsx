import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { hasModule, registerModule } from '@nothing/core/registry';
import { openInside } from '@nothing/core/openInside';
import { Button, Card, Chip, Chips, Dot, Field, Row, Screen, SectionTitle, T, SwitchRow } from '@nothing/ui/componentes';
import { PontoAdBlock, type AdBlockStats, type AdBlockStatus, type AdBlockUpstream } from '@nothing/native/adblock';
import { BASE_ID, BUILTIN, LISTS } from './lists';
import { openSetup } from '../setup/store';
import {
  addAllowed, ensureBase, isRefreshing, maybeAutoRefresh, refreshLists, removeAllowed, setPrefs, systemWideAvailable, useAdBlockPrefs,
  type RefreshResult,
} from './store';

/*
 * Bloqueio de anúncios: ecrã do launcher (Definições, Bloqueio de anúncios, e nothingapp://m/adblock) e do Navegador.
 * Bloqueio de todo o telefone por DNS (VPN local) nas compilações que o têm; nas outras, só o bloqueio
 * dentro das páginas abertas no NOTHING. Os textos dizem o que o bloqueio não consegue fazer.
 */

const UPSTREAMS: { id: AdBlockUpstream; label: string; desc: string }[] = [
  { id: 'sistema', label: 'Do sistema', desc: 'O servidor DNS da rede Wi-Fi ou dos dados móveis.' },
  { id: 'cloudflare', label: 'Cloudflare', desc: '1.1.1.1. Rápido, sem registos que identifiquem a pessoa.' },
  { id: 'quad9', label: 'Quad9', desc: '9.9.9.9. Bloqueia também domínios maliciosos.' },
  { id: 'adguard', label: 'AdGuard DNS', desc: '94.140.14.14. Tem a sua própria lista de anúncios, que se soma às do NOTHING.' },
  { id: 'familia', label: 'Cloudflare para famílias', desc: '1.1.1.3. Bloqueia também conteúdo para adultos e domínios maliciosos.' },
];

const num = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const date = (ms?: number) => {
  if (!ms) return '';
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

function readStatus(): AdBlockStatus | null { try { return PontoAdBlock?.status() ?? null; } catch { return null; } }
function readStats(): AdBlockStats | null { try { return PontoAdBlock?.stats(10) ?? null; } catch { return null; } }

function refreshMessage(r: RefreshResult): string {
  if (r.skipped === 'rede') return 'As listas só se actualizam em Wi-Fi. Ligue-se a uma rede Wi-Fi ou permita os dados móveis.';
  if (r.skipped === 'sem-modulo') return 'Disponível na app instalada no Android.';
  if (r.skipped === 'a-decorrer') return 'A actualização já estava a decorrer.';
  if (r.failed.length) return r.failed.map((f) => `${LISTS.find((l) => l.id === f.id)?.name ?? f.id}: ${f.error}`).join('\n');
  return r.ok.length ? 'Listas actualizadas.' : 'As listas já estavam actualizadas.';
}

/** Conteúdo do ecrã, usado nas Definições e no ecrã próprio. */
export function AdBlockPanel() {
  const { prefs, meta } = useAdBlockPrefs();
  const system = systemWideAvailable();
  const [status, setStatus] = useState<AdBlockStatus | null>(readStatus);
  const [stats, setStats] = useState<AdBlockStats | null>(readStats);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [allowText, setAllowText] = useState('');
  const mounted = useRef(true);

  const read = useCallback(() => { setStatus(readStatus()); setStats(readStats()); }, []);
  useEffect(() => {
    mounted.current = true;
    ensureBase().then(read).catch(() => {});
    let timer: ReturnType<typeof setInterval> | null = setInterval(read, 3000);
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') { read(); if (!timer) timer = setInterval(read, 3000); }
      else if (timer) { clearInterval(timer); timer = null; }
    });
    let sub: { remove(): void } | null = null;
    try { sub = PontoAdBlock?.addListener('onState', read) ?? null; } catch {}
    return () => { mounted.current = false; if (timer) clearInterval(timer); app.remove(); sub?.remove(); };
  }, [read]);

  const update = async (force: boolean) => {
    setBusy(true); setMsg(null);
    try {
      const r = await refreshLists({ force, onProgress: (m) => { if (mounted.current) setProgress(m); } });
      if (mounted.current) setMsg(refreshMessage(r));
    } finally {
      if (mounted.current) { setBusy(false); setProgress(''); read(); }
    }
  };

  const turnOn = async () => {
    if (!PontoAdBlock) return;
    setBusy(true); setMsg(null);
    try {
      await ensureBase();
      if (!PontoAdBlock.isPrepared()) {
        const ok = await PontoAdBlock.prepare();
        if (!ok) { setMsg('Sem a autorização do Android o bloqueio não liga. Toque em Ligar e escolha OK no aviso de ligação VPN.'); return; }
      }
      const r = PontoAdBlock.start();
      if (r === 'consent') { setMsg('O Android ainda não autorizou a VPN do NOTHING. Autorize no passo que abriu e toque em Ligar de novo.'); openSetup('vpn'); }
      else if (r === 'unsupported') setMsg('Esta versão do NOTHING não tem o bloqueio de todo o telefone.');
      else if (r === 'error') setMsg(readStatus()?.error ?? 'Não foi possível ligar o bloqueio. Tente de novo.');
      // Primeira vez: descarrega as listas escolhidas (até lá vale a lista mínima incluída na app).
      if (r === 'ok' && prefs.lists.some((id) => !meta[id]?.updatedAt) && !isRefreshing()) {
        refreshLists({ onProgress: (m) => { if (mounted.current) setProgress(m); } }).then((res) => {
          if (!mounted.current) return;
          setProgress('');
          if (res.skipped === 'rede') setMsg(`Bloqueio ligado com a lista mínima (${BUILTIN.length} domínios). As listas completas descarregam-se quando houver Wi-Fi.`);
          else setMsg(refreshMessage(res));
          read();
        }).catch(() => {});
      }
    } finally {
      if (mounted.current) { setBusy(false); setTimeout(read, 600); }
    }
  };

  const turnOff = () => { try { PontoAdBlock?.stop(); } catch {} setTimeout(read, 400); };
  const running = !!status?.running;
  const strict = status?.privateDns === 'hostname';

  return (
    <>
      {system ? (
        <Card>
          <Dot size={22}>{running ? 'Ligado' : 'Desligado'}</Dot>
          <T size={14} muted style={{ marginTop: 8 }}>
            {running
              ? `A bloquear anúncios e rastreadores em todas as apps e sites, com ${num(status?.domains ?? 0)} domínios nas listas.`
              : 'Bloqueia anúncios e rastreadores em todas as apps e sites do telefone, sem root. O Android mostra um ícone de chave enquanto está ligado.'}
          </T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              {running
                ? <Button kind="ghost" label="Desligar" onPress={turnOff} disabled={busy} />
                : <Button kind="accent" label={busy ? 'A ligar' : 'Ligar'} onPress={turnOn} disabled={busy} />}
            </View>
          </View>
          {!!status?.error && !running && <T size={13} muted style={{ marginTop: 8 }}>{status.error}</T>}
        </Card>
      ) : (
        <Card>
          <Dot size={22}>Dentro do NOTHING</Dot>
          <T size={14} muted style={{ marginTop: 8 }}>
            {Platform.OS === 'android'
              ? 'Nesta versão o bloqueio actua nas páginas abertas no NOTHING: Navegador, páginas das apps e leitor de vídeo. A versão da Play Store não pode bloquear anúncios noutras apps, por regra da Google.'
              : 'Disponível na app instalada no Android.'}
          </T>
        </Card>
      )}

      {strict && system && (
        <Card>
          <T weight="700">DNS privado com nome de servidor</T>
          <T size={14} muted style={{ marginTop: 4 }}>Com o DNS privado definido para um servidor próprio, o Android envia os pedidos directamente para esse servidor e o bloqueio não os vê. Mude para Automático ou Desligado em Definições, Rede e Internet, DNS privado.</T>
          <Button kind="ghost" label="Abrir as definições de rede" onPress={() => { try { PontoAdBlock?.openNetworkSettings(); } catch {} }} style={{ marginTop: 12 }} />
        </Card>
      )}

      {system && stats && (
        <>
          <SectionTitle>Bloqueados</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {[['Hoje', stats.today], ['No total', stats.total], ['Pedidos DNS', stats.queries]].map(([l, v]) => (
              <View key={String(l)} style={{ flex: 1 }}>
                <Dot size={24} accessibilityLabel={`${l}: ${num(Number(v))}`}>{num(Number(v))}</Dot>
                <T size={13} muted>{String(l)}</T>
              </View>
            ))}
          </View>
          {stats.total > 0 && <T size={13} muted>{`Desde ${date(stats.since)}. Os contadores ficam só neste telefone.`}</T>}
          {stats.top.length > 0 && (
            <>
              <SectionTitle>Mais bloqueados</SectionTitle>
              {stats.top.map((t) => (
                <Row key={t.domain} title={t.domain} subtitle={`${num(t.count)} ${t.count === 1 ? 'vez' : 'vezes'}. Toque para permitir este domínio.`}
                  onPress={async () => { const d = await addAllowed(t.domain); if (d) setMsg(`${d} passou para os permitidos.`); }} right={<View />} />
              ))}
              <Button kind="ghost" label="Repor os contadores" onPress={() => { try { PontoAdBlock?.resetStats(); } catch {} read(); }} />
            </>
          )}
        </>
      )}

      <SectionTitle>Listas de bloqueio</SectionTitle>
      <T size={14} muted>{`Descarregadas de projectos abertos e guardadas no telefone. A lista mínima incluída na app (${BUILTIN.length} domínios) funciona antes da primeira transferência.`}</T>
      {LISTS.map((l) => {
        const on = prefs.lists.includes(l.id);
        const m = meta[l.id];
        const info = m?.error ? `Falhou: ${m.error}` : m?.updatedAt ? `${num(m.domains ?? 0)} domínios, actualizada a ${date(m.updatedAt)}` : on ? 'Por descarregar' : '';
        return (
          <Row key={l.id} title={`${l.name}${on ? '' : ' (desligada)'}`} subtitle={[l.desc, `Licença ${l.licence}.`, info].filter(Boolean).join(' ')}
            onPress={() => setPrefs({ lists: on ? prefs.lists.filter((x) => x !== l.id) : [...prefs.lists, l.id] })}
            right={<T size={13} weight="600">{on ? 'Ligada' : 'Ligar'}</T>} />
        );
      })}
      {!!meta[BASE_ID]?.domains && <T size={13} muted>{`Lista mínima: ${num(meta[BASE_ID]?.domains ?? 0)} domínios.`}</T>}
      <Button label={busy && progress ? progress : 'Actualizar agora'} onPress={() => update(true)} disabled={busy || !PontoAdBlock} />
      <Chips>
        <Chip label="Só em Wi-Fi" active={prefs.wifiOnly} onPress={() => setPrefs({ wifiOnly: true })} />
        <Chip label="Também com dados móveis" active={!prefs.wifiOnly} onPress={() => setPrefs({ wifiOnly: false })} />
      </Chips>
      <Chips>
        <Chip label="Actualizar todas as semanas" active={prefs.autoUpdate} onPress={() => setPrefs({ autoUpdate: true })} />
        <Chip label="Só quando eu pedir" active={!prefs.autoUpdate} onPress={() => setPrefs({ autoUpdate: false })} />
      </Chips>
      <T size={13} muted>Actualizar agora usa a rede que estiver ligada. As listas completas têm entre 2 e 5 MB cada.</T>

      <SectionTitle>Permitidos</SectionTitle>
      <T size={14} muted>Domínios que nunca são bloqueados, com os seus subdomínios. Use quando uma app ou site deixar de funcionar.</T>
      <Field placeholder="exemplo.com" value={allowText} onChangeText={setAllowText} autoCapitalize="none" autoCorrect={false} keyboardType="url"
        onSubmitEditing={async () => { const d = await addAllowed(allowText); setMsg(d ? `${d} passou para os permitidos.` : 'Escreva um domínio válido, por exemplo exemplo.com.'); if (d) setAllowText(''); }} returnKeyType="done" />
      <Button kind="ghost" label="Juntar aos permitidos" onPress={async () => { const d = await addAllowed(allowText); setMsg(d ? `${d} passou para os permitidos.` : 'Escreva um domínio válido, por exemplo exemplo.com.'); if (d) setAllowText(''); }} />
      {prefs.allow.map((d) => <Row key={d} title={d} subtitle="Toque para voltar a bloquear" onPress={() => removeAllowed(d)} right={<View />} />)}

      {system && (
        <>
          <SectionTitle>Servidor DNS</SectionTitle>
          <T size={14} muted>Para onde seguem os pedidos que não são bloqueados.</T>
          <Chips>{UPSTREAMS.map((u) => <Chip key={u.id} label={u.label} active={prefs.upstream === u.id} onPress={() => setPrefs({ upstream: u.id })} />)}</Chips>
          <T size={13} muted>{UPSTREAMS.find((u) => u.id === prefs.upstream)?.desc}</T>
        </>
      )}

      <SectionTitle>Páginas abertas no FDAIE</SectionTitle>
      <T size={14} muted>Recusa janelas e redireccionamentos para domínios de anúncios e esconde espaços de anúncio comuns no Navegador e nas páginas das apps.</T>
      <SwitchRow title="Bloquear anúncios nas páginas" value={prefs.inApp} onValueChange={(v) => setPrefs({ inApp: v })} />

      {system && (
        <>
          <SectionTitle>Atalhos</SectionTitle>
          <Row title="Juntar o mosaico Bloquear anúncios" subtitle="Liga e desliga a partir das Definições rápidas do Android" onPress={() => { const ok = PontoAdBlock?.requestTile(); setMsg(ok ? 'O Android vai perguntar se quer juntar o mosaico.' : 'Junte o mosaico ao editar as Definições rápidas, no lápis do painel do Android.'); }} />
          <Row title="VPN sempre activa" subtitle="Para o bloqueio voltar a ligar sozinho depois de reiniciar o telefone, escolha NOTHING e ligue VPN sempre activa" onPress={() => { try { PontoAdBlock?.openVpnSettings(); } catch {} }} />
        </>
      )}

      {!!msg && <T size={13} muted selectable>{msg}</T>}

      <SectionTitle>O que não é possível bloquear</SectionTitle>
      <T size={14} muted>Nenhum bloqueador consegue retirar 100% dos anúncios. Este bloqueia pelo nome do servidor, por isso:</T>
      <T size={14} muted>Anúncios servidos pelos mesmos servidores do conteúdo continuam a aparecer, como os anúncios dentro dos vídeos do YouTube, as publicações patrocinadas do Instagram e do Facebook e os anúncios de alguns jogos.</T>
      <T size={14} muted>Apps que usam o seu próprio DNS cifrado (DNS sobre HTTPS) passam ao lado do bloqueio. O DNS privado do Android tem de estar em Automático ou Desligado.</T>
      <T size={14} muted>O Android só permite uma VPN de cada vez. Se ligar outra VPN, o bloqueio desliga-se.</T>
      <T size={14} muted>Alguns sites e apps deixam de funcionar quando os seus servidores de anúncios ou de medição são bloqueados. Nesse caso, junte o domínio aos permitidos.</T>

      <SectionTitle>Privacidade</SectionTitle>
      <T size={14} muted>Os pedidos DNS são tratados no telefone. O NOTHING não envia nem guarda registos de navegação: guarda apenas contadores e os domínios mais bloqueados, neste aparelho, e pode apagá-los em Repor os contadores.</T>

      <SectionTitle>Créditos</SectionTitle>
      {LISTS.map((l) => <Row key={l.id} title={l.name} subtitle={`Licença ${l.licence}. ${l.home.replace('https://', '')}`} onPress={() => openInside(l.home, { title: l.name })} />)}
    </>
  );
}

function AdBlockScreen() {
  return <Screen title="Bloqueio de anúncios"><AdBlockPanel /></Screen>;
}

/**
 * Regista o ecrã do bloqueio de anúncios (módulo interno 'adblock') e a actualização semanal das listas.
 * Chamado pelo launcher e pela app autónoma Navegador, que mantém o serviço de DNS local (plugins/withSolo.js).
 */
export function registerAdblock() {
  if (hasModule('adblock')) return;
  registerModule({
    id: 'adblock',
    en: { title: "Ad blocking", tagline: "Ads and trackers blocked by DNS and inside NOTHING pages" },
    title: 'Bloqueio de anúncios',
    glyph: 'B',
    tagline: 'Anúncios e rastreadores bloqueados por DNS e dentro das páginas do NOTHING',
    order: 98,
    hidden: true,
    screens: { index: AdBlockScreen },
    sources: LISTS.map((l) => ({ name: l.name, url: l.home, licence: l.licence })),
  });

  // Actualização semanal das listas: ao abrir a app e ao voltar a ela, no máximo uma verificação por hora.
  if (Platform.OS === 'android' && PontoAdBlock) {
    let lastCheck = 0;
    const check = () => {
      if (Date.now() - lastCheck < 60 * 60 * 1000) return;
      lastCheck = Date.now();
      maybeAutoRefresh().catch(() => {});
    };
    setTimeout(check, 15000);
    AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
  }
}

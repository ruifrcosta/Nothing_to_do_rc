// Definições, Os meus dispositivos (círculo FDAIE, fase 1): este aparelho, o seu código de segurança,
// o papel no círculo, o convite por código QR e a leitura de um código colado. Sem transporte de rede:
// o convite ainda não chega a outro aparelho. Só aparece com EXPO_PUBLIC_FDAIE_CIRCLE=1 (packages/circle/flag.ts).
// Protocolo e limites: docs/ecosystem/DEVICE-PAIRING.md e THREAT-MODEL.md.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { load, save } from '@nothing/core/storage';
import { setSecure } from '@nothing/core/security';
import { useTheme } from '@nothing/core/theme';
import { Button, Card, Field, MEDIA, Row, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { qrMatriz } from '@nothing/services/familia/qr';
import { createIdentity, openIdentity, parseIdentityRecord, MemoryKeyStore, type IdentityKeyStore, type IdentityRecord, type SecurityLevel } from '@nothing/circle/keystore';
import { deviceRandom, nativeKeyStore } from '@nothing/circle/keystore-native';
import { createGenesis, verifyLog, type CircleRecord, type CircleState, type Role } from '@nothing/circle/log';
import { PairingInviter, ReplayCache, parseQr, qrSummary, PairingError } from '@nothing/circle/pairing';
import type { DeviceIdentity } from '@nothing/circle/identity';
import { tLauncher } from '../i18n';
import { formatDate } from '@nothing/core/i18n';

const K_IDENTITY = 'circle:identity';
const K_LOG = 'circle:log';
const K_REPLAY = 'circle:replay';

const PAPEL: Record<Role, string> = { anchor: 'Âncora', personal: 'Pessoal', compute: 'Cálculo', companion: 'Companheiro', storage: 'Armazenamento' };

const ONDE: Record<SecurityLevel, string> = {
  strongbox: 'Chip de segurança (StrongBox) do Android Keystore',
  tee: 'Zona segura do processador (TEE) do Android Keystore',
  software: 'Android Keystore sem hardware seguro',
  memory: 'Só na memória: perde-se ao fechar a app (pré-visualização)',
  unknown: 'Android Keystore (nível não indicado)',
};

const ERROS: Record<string, string> = {
  format: 'Este texto não é um código do círculo FDAIE.',
  version: 'O código é de outra versão do FDAIE. Actualize as duas apps.',
  expired: 'O código expirou. Peça um novo no outro aparelho.',
  validity: 'O código diz valer mais de 5 minutos e foi recusado.',
};

const hora = (t: number) => formatDate(new Date(t), { hour: '2-digit', minute: '2-digit', second: '2-digit' , hour12: false });
const curto = (id: string) => `${id.slice(0, 4)} ${id.slice(4, 8)} ${id.slice(8, 12)}`;

/** Código QR desenhado com vistas (a mesma técnica do convite da Família). */
function CodigoQR({ texto, lado = 260 }: { texto: string; lado?: number }) {
  const { theme } = useTheme();
  const m = useMemo(() => { try { return qrMatriz(texto); } catch { return null; } }, [texto]);
  if (!m) return <T muted>{tLauncher('circulo.nao_foi_possivel_desenhar')}</T>;
  const n = m.length + 8;
  const px = lado / n;
  return (
    <View accessible accessibilityLabel={tLauncher('circulo.codigo_qr_convite_circulo')} style={{ width: lado, height: lado, backgroundColor: MEDIA.papel, borderRadius: 12, alignSelf: 'center' }}>
      {m.map((linha, y) => {
        const blocos: { x: number; w: number }[] = [];
        for (let x = 0; x < linha.length; x++) {
          if (!linha[x]) continue;
          let w = 1;
          while (x + w < linha.length && linha[x + w]) w++;
          blocos.push({ x, w });
          x += w - 1;
        }
        return blocos.map((b) => (
          <View key={`${y}-${b.x}`} style={{ position: 'absolute', left: (b.x + 4) * px, top: (y + 4) * px, width: b.w * px + 0.5, height: px + 0.5, backgroundColor: MEDIA.tinta }} />
        ));
      })}
      <View style={{ position: 'absolute', inset: 0, borderRadius: 12, borderWidth: 1, borderColor: theme.line }} pointerEvents="none" />
    </View>
  );
}

type Estado = {
  store: IdentityKeyStore;
  level: SecurityLevel;
  identity: DeviceIdentity | null;
  records: CircleRecord[];
  state: CircleState | null;
};

export function MeusDispositivos() {
  const { theme } = useTheme();
  const random = useMemo(() => deviceRandom(), []);
  const [e, setE] = useState<Estado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [convite, setConvite] = useState<{ text: string; expiresAt: number } | null>(null);
  const [colado, setColado] = useState('');
  const [lido, setLido] = useState<string | null>(null);

  const abrir = useCallback(async () => {
    if (!random) { setErro(tLauncher('circulo.este_aparelho_nao_tem')); return; }
    const store = nativeKeyStore() ?? new MemoryKeyStore(random);
    const info = await store.info();
    const rec = parseIdentityRecord(await load<unknown>(K_IDENTITY, null));
    const identity = rec ? await openIdentity(store, rec) : null;
    const records = await load<CircleRecord[]>(K_LOG, []);
    let state: CircleState | null = null;
    if (identity && records.length) {
      try { state = verifyLog(records); } catch { setErro(tLauncher('circulo.copia_circulo_neste_aparelho')); }
    }
    setE({ store, level: info.available ? info.level : 'unknown', identity, records, state });
  }, [random]);

  useEffect(() => { abrir(); }, [abrir]);

  // O código mostra o segredo de uso único: fora das capturas e das apps recentes enquanto está no ecrã.
  useEffect(() => {
    if (!convite) return;
    setSecure(true);
    return () => setSecure(false);
  }, [convite]);

  const criar = async () => {
    if (!e || !random) return;
    try {
      let identity = e.identity;
      let rec: IdentityRecord | null = null;
      if (!identity) {
        const made = await createIdentity(e.store, random, Date.now());
        identity = made.identity; rec = made.record;
      }
      const g = createGenesis(identity, tLauncher('circulo.este_telefone'), random, Date.now());
      const records = [g];
      const state = verifyLog(records);
      if (rec) await save(K_IDENTITY, rec);
      await save(K_LOG, records);
      setE({ ...e, identity, records, state });
    } catch {
      setErro(tLauncher('circulo.nao_foi_possivel_criar'));
    }
  };

  const convidar = async () => {
    if (!e?.identity || !e.state || !random) return;
    try {
      const replay = new ReplayCache(await load<[string, number][]>(K_REPLAY, []));
      const inv = new PairingInviter({ identity: e.identity, records: e.records, name: 'Este telefone', random, now: Date.now, replay });
      setConvite(inv.createQrInvitation());
      await save(K_REPLAY, replay.toJSON());
    } catch (x) {
      setErro(x instanceof PairingError && x.code === 'not-admin' ? tLauncher('circulo.so_aparelho_administracao_circulo') : tLauncher('circulo.nao_foi_possivel_criar_2'));
    }
  };

  const ler = () => {
    try {
      const s = qrSummary(parseQr(colado, Date.now()));
      setLido(tLauncher('circulo.codigo_valido_ate_aparelho', { v: hora(s.expiresAt), v2: curto(s.deviceId), v3: curto(s.circleId) }));
    } catch (x) {
      setLido(x instanceof PairingError ? (ERROS[x.code] ?? tLauncher('circulo.codigo_recusado')) : tLauncher('circulo.codigo_recusado'));
    }
  };

  const esquecer = () => alerta(tLauncher('circulo.apagar_circulo_deste_aparelho'), tLauncher('circulo.chaves_lista_aparelhos_saem'), [
    { text: tLauncher('circulo.cancelar'), style: 'cancel' },
    { text: tLauncher('circulo.apagar'), style: 'destructive', onPress: async () => {
      const rec = parseIdentityRecord(await load<unknown>(K_IDENTITY, null));
      if (rec && e) await e.store.remove(rec.alias);
      await save(K_IDENTITY, null); await save(K_LOG, []);
      setConvite(null);
      abrir();
    } },
  ]);

  if (erro) return <><SectionTitle>{tLauncher('circulo.meus_dispositivos')}</SectionTitle><T size={14} style={{ color: theme.danger }}>{erro}</T></>;
  if (!e) return <><SectionTitle>{tLauncher('circulo.meus_dispositivos')}</SectionTitle><T size={14} muted>{tLauncher('circulo.abrir_cofre_chaves')}</T></>;

  const eu = e.identity && e.state ? e.state.members[e.identity.deviceId] : null;

  return (
    <>
      <SectionTitle>{tLauncher('circulo.meus_dispositivos')}</SectionTitle>
      <T size={14} muted>{tLauncher('circulo.pre_visualizacao_circulo_fdaie')}</T>

      <SectionTitle>{tLauncher('circulo.este_aparelho')}</SectionTitle>
      <Card>
        <Row title={tLauncher('circulo.onde_fica_chave')} subtitle={ONDE[e.level]} />
        {e.identity ? (
          <>
            <Row title={tLauncher('circulo.identificador')} subtitle={curto(e.identity.deviceId)} />
            <Row title={tLauncher('circulo.codigo_seguranca')} subtitle={e.identity.fingerprint()} />
            <Row title={tLauncher('circulo.papel_circulo')} subtitle={eu ? PAPEL[eu.role] : tLauncher('circulo.sem_circulo')} />
          </>
        ) : <Row title={tLauncher('circulo.sem_chaves')} subtitle={tLauncher('circulo.sao_criadas_ao_criar')} />}
      </Card>
      <T size={13} muted>{tLauncher('circulo.compare_codigo_seguranca_outro')}</T>

      {!e.state ? (
        <Button label={tLauncher('circulo.criar_circulo')} onPress={criar} />
      ) : (
        <>
          <SectionTitle>{tLauncher('circulo.aparelhos_circulo')}</SectionTitle>
          <Card>
            {Object.values(e.state.members).map((m) => (
              <Row key={m.deviceId} title={m.name} subtitle={`${PAPEL[m.role]}. ${m.active ? tLauncher('circulo.activo') : tLauncher('circulo.retirado')}. ${curto(m.deviceId)}`} />
            ))}
          </Card>
          <T size={13} muted>{tLauncher('circulo.epoca_registos_historico', { epoch: e.state.epoch, historyLength: e.state.history.length })}</T>

          <SectionTitle>{tLauncher('circulo.convidar_aparelho')}</SectionTitle>
          {convite ? (
            <>
              <CodigoQR texto={convite.text} />
              <T size={13} muted>{tLauncher('circulo.valido_ate_so_aparelho', { v: hora(convite.expiresAt) })}</T>
              <Button kind="ghost" label={tLauncher('circulo.esconder_codigo')} onPress={() => setConvite(null)} />
            </>
          ) : <Button label={tLauncher('circulo.mostrar_codigo_convite')} onPress={convidar} />}
        </>
      )}

      <SectionTitle>{tLauncher('circulo.ler_codigo')}</SectionTitle>
      <T size={13} muted>{tLauncher('circulo.leitura_pela_camara_chega')}</T>
      <Field placeholder="fdaie-circle:1:..." value={colado} onChangeText={setColado} autoCapitalize="none" autoCorrect={false} accessibilityLabel={tLauncher('circulo.texto_codigo_circulo')} />
      <Button kind="ghost" label={tLauncher('circulo.verificar_codigo')} onPress={ler} disabled={!colado.trim()} />
      {lido && <T size={13} muted>{lido}</T>}

      {e.identity && <Row title={tLauncher('circulo.apagar_circulo_deste_aparelho_2')} destructive subtitle={tLauncher('circulo.apaga_chaves_lista_guardadas')} onPress={esquecer} />}
    </>
  );
}

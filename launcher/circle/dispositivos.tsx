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

const hora = (t: number) => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const curto = (id: string) => `${id.slice(0, 4)} ${id.slice(4, 8)} ${id.slice(8, 12)}`;

/** Código QR desenhado com vistas (a mesma técnica do convite da Família). */
function CodigoQR({ texto, lado = 260 }: { texto: string; lado?: number }) {
  const { theme } = useTheme();
  const m = useMemo(() => { try { return qrMatriz(texto); } catch { return null; } }, [texto]);
  if (!m) return <T muted>Não foi possível desenhar o código.</T>;
  const n = m.length + 8;
  const px = lado / n;
  return (
    <View accessible accessibilityLabel="Código QR do convite para o círculo" style={{ width: lado, height: lado, backgroundColor: MEDIA.papel, borderRadius: 12, alignSelf: 'center' }}>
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
    if (!random) { setErro('Este aparelho não tem gerador aleatório seguro. O círculo fica desligado.'); return; }
    const store = nativeKeyStore() ?? new MemoryKeyStore(random);
    const info = await store.info();
    const rec = parseIdentityRecord(await load<unknown>(K_IDENTITY, null));
    const identity = rec ? await openIdentity(store, rec) : null;
    const records = await load<CircleRecord[]>(K_LOG, []);
    let state: CircleState | null = null;
    if (identity && records.length) {
      try { state = verifyLog(records); } catch { setErro('A cópia do círculo neste aparelho não passa a verificação.'); }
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
      const g = createGenesis(identity, 'Este telefone', random, Date.now());
      const records = [g];
      const state = verifyLog(records);
      if (rec) await save(K_IDENTITY, rec);
      await save(K_LOG, records);
      setE({ ...e, identity, records, state });
    } catch {
      setErro('Não foi possível criar as chaves deste aparelho.');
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
      setErro(x instanceof PairingError && x.code === 'not-admin' ? 'Só um aparelho com administração do círculo pode convidar.' : 'Não foi possível criar o convite.');
    }
  };

  const ler = () => {
    try {
      const s = qrSummary(parseQr(colado, Date.now()));
      setLido(`Código válido até às ${hora(s.expiresAt)}. Aparelho ${curto(s.deviceId)}, círculo ${curto(s.circleId)}. A ligação ao outro aparelho chega numa próxima versão.`);
    } catch (x) {
      setLido(x instanceof PairingError ? (ERROS[x.code] ?? 'Código recusado.') : 'Código recusado.');
    }
  };

  const esquecer = () => alerta('Apagar o círculo deste aparelho?', 'As chaves e a lista de aparelhos saem deste telefone. Os outros aparelhos do círculo não são avisados nesta versão.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => {
      const rec = parseIdentityRecord(await load<unknown>(K_IDENTITY, null));
      if (rec && e) await e.store.remove(rec.alias);
      await save(K_IDENTITY, null); await save(K_LOG, []);
      setConvite(null);
      abrir();
    } },
  ]);

  if (erro) return <><SectionTitle>Os meus dispositivos</SectionTitle><T size={14} style={{ color: theme.danger }}>{erro}</T></>;
  if (!e) return <><SectionTitle>Os meus dispositivos</SectionTitle><T size={14} muted>A abrir o cofre de chaves.</T></>;

  const eu = e.identity && e.state ? e.state.members[e.identity.deviceId] : null;

  return (
    <>
      <SectionTitle>Os meus dispositivos</SectionTitle>
      <T size={14} muted>Pré-visualização do círculo FDAIE: os seus aparelhos reconhecem-se por chaves criadas em cada um, sem conta na nuvem. Nesta versão ainda não há ligação entre aparelhos.</T>

      <SectionTitle>Este aparelho</SectionTitle>
      <Card>
        <Row title="Onde fica a chave" subtitle={ONDE[e.level]} />
        {e.identity ? (
          <>
            <Row title="Identificador" subtitle={curto(e.identity.deviceId)} />
            <Row title="Código de segurança" subtitle={e.identity.fingerprint()} />
            <Row title="Papel no círculo" subtitle={eu ? PAPEL[eu.role] : 'Sem círculo'} />
          </>
        ) : <Row title="Sem chaves" subtitle="São criadas ao criar o círculo" />}
      </Card>
      <T size={13} muted>Compare o código de segurança com o que o outro aparelho mostra antes de o aceitar no círculo.</T>

      {!e.state ? (
        <Button label="Criar o círculo" onPress={criar} />
      ) : (
        <>
          <SectionTitle>Aparelhos no círculo</SectionTitle>
          <Card>
            {Object.values(e.state.members).map((m) => (
              <Row key={m.deviceId} title={m.name} subtitle={`${PAPEL[m.role]}. ${m.active ? 'Activo' : 'Retirado'}. ${curto(m.deviceId)}`} />
            ))}
          </Card>
          <T size={13} muted>{`Época ${e.state.epoch}. Registos no histórico: ${e.state.history.length}.`}</T>

          <SectionTitle>Convidar um aparelho</SectionTitle>
          {convite ? (
            <>
              <CodigoQR texto={convite.text} />
              <T size={13} muted>{`Válido até às ${hora(convite.expiresAt)}, para um só aparelho. Não o fotografe nem o partilhe.`}</T>
              <Button kind="ghost" label="Esconder o código" onPress={() => setConvite(null)} />
            </>
          ) : <Button label="Mostrar código de convite" onPress={convidar} />}
        </>
      )}

      <SectionTitle>Ler um código</SectionTitle>
      <T size={13} muted>A leitura pela câmara chega numa próxima versão. Para já pode colar o texto de um código para o verificar.</T>
      <Field placeholder="fdaie-circle:1:..." value={colado} onChangeText={setColado} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Texto do código do círculo" />
      <Button kind="ghost" label="Verificar o código" onPress={ler} disabled={!colado.trim()} />
      {lido && <T size={13} muted>{lido}</T>}

      {e.identity && <Row title="Apagar o círculo deste aparelho" destructive subtitle="Apaga as chaves e a lista guardadas aqui" onPress={esquecer} />}
    </>
  );
}

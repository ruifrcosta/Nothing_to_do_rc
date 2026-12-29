// Conversas, Perto de mim: protocolo entre dois telefones ligados pelo Nearby Connections (lógica pura).
//
// Cada trama é JSON em UTF-8, passada ao módulo nativo em Base64 e enviada como um único Payload de bytes
// (o Nearby aceita até 32 KB por Payload de bytes). Tramas:
//   ola    apresenta a chave pública X25519, o nome escolhido e, se houver conta, o identificador
//   msg    mensagem cifrada com nacl.box entre as duas chaves (nonce aleatório por mensagem)
//   rec    confirmação de recepção
//   adeus  a outra pessoa saiu
// O texto nunca passa em claro: o conteúdo cifrado leva o texto, a hora e o mesmo identificador da trama,
// para uma trama copiada não poder ser reenviada com outro identificador.
import { fromBase64, openDirect, randomId, sealDirect, toBase64, utf8Decode, utf8Encode, validPublicKey, type KeyPair } from './crypto';

export const FRAME_MAX_BYTES = 30000;
export const NEARBY_TEXT_MAX = 4000;
export const NEARBY_NAME_MAX = 40;

export type HelloFrame = { v: 1; t: 'ola'; k: string; n: string; u?: string };
export type MessageFrame = { v: 1; t: 'msg'; i: string; n: string; c: string };
export type ReceiptFrame = { v: 1; t: 'rec'; i: string };
export type ByeFrame = { v: 1; t: 'adeus' };
export type Frame = HelloFrame | MessageFrame | ReceiptFrame | ByeFrame;

const ID_RE = /^[A-Za-z0-9+/]{22}==$/;
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

export function encodeFrame(f: Frame): string {
  const bytes = utf8Encode(JSON.stringify(f));
  if (bytes.length > FRAME_MAX_BYTES) throw new Error('trama grande demais');
  return toBase64(bytes);
}

/** Lê e valida uma trama recebida. Qualquer coisa fora do formato devolve null. */
export function decodeFrame(b64: unknown): Frame | null {
  if (typeof b64 !== 'string' || b64.length > Math.ceil(FRAME_MAX_BYTES / 3) * 4 + 4) return null;
  const bytes = fromBase64(b64);
  if (!bytes || bytes.length > FRAME_MAX_BYTES) return null;
  const text = utf8Decode(bytes);
  if (text == null) return null;
  let o: any;
  try { o = JSON.parse(text); } catch { return null; }
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  switch (o.t) {
    case 'ola':
      if (!validPublicKey(o.k) || !isStr(o.n, NEARBY_NAME_MAX)) return null;
      if (o.u !== undefined && !isStr(o.u, 64)) return null;
      return { v: 1, t: 'ola', k: o.k, n: o.n, ...(o.u ? { u: o.u } : {}) };
    case 'msg':
      if (!isStr(o.i, 24) || !ID_RE.test(o.i) || !isStr(o.n, 32) || !isStr(o.c, 24000)) return null;
      return { v: 1, t: 'msg', i: o.i, n: o.n, c: o.c };
    case 'rec':
      if (!isStr(o.i, 24) || !ID_RE.test(o.i)) return null;
      return { v: 1, t: 'rec', i: o.i };
    case 'adeus':
      return { v: 1, t: 'adeus' };
    default:
      return null;
  }
}

export function helloFrame(me: KeyPair, name: string, userId?: string | null): HelloFrame {
  const n = name.trim().slice(0, NEARBY_NAME_MAX) || 'Pessoa NOTHING';
  return { v: 1, t: 'ola', k: toBase64(me.publicKey), n, ...(userId ? { u: userId.slice(0, 64) } : {}) };
}

/** Cifra um texto para a outra pessoa. Devolve a trama e o identificador (para a confirmação). */
export function messageFrame(text: string, peerKey: string, me: KeyPair, now = Date.now()): MessageFrame {
  const body = text.trim().slice(0, NEARBY_TEXT_MAX);
  if (!body) throw new Error('mensagem vazia');
  const i = randomId();
  const box = sealDirect(JSON.stringify({ t: body, ts: now, i }), peerKey, me);
  return { v: 1, t: 'msg', i, n: box.n, c: box.c };
}

export type NearbyText = { id: string; text: string; sentAt: number };

/**
 * Abre uma mensagem recebida. Recusa (null) se não decifrar, se o identificador de dentro não for o da
 * trama, ou se a mesma mensagem já tiver chegado (repetição).
 */
export function readMessageFrame(f: MessageFrame, peerKey: string, me: KeyPair, seen: Set<string>): NearbyText | null {
  if (seen.has(f.i)) return null;
  const json = openDirect({ n: f.n, c: f.c }, peerKey, me);
  if (json == null) return null;
  let o: any;
  try { o = JSON.parse(json); } catch { return null; }
  if (!o || o.i !== f.i || typeof o.t !== 'string' || !o.t || o.t.length > NEARBY_TEXT_MAX || typeof o.ts !== 'number') return null;
  seen.add(f.i);
  return { id: f.i, text: o.t, sentAt: o.ts };
}

/**
 * Autorizações do Android pedidas antes de procurar ou anunciar, por versão (SDK):
 * Android 13 ou superior: Bluetooth (procurar, anunciar, ligar) e dispositivos Wi-Fi próximos;
 * Android 12: Bluetooth e localização exacta; Android 11 ou inferior: localização exacta.
 * No modo Bluetooth (telefones sem serviços Google, NearbyFallback.kt), a pesquisa Bluetooth do Android
 * só devolve aparelhos com a localização exacta autorizada, também no Android 13 ou superior.
 */
export function nearbyPermissions(sdk: number, bluetooth = false): string[] {
  const BT = ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_ADVERTISE', 'android.permission.BLUETOOTH_CONNECT'];
  if (sdk >= 33) return bluetooth ? [...BT, 'android.permission.ACCESS_FINE_LOCATION'] : [...BT, 'android.permission.NEARBY_WIFI_DEVICES'];
  if (sdk >= 31) return [...BT, 'android.permission.ACCESS_FINE_LOCATION'];
  return ['android.permission.ACCESS_FINE_LOCATION'];
}

/** Estado de uma pessoa próxima, visto deste telefone. */
export type PeerPhase = 'found' | 'asking' | 'incoming' | 'connected' | 'lost';
export type Peer = { endpointId: string; name: string; phase: PeerPhase; digits?: string; key?: string; userId?: string };

export type NearbyEvent =
  | { type: 'found'; endpointId: string; name: string }
  | { type: 'lost'; endpointId: string }
  | { type: 'request'; endpointId: string; name: string; digits: string; incoming: boolean }
  | { type: 'connected'; endpointId: string }
  | { type: 'rejected'; endpointId: string }
  | { type: 'disconnected'; endpointId: string }
  | { type: 'hello'; endpointId: string; key: string; name: string; userId?: string };

/** Actualiza a lista de pessoas próximas com um acontecimento do módulo nativo. */
export function reducePeers(peers: Peer[], e: NearbyEvent): Peer[] {
  const idx = peers.findIndex((p) => p.endpointId === e.endpointId);
  const cur = idx >= 0 ? peers[idx] : null;
  const put = (p: Peer) => (idx >= 0 ? peers.map((x, i) => (i === idx ? p : x)) : [...peers, p]);
  switch (e.type) {
    case 'found':
      if (cur && cur.phase !== 'lost') return peers;
      return put({ endpointId: e.endpointId, name: e.name.slice(0, NEARBY_NAME_MAX), phase: 'found' });
    case 'lost':
      if (!cur || cur.phase === 'connected') return peers;
      return peers.filter((p) => p.endpointId !== e.endpointId);
    case 'request':
      return put({ ...(cur ?? { endpointId: e.endpointId, name: e.name }), name: e.name.slice(0, NEARBY_NAME_MAX), phase: e.incoming ? 'incoming' : 'asking', digits: e.digits });
    case 'connected':
      return cur ? put({ ...cur, phase: 'connected' }) : peers;
    case 'rejected':
    case 'disconnected':
      return peers.filter((p) => p.endpointId !== e.endpointId);
    case 'hello':
      // A chave fica fixa na primeira apresentação: uma segunda com outra chave é ignorada.
      if (!cur || (cur.key && cur.key !== e.key)) return peers;
      return cur ? put({ ...cur, key: e.key, name: e.name.slice(0, NEARBY_NAME_MAX), userId: e.userId }) : peers;
    default:
      return peers;
  }
}

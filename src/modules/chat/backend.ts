import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../../core/env';
import { getCapability, isPreview } from '../../core/preview';

export type Room = { id: string; name: string };
export type Message = { id: string; roomId: string; author: string; body: string; at: string; mine: boolean };

export type ChatBackend = {
  kind: 'supabase' | 'preview';
  signIn: (displayName: string) => Promise<void>;
  rooms: () => Promise<Room[]>;
  history: (roomId: string) => Promise<Message[]>;
  subscribe: (roomId: string, onMessage: (m: Message) => void) => () => void;
  /** Envia e devolve a mensagem guardada, para substituir a cópia optimista. */
  send: (roomId: string, body: string) => Promise<Message | null>;
};

let supabase: SupabaseClient | null = null;
function client() {
  if (!supabase && env.supabaseUrl && env.supabaseAnonKey) {
    supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  }
  return supabase;
}

// Chat real com Supabase: sessão anónima, perfis, salas e mensagens protegidas por RLS
// (ver supabase/migrations). Mensagens novas chegam por Realtime.
function supabaseBackend(sb: SupabaseClient): ChatBackend {
  const names = new Map<string, string>();
  let me = '';
  const toMsg = (r: any): Message => ({ id: String(r.id), roomId: r.room_id, author: r.profiles?.display_name ?? names.get(r.user_id) ?? 'Utilizador', body: r.body, at: r.created_at, mine: r.user_id === me });
  return {
    kind: 'supabase',
    async signIn(displayName) {
      let { data } = await sb.auth.getSession();
      if (!data.session) {
        const res = await sb.auth.signInAnonymously();
        if (res.error) throw new Error('Não foi possível entrar no chat. Confirme que o início de sessão anónimo está activo no Supabase.');
        data = { session: res.data.session! };
      }
      me = data.session!.user.id;
      const { error } = await sb.from('profiles').upsert({ id: me, display_name: displayName.slice(0, 40) });
      if (error) throw new Error(error.message);
      names.set(me, displayName);
    },
    async rooms() {
      const { data, error } = await sb.from('rooms').select('id, name').order('name');
      if (error) throw new Error(error.message);
      return data as Room[];
    },
    async history(roomId) {
      const { data, error } = await sb.from('messages').select('id, room_id, user_id, body, created_at, profiles(display_name)').eq('room_id', roomId).order('created_at', { ascending: false }).limit(50);
      if (error) throw new Error(error.message);
      const rows: any[] = data ?? [];
      rows.forEach((r) => r.profiles?.display_name && names.set(r.user_id, r.profiles.display_name));
      return rows.reverse().map(toMsg);
    },
    subscribe(roomId, onMessage) {
      const ch = sb.channel(`room:${roomId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` }, async (p) => {
        const row: any = p.new;
        if (!names.has(row.user_id)) {
          const { data } = await sb.from('profiles').select('display_name').eq('id', row.user_id).maybeSingle();
          if (data) names.set(row.user_id, data.display_name);
        }
        onMessage(toMsg(row));
      }).subscribe();
      return () => { sb.removeChannel(ch); };
    },
    async send(roomId, body) {
      const { data, error } = await sb.from('messages').insert({ room_id: roomId, body: body.slice(0, 2000) }).select('id, room_id, user_id, body, created_at').maybeSingle();
      if (error) throw new Error(error.message.includes('rate') ? 'Está a enviar mensagens depressa demais. Espere uns segundos e tente de novo.' : error.message);
      return data ? toMsg(data) : null;
    },
  };
}

// Pré-visualização: conversa em tempo real entre quem tem a página aberta, sem histórico.
function previewBackend(room: any): ChatBackend {
  let name = 'Visitante';
  const myId = Math.random().toString(36).slice(2);
  const groups = new Map<string, any>();
  const group = (id: string) => {
    if (!groups.has(id)) groups.set(id, room.join ? room.join(`nothing-${id}`) : room);
    return groups.get(id);
  };
  return {
    kind: 'preview',
    async signIn(n) { name = n; },
    async rooms() { return [{ id: 'geral', name: 'Geral' }, { id: 'treino', name: 'Treino' }, { id: 'leitura', name: 'Leitura' }]; },
    async history() { return []; },
    subscribe(roomId, onMessage) {
      const g = group(roomId);
      const off = g.on('msg', (d: any) => {
        if (!d || typeof d.body !== 'string') return;
        onMessage({ id: String(d.id), roomId, author: String(d.author ?? 'Visitante').slice(0, 40), body: d.body.slice(0, 2000), at: String(d.at), mine: d.from === myId });
      });
      return () => { if (typeof off === 'function') off(); };
    },
    async send(roomId, body) {
      const msg = { id: `${myId}-${Date.now()}`, author: name, body: body.slice(0, 2000), at: new Date().toISOString(), from: myId };
      group(roomId).emit('msg', msg);
      return { id: msg.id, roomId, author: name, body: msg.body, at: msg.at, mine: true };
    },
  };
}

export async function getBackend(): Promise<ChatBackend | null> {
  const sb = client();
  if (sb) return supabaseBackend(sb);
  if (isPreview()) {
    const room = await getCapability('room');
    if (room) return previewBackend(room);
  }
  return null;
}

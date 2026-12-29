// Ficheiros e Galeria do NOTHING: acesso ao telefone por NothingFicheiros (FicheirosModule.kt), autorizações e a
// lista partilhada pelo visualizador (as fotografias passam por aqui em vez de irem nos parâmetros do ecrã).
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import { NothingFicheiros, type MediaItem, type MediaKind } from '@nothing/native/ficheiros';
import { registerSetupProvider } from '@nothing/services/setup/native';
import { mediaPermissions } from '@nothing/services/setup/logic';

export const filesNative = () => !!NothingFicheiros;
export const NO_NATIVE = 'Os Ficheiros precisam da app instalada no Android, numa versão com o acesso aos ficheiros do NOTHING. Actualize o NOTHING.';

const sdk = () => (Platform.OS === 'android' ? Number(Platform.Version) || 0 : 0);

/** Já pode ler fotografias, vídeos e áudio? (no Android 14 conta também o acesso só a algumas fotografias) */
export async function hasMediaAccess(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const st = NothingFicheiros?.status();
    if (st) return st.images || st.videos || st.audio || st.partial;
    for (const p of mediaPermissions(sdk())) if (await PermissionsAndroid.check(p as Permission)) return true;
  } catch {}
  return false;
}

/** Pede a autorização na janela do Android. Devolve 'granted', 'denied' ou 'blocked' (o Android já não pergunta). */
export async function requestMediaAccess(): Promise<'granted' | 'denied' | 'blocked'> {
  if (Platform.OS !== 'android') return 'denied';
  const perms = mediaPermissions(sdk()) as Permission[];
  try {
    const r = (await PermissionsAndroid.requestMultiple(perms)) as Record<string, string>;
    const vals = perms.map((p) => r[p]);
    if (vals.some((v) => v === PermissionsAndroid.RESULTS.GRANTED)) return 'granted';
    if (vals.some((v) => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) return 'blocked';
  } catch {}
  return 'denied';
}

// O passo da configuração inicial e do Estado das autorizações (launcher e app autónoma Ficheiros).
if (NothingFicheiros) registerSetupProvider('multimedia', { read: hasMediaAccess, open: () => { requestMediaAccess().catch(() => {}); } });

/** Página de uma colecção, sem lançar erro. */
export async function listMedia(kind: MediaKind, sort: string, search: string, offset: number, limit: number, bucket: string | null = null): Promise<{ items: MediaItem[]; more: boolean; error?: string }> {
  if (!NothingFicheiros) return { items: [], more: false, error: NO_NATIVE };
  try { return await NothingFicheiros.list(kind, sort as never, search, offset, limit, bucket); } catch (e) {
    return { items: [], more: false, error: e instanceof Error ? e.message : 'O telefone não respondeu.' };
  }
}

/** Lista que o visualizador de fotografias percorre (a ordem do ecrã de onde veio). */
let viewerList: MediaItem[] = [];
export function setViewerList(list: MediaItem[]) { viewerList = list.slice(0, 2000); }
export const getViewerList = () => viewerList;

/** Miniaturas já pedidas nesta sessão (os vídeos e o áudio precisam do Android para a imagem). */
const thumbs = new Map<string, string | null>();
export async function thumbOf(uri: string, size = 256): Promise<string | null> {
  const k = `${uri}@${size}`;
  if (thumbs.has(k)) return thumbs.get(k) ?? null;
  let out: string | null = null;
  try { out = (await NothingFicheiros?.thumbnail(uri, size)) ?? null; } catch {}
  thumbs.set(k, out);
  return out;
}

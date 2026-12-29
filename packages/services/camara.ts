// Câmara do NOTHING para as apps (Calorias, Notas): abre o ecrã próprio da câmara (CamaraActivity, CameraX) por
// NothingCamara, em vez da app de câmara do telefone. Numa versão instalada sem a câmara própria (sem o CameraX no
// build), usa a captura do expo-image-picker como reserva e diz porquê.
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { NothingCamara, type CameraOptions } from '@nothing/native/camara';
import { registerSetupProvider } from './setup/native';

export type Photo = { uri: string; width: number; height: number; via: 'nothing' | 'reserva' };
export type PhotoResult = { ok: true; photo: Photo } | { ok: false; reason: 'cancelada' | 'sem-autorizacao' | 'sem-camara' | 'erro' };

export const nothingCameraAvailable = () => { try { return !!NothingCamara?.available(); } catch { return false; } };

const cameraGranted = async () => {
  if (Platform.OS !== 'android') return false;
  try { return await PermissionsAndroid.check('android.permission.CAMERA' as Permission); } catch { return false; }
};

// Passo opcional Câmara na configuração inicial e no Estado das autorizações (só quando a câmara própria existe).
if (nothingCameraAvailable()) registerSetupProvider('camara', { read: cameraGranted, open: () => {} });

/** Fotografa com a câmara do NOTHING. maxSide reduz a fotografia (lado maior, em píxeis). */
export async function takePhoto(opts: Omit<CameraOptions, 'mode' | 'allowVideo'> = {}): Promise<PhotoResult> {
  if (nothingCameraAvailable()) {
    try {
      const r = await NothingCamara!.capture({ ...opts, mode: 'foto', allowVideo: false });
      if (!r) return { ok: false, reason: 'cancelada' };
      return { ok: true, photo: { uri: r.uri, width: r.width, height: r.height, via: 'nothing' } };
    } catch (e: any) {
      const code = String(e?.code ?? '');
      return { ok: false, reason: code === 'sem-autorizacao' ? 'sem-autorizacao' : code === 'sem-camara' ? 'sem-camara' : 'erro' };
    }
  }
  // Reserva para versões sem a câmara própria.
  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'sem-autorizacao' };
    const q = typeof opts.quality === 'number' ? Math.min(1, Math.max(0.3, opts.quality / 100)) : 0.7;
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: q, exif: false });
    if (r.canceled || !r.assets?.[0]?.uri) return { ok: false, reason: 'cancelada' };
    const a = r.assets[0];
    return { ok: true, photo: { uri: a.uri, width: a.width ?? 0, height: a.height ?? 0, via: 'reserva' } };
  } catch {
    return { ok: false, reason: 'erro' };
  }
}

export const PHOTO_ERROR: Record<'sem-autorizacao' | 'sem-camara' | 'erro', string> = {
  'sem-autorizacao': 'Para fotografar, permita o acesso à câmara nas definições do telefone.',
  'sem-camara': 'Este telefone não tem uma câmara disponível.',
  erro: 'A câmara não abriu. Tente de novo.',
};

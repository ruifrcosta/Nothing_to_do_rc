import * as Location from 'expo-location';
import { Ponto } from '../../../modules/ponto';

export type Place = { lat: number; lon: number; label: string; approximate: boolean };
export const LUANDA: Place = { lat: -8.8383, lon: 13.2344, label: 'Luanda', approximate: true };

let cached: Promise<Place> | null = null;
/** Já pedimos autorização nesta sessão? Depois disso só se consulta, para não repetir o pedido a cada widget. */
let asked = false;

/**
 * Localização actual, com Luanda como referência se a permissão for recusada.
 * Só fica guardada quando há posição; a recusa e as falhas não ficam, para se poder tentar de novo.
 */
export function getPlace(): Promise<Place> {
  if (!cached) {
    const p: Promise<Place> = (async () => {
      const forget = () => { if (cached === p) cached = null; };
      try {
        const { status } = asked ? await Location.getForegroundPermissionsAsync() : await Location.requestForegroundPermissionsAsync();
        asked = true;
        if (status !== 'granted') { forget(); return LUANDA; }
        const pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
        ]);
        return { lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'A sua localização', approximate: false };
      } catch {
        // Sem serviços Google (Huawei), usa a última posição que o próprio Android conhece.
        try {
          const last = Ponto?.lastLocation();
          if (last) return { lat: last.lat, lon: last.lon, label: 'A sua localização', approximate: true };
        } catch {}
        forget();
        return LUANDA;
      }
    })();
    cached = p;
  }
  return cached;
}

/** Esquece a posição guardada; o próximo getPlace volta a pedir autorização e a ler a posição. */
export function resetPlace() {
  cached = null;
  asked = false;
}

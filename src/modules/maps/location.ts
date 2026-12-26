import * as Location from 'expo-location';
import { Ponto } from '../../../modules/ponto';

export type Place = { lat: number; lon: number; label: string; approximate: boolean };
export const LUANDA: Place = { lat: -8.8383, lon: 13.2344, label: 'Luanda', approximate: true };

let cached: Promise<Place> | null = null;

/** Localização actual, com Luanda como referência se a permissão for recusada. */
export function getPlace(): Promise<Place> {
  if (!cached) {
    cached = (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return LUANDA;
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
        return LUANDA;
      }
    })();
  }
  return cached;
}

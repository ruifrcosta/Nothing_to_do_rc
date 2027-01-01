import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Ponte para GavetaModule.kt (módulo nativo PontoGaveta): categoria que cada app declara ao Android, data da
 * primeira instalação e app do sistema. Fora do Android, ou numa compilação sem o módulo, é null e a gaveta
 * categoriza só pela lista de pacotes e pelos nomes.
 */

export type MetaApp = { c: number; i: number; s: boolean };

type GavetaNative = {
  version(): number;
  appMeta(packages: string[]): Promise<Record<string, MetaApp>>;
};

export const PontoGaveta: GavetaNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<GavetaNative>('PontoGaveta') : null;

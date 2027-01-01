/*
 * Configuração dos Mapas. Valores EXPO_PUBLIC_* (ver docs/MAPAS.md, a juntar ao .env.example): todos opcionais e
 * públicos por desenho (endereços, nunca chaves secretas).
 * - EXPO_PUBLIC_VALHALLA_URL: servidor Valhalla próprio (evita terra batida, instruções em português).
 * - EXPO_PUBLIC_NEON_MAPAS_URL: função mapas da Neon (db/neon/functions/mapas). Vazio: trânsito e relatos só no
 *   telefone.
 * - EXPO_PUBLIC_NEON_PRECOS_URL: função precos da Neon (db/neon/functions/precos). Vazio: preços e anúncios só no
 *   telefone.
 * - EXPO_PUBLIC_MAPAS_MOTOR=nativo: usa o MapLibre nativo quando o pacote estiver instalado (MapaNativo.tsx).
 */

export const VALHALLA_URL = (process.env.EXPO_PUBLIC_VALHALLA_URL ?? '').trim();
export const NEON_MAPAS_URL = (process.env.EXPO_PUBLIC_NEON_MAPAS_URL ?? '').trim().replace(/\/+$/, '');
export const NEON_PRECOS_URL = (process.env.EXPO_PUBLIC_NEON_PRECOS_URL ?? '').trim().replace(/\/+$/, '');
export const MOTOR_NATIVO = (process.env.EXPO_PUBLIC_MAPAS_MOTOR ?? '').trim() === 'nativo';

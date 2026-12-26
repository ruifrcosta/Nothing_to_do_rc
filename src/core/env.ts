// Configuração lida das variáveis EXPO_PUBLIC_* (ver .env.example).
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  // Conversas (Neon, projecto "nothing"). Estes dois endereços são públicos por desenho: o acesso
  // aos dados depende do JWT de cada pessoa e das políticas de RLS, não de manter os URLs secretos.
  neonAuthUrl: process.env.EXPO_PUBLIC_NEON_AUTH_URL || 'https://ep-winter-cell-bgspngoq.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth',
  neonDataApiUrl: process.env.EXPO_PUBLIC_NEON_DATA_API_URL || 'https://ep-winter-cell-bgspngoq.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1',
  jamendoClientId: process.env.EXPO_PUBLIC_JAMENDO_CLIENT_ID ?? '',
  gnewsKey: process.env.EXPO_PUBLIC_GNEWS_KEY ?? '',
  contactUrl: process.env.EXPO_PUBLIC_CONTACT_URL || 'https://github.com/ruifrcosta/Nothing_to_do_rc',
};

export const APP_AGENT = `NOTHING/1.0 (+${env.contactUrl})`;

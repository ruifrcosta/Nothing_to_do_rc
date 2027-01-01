// Configuração lida das variáveis EXPO_PUBLIC_* (ver .env.example).
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  // Conversas e sincronização (Neon, projecto "FDAIE", Postgres 18; ver db/neon/004_pg18_migracao.md).
  // Estes endereços são públicos por desenho: o acesso aos dados depende do JWT de cada pessoa e das
  // políticas de RLS, e o Realtime só aceita consultas seladas pela função chatrt, que verifica o JWT.
  neonAuthUrl: process.env.EXPO_PUBLIC_NEON_AUTH_URL || 'https://ep-fancy-brook-bhww3rr0.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth',
  neonDataApiUrl: process.env.EXPO_PUBLIC_NEON_DATA_API_URL || 'https://ep-fancy-brook-bhww3rr0.apirest.c-10.eu-central-1.aws.neon.tech/neondb/rest/v1',
  neonRealtimeUrl: process.env.EXPO_PUBLIC_NEON_REALTIME_URL || 'wss://ep-fancy-brook-bhww3rr0.rt.c-10.eu-central-1.aws.neon.tech/',
  neonChatRtUrl: process.env.EXPO_PUBLIC_NEON_CHATRT_URL || 'https://br-sweet-resonance-bh9jjgaa-chatrt.compute.c-10.eu-central-1.aws.neon.tech',
  jamendoClientId: process.env.EXPO_PUBLIC_JAMENDO_CLIENT_ID ?? '',
  // Catálogo de música aberta servido pela função catalogo da Neon (db/neon/functions/catalogo). Vazio: a app chama as fontes directamente.
  neonCatalogoUrl: process.env.EXPO_PUBLIC_NEON_CATALOGO_URL ?? '',
  // Rankings da Academia FDAIE: função academia da Neon (db/neon/functions/academia). Vazio: a Academia joga sem ranking.
  neonAcademiaUrl: process.env.EXPO_PUBLIC_NEON_ACADEMIA_URL ?? '',
  gnewsKey: process.env.EXPO_PUBLIC_GNEWS_KEY ?? '',
  contactUrl: process.env.EXPO_PUBLIC_CONTACT_URL || 'https://github.com/ruifrcosta/Nothing_to_do_rc',
};

export const APP_AGENT = `NOTHING/1.0 (+${env.contactUrl})`;

// Configuração lida das variáveis EXPO_PUBLIC_* (ver .env.example).
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  assistantUrl: process.env.EXPO_PUBLIC_ASSISTANT_URL ?? '',
  jamendoClientId: process.env.EXPO_PUBLIC_JAMENDO_CLIENT_ID ?? '',
  gnewsKey: process.env.EXPO_PUBLIC_GNEWS_KEY ?? '',
  contactUrl: process.env.EXPO_PUBLIC_CONTACT_URL || 'https://github.com/ruifrcosta/Nothing_to_do_rc',
};

export const APP_AGENT = `NOTHING/1.0 (+${env.contactUrl})`;

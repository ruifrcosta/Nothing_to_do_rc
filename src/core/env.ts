// Configuração lida das variáveis EXPO_PUBLIC_* (ver .env.example).
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  assistantUrl: process.env.EXPO_PUBLIC_ASSISTANT_URL ?? '',
  jamendoClientId: process.env.EXPO_PUBLIC_JAMENDO_CLIENT_ID ?? '',
  gnewsKey: process.env.EXPO_PUBLIC_GNEWS_KEY ?? '',
  contactUrl: process.env.EXPO_PUBLIC_CONTACT_URL ?? 'https://exemplo.ao/nothing',
};

export const APP_AGENT = `NOTHING/0.1 (+${env.contactUrl})`;

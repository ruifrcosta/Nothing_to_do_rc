import type { MailSecurity } from '../../../modules/ponto/mail';

export type ProviderId = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'outro';

export type Provider = {
  id: ProviderId;
  label: string;
  hint: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: MailSecurity;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: MailSecurity;
  /** Nome do campo da palavra-passe neste fornecedor. */
  passwordLabel: string;
  /** Passos para obter a palavra-passe de aplicação. */
  steps: string[];
  /** Página oficial onde se cria a palavra-passe de aplicação. */
  helpUrl?: string;
  helpLabel?: string;
  note?: string;
  domains: string[];
};

export const PROVIDERS: Provider[] = [
  {
    id: 'gmail',
    label: 'Gmail',
    hint: 'Contas Google, incluindo endereços de empresa no Google Workspace',
    imapHost: 'imap.gmail.com', imapPort: 993, imapSecurity: 'ssl',
    smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecurity: 'ssl',
    passwordLabel: 'Palavra-passe de aplicação (16 letras)',
    steps: [
      'Abra a página da sua Conta Google e entre com o endereço que vai ligar.',
      'Em Segurança, active a Verificação em dois passos, se ainda não estiver activa. Sem ela, a Google não deixa criar palavras-passe de aplicação.',
      'Abra Palavras-passe de aplicações (botão abaixo) ou procure esse nome na pesquisa da Conta Google.',
      'Escreva um nome, por exemplo NOTHING, e toque em Criar.',
      'Copie as 16 letras que aparecem e cole-as no campo da palavra-passe. Os espaços não contam.',
    ],
    helpUrl: 'https://myaccount.google.com/apppasswords',
    helpLabel: 'Abrir Palavras-passe de aplicações',
    note: 'A palavra-passe normal da conta Google não funciona aqui. Se a sua empresa gere a conta, o administrador pode ter desligado este acesso.',
    domains: ['gmail.com', 'googlemail.com'],
  },
  {
    id: 'outlook',
    label: 'Outlook e Hotmail',
    hint: 'Outlook.com, Hotmail, Live e contas Microsoft 365',
    imapHost: 'outlook.office365.com', imapPort: 993, imapSecurity: 'ssl',
    smtpHost: 'smtp.office365.com', smtpPort: 587, smtpSecurity: 'starttls',
    passwordLabel: 'Palavra-passe de aplicação',
    steps: [
      'Abra a página de segurança da sua conta Microsoft e entre.',
      'Active a Verificação em dois passos, se ainda não estiver activa.',
      'Em Opções de segurança avançadas, procure Palavras-passe de aplicação e crie uma nova.',
      'Copie a palavra-passe gerada e cole-a no campo da palavra-passe.',
    ],
    helpUrl: 'https://account.live.com/proofs/AppPassword',
    helpLabel: 'Abrir a segurança da conta Microsoft',
    note: 'A Microsoft está a exigir início de sessão moderno nas contas Outlook.com e Hotmail. Se o teste falhar mesmo com a palavra-passe de aplicação, esta conta não aceita ligação por IMAP e terá de usar a app Outlook. Nas contas de empresa, o administrador decide se o IMAP está ligado.',
    domains: ['outlook.com', 'outlook.pt', 'hotmail.com', 'hotmail.pt', 'live.com', 'live.com.pt', 'msn.com'],
  },
  {
    id: 'yahoo',
    label: 'Yahoo',
    hint: 'Yahoo Mail e Ymail',
    imapHost: 'imap.mail.yahoo.com', imapPort: 993, imapSecurity: 'ssl',
    smtpHost: 'smtp.mail.yahoo.com', smtpPort: 465, smtpSecurity: 'ssl',
    passwordLabel: 'Palavra-passe de aplicação',
    steps: [
      'Abra a Segurança da conta Yahoo e entre.',
      'Toque em Gerar palavra-passe de aplicação.',
      'Escreva um nome, por exemplo NOTHING, e toque em Gerar.',
      'Copie a palavra-passe e cole-a no campo da palavra-passe.',
    ],
    helpUrl: 'https://login.yahoo.com/account/security',
    helpLabel: 'Abrir a segurança da conta Yahoo',
    domains: ['yahoo.com', 'yahoo.com.br', 'yahoo.pt', 'ymail.com', 'rocketmail.com'],
  },
  {
    id: 'icloud',
    label: 'iCloud',
    hint: 'Endereços icloud.com, me.com e mac.com',
    imapHost: 'imap.mail.me.com', imapPort: 993, imapSecurity: 'ssl',
    smtpHost: 'smtp.mail.me.com', smtpPort: 587, smtpSecurity: 'starttls',
    passwordLabel: 'Palavra-passe específica da app',
    steps: [
      'Abra a página da sua conta Apple e entre.',
      'Em Iniciar sessão e segurança, abra Palavras-passe específicas da app.',
      'Crie uma nova, com o nome NOTHING.',
      'Copie a palavra-passe e cole-a no campo da palavra-passe.',
    ],
    helpUrl: 'https://account.apple.com',
    helpLabel: 'Abrir a conta Apple',
    note: 'A conta Apple tem de ter a autenticação de dois factores activa.',
    domains: ['icloud.com', 'me.com', 'mac.com'],
  },
  {
    id: 'outro',
    label: 'Outro servidor',
    hint: 'Correio da empresa, do domínio próprio ou de outro fornecedor',
    imapHost: '', imapPort: 993, imapSecurity: 'ssl',
    smtpHost: '', smtpPort: 465, smtpSecurity: 'ssl',
    passwordLabel: 'Palavra-passe',
    steps: [
      'Peça ao seu fornecedor ou ao administrador os dados IMAP (entrada) e SMTP (saída).',
      'Normalmente: entrada na porta 993 com SSL e saída na porta 465 com SSL ou 587 com STARTTLS.',
    ],
    domains: [],
  },
];

export const providerById = (id: string): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];

/** Adivinha o fornecedor pelo domínio do endereço. */
export function guessProvider(email: string): ProviderId | null {
  const d = email.split('@')[1]?.trim().toLowerCase();
  if (!d) return null;
  if (/^yahoo\./.test(d)) return 'yahoo';
  return PROVIDERS.find((p) => p.domains.includes(d))?.id ?? null;
}

/** Sugestão de servidores para um domínio próprio (o mais comum: imap.dominio e smtp.dominio). */
export function guessServers(email: string) {
  const d = email.split('@')[1]?.trim().toLowerCase();
  return d ? { imapHost: `imap.${d}`, smtpHost: `smtp.${d}` } : { imapHost: '', smtpHost: '' };
}

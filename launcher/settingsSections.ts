import type { SettingsSection } from './agentico/organizar';
import { circleEnabled } from '@nothing/circle/flag';
import { getLanguage } from '@nothing/core/i18n/engine';

/*
 * Secções das Definições do NOTHING, por grupos, com palavras-chave para a pesquisa nas Definições e para a
 * barra FDAIE. A ordem dos grupos é a ordem no ecrã.
 */

export const SETTINGS_GROUPS = ['Aspecto', 'Começar', 'Ecrã inicial', 'FDAIE e agentes', 'Sistema', 'Privacidade e segurança', 'Sobre'];

/** English titles, descriptions and search words (docs/I18N.md). The Portuguese search words stay, so both languages find a section. */
const EN: Record<string, { title: string; desc: string; keywords: string }> = {
  autorizacoes: { title: 'Permission status', desc: 'What NOTHING needs from Android, what is ready and what is missing', keywords: 'permissions allow accessibility notifications battery location setup' },
  lingua: { title: 'Language', desc: 'Portuguese, English or the phone’s language', keywords: 'language idioma english portugues ingles lingua' },
  personalizar: { title: 'Personalise', desc: 'Style, colours, font, wallpaper, icons, widgets, layout, keyboard and centre', keywords: 'personalise theme themes appearance style dark light colour accent font typography wallpaper image live icons shape widgets layout grid keyboard centre apply' },
  ambientes: { title: 'Environments and Android colours', desc: 'Styles that change with the time, widgets over the image and system colours', keywords: 'environments time automatic material you system colours phone glass opacity contrast widgets image' },
  inicio: { title: 'Home screen', desc: 'Android home screen, FDAIE bar, suggestions, drawer and hidden apps', keywords: 'style grid columns icons drawer folders hidden bar suggestions default launcher' },
  bloqueio: { title: 'Lock screen and wallpapers', desc: 'Dynamic lock screen wallpaper and live wallpaper', keywords: 'lock wallpaper live clock' },
  notificacoes: { title: 'Notifications and shortcuts', desc: 'NOTHING Centre with your theme, phone panel, notification access and Quick Settings', keywords: 'notifications centre control panel pull top theme colours shortcuts recents do not disturb' },
  assistente: { title: 'FDAIE assistant', desc: 'On-phone model, voice, memory', keywords: 'model voice memory ai intelligence speak' },
  agentes: { title: 'Agents', desc: 'Agent can act, automatic agents, log and what it has learnt', keywords: 'agent act automatic log learning confirmation' },
  teclado: { title: 'Keyboard', desc: 'NOTHING keyboard: turn on, theme, suggestions, correction, emojis and privacy', keywords: 'keyboard typing autocorrect emojis' },
  desempenho: { title: 'Performance', desc: 'Animation quality, background, storage', keywords: 'animations motion vibration blur cache battery memory slow' },
  copia: { title: 'Backup', desc: 'Export and import the setup in a file', keywords: 'backup export import file sync' },
  privacidade: { title: 'Privacy', desc: 'App lock with PIN or fingerprint, data and permissions', keywords: 'pin fingerprint lock apps data' },
  dispositivos: { title: 'My devices', desc: 'This device in the FDAIE circle, security code and QR code invitation', keywords: 'devices circle pair qr keys security code watch tablet computer' },
  anuncios: { title: 'Ad blocking', desc: 'Ads and trackers, block lists and allowed sites', keywords: 'ads advertising trackers dns vpn' },
  sobre: { title: 'About', desc: 'Version, updates and legal notices', keywords: 'version update licences sources' },
};

const GROUPS_EN: Record<string, string> = {
  'Aspecto': 'Appearance',
  'Começar': 'Getting started',
  'Ecrã inicial': 'Home screen',
  'FDAIE e agentes': 'FDAIE and agents',
  'Sistema': 'System',
  'Privacidade e segurança': 'Privacy and security',
  'Sobre': 'About',
};

/** Name of a group in the current language. Groups are identified by their Portuguese name. */
export function settingsGroupLabel(group: string): string {
  return getLanguage() === 'en' ? GROUPS_EN[group] ?? group : group;
}

/** A section whose title, description and group follow the current language each time they are read. */
function localised(s: SettingsSection): SettingsSection {
  const en = EN[s.id];
  if (!en) return s;
  return {
    id: s.id,
    group: s.group,
    get title() { return getLanguage() === 'en' ? en.title : s.title; },
    get desc() { return getLanguage() === 'en' ? en.desc : s.desc; },
    keywords: `${s.keywords ?? ''} ${en.keywords} ${en.title.toLowerCase()}`,
  };
}

const SECTIONS_PT: SettingsSection[] = [
  { id: 'lingua', group: 'Começar', title: 'Língua', desc: 'Português, inglês ou a língua do telefone', keywords: 'lingua idioma portugues ingles english language' },
  { id: 'autorizacoes', group: 'Começar', title: 'Estado das autorizações', desc: 'O que o NOTHING precisa do Android, o que está pronto e o que falta', keywords: 'permissoes autorizar acessibilidade notificacoes bateria localizacao configurar' },
  // Uma só entrada para o aspecto (docs/PERSONALIZAR.md). As secções antigas aparencia e fundo abrem o Personalizar.
  { id: 'personalizar', group: 'Aspecto', title: 'Personalizar', desc: 'Estilo, cores, letra, fundo, ícones, widgets, disposição, teclado e centro', keywords: 'personalizar tema temas aparencia aspecto estilo escuro claro cor destaque letra tipografia fonte fundo papel parede imagem animado icones forma widgets disposicao grelha teclado centro aplicar' },
  { id: 'ambientes', group: 'Aspecto', title: 'Ambientes e cores do Android', desc: 'Estilos que mudam pela hora, widgets sobre a imagem e cores do sistema', keywords: 'ambientes hora automatico material you cores sistema telefone vidro opacidade contraste widgets imagem' },
  { id: 'inicio', group: 'Ecrã inicial', title: 'Ecrã inicial', desc: 'Ecrã inicial do Android, barra FDAIE, sugestões, gaveta e apps escondidas', keywords: 'estilo grelha colunas icones gaveta pastas escondidas barra sugestoes predefinido iniciador' },
  { id: 'bloqueio', group: 'Ecrã inicial', title: 'Bloqueio e fundos', desc: 'Fundo dinâmico do bloqueio e fundo animado', keywords: 'bloqueio fundo animado relogio' },
  { id: 'notificacoes', group: 'Ecrã inicial', title: 'Notificações e atalhos', desc: 'Centro do NOTHING com o seu tema, painel do telefone, acesso às notificações e Definições rápidas', keywords: 'notificacoes central centro controlo painel puxar topo tema cores atalhos recentes nao incomodar' },
  { id: 'assistente', group: 'FDAIE e agentes', title: 'Assistente FDAIE', desc: 'Modelo no telefone, voz, memória', keywords: 'modelo voz memoria ia inteligencia falar' },
  { id: 'agentes', group: 'FDAIE e agentes', title: 'Agentes', desc: 'Agente pode agir, agentes automáticos, registo e o que aprendeu', keywords: 'agente agir automaticos registo aprendizagem confirmacao' },
  { id: 'teclado', group: 'Sistema', title: 'Teclado', desc: 'Teclado NOTHING: activar, tema, sugestões, correcção, emojis e privacidade', keywords: 'teclado escrever correccao emojis' },
  { id: 'desempenho', group: 'Sistema', title: 'Desempenho', desc: 'Qualidade das animações, segundo plano, armazenamento', keywords: 'animacoes movimento vibracao desfocagem cache bateria memoria lento' },
  { id: 'copia', group: 'Sistema', title: 'Cópia de segurança', desc: 'Exportar e importar a configuração num ficheiro', keywords: 'copia exportar importar ficheiro sincronizar' },
  { id: 'privacidade', group: 'Privacidade e segurança', title: 'Privacidade', desc: 'Bloqueio das apps com PIN ou impressão digital, dados e permissões', keywords: 'pin impressao digital bloqueio apps dados' },
  // Círculo FDAIE (fase 1, sem transporte): só com EXPO_PUBLIC_FDAIE_CIRCLE=1.
  ...(circleEnabled() ? [{ id: 'dispositivos', group: 'Privacidade e segurança', title: 'Os meus dispositivos', desc: 'Este aparelho no círculo FDAIE, código de segurança e convite por código QR', keywords: 'dispositivos aparelhos circulo emparelhar qr chaves codigo seguranca relogio tablet computador' }] : []),
  { id: 'anuncios', group: 'Privacidade e segurança', title: 'Bloqueio de anúncios', desc: 'Anúncios e rastreadores, listas de bloqueio e permitidos', keywords: 'anuncios publicidade rastreadores dns vpn' },
  { id: 'sobre', group: 'Sobre', title: 'Sobre', desc: 'Versão, actualizações e avisos legais', keywords: 'versao actualizacao licencas fontes' },
];

export const SETTINGS_SECTIONS: SettingsSection[] = SECTIONS_PT.map(localised);

import type { SettingsSection } from './agentico/organizar';
import { circleEnabled } from '@nothing/circle/flag';

/*
 * Secções das Definições do NOTHING, por grupos, com palavras-chave para a pesquisa nas Definições e para a
 * barra FDAIE. A ordem dos grupos é a ordem no ecrã.
 */

export const SETTINGS_GROUPS = ['Aspecto', 'Começar', 'Ecrã inicial', 'FDAIE e agentes', 'Sistema', 'Privacidade e segurança', 'Sobre'];

export const SETTINGS_SECTIONS: SettingsSection[] = [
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

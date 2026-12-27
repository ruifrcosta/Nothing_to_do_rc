# NOTHING em Huawei: ecrã inicial predefinido e alternativas

Data: 26/12/2026. Aparelho do dono: Huawei Mate 60, modelo ALN-AL00, HarmonyOS 4.2.

## Conclusão

O ALN-AL00 é o modelo da versão chinesa (sufixo AL00). Nos Huawei e Honor vendidos na China, a Huawei bloqueia desde o EMUI 9 a escolha de um ecrã inicial de terceiros como predefinido. O HarmonyOS 4.x chinês mantém esse comportamento. Não é uma falha do NOTHING e não há forma oficial de o contornar sem alterar o sistema.

Fontes:
- Notebookcheck, 14/01/2019: o EMUI 9.0 (Android 9) deixa de permitir launchers de terceiros, só na China, por razões de segurança e desempenho invocadas pela Huawei; sem solução indicada. https://www.notebookcheck.net/Huawei-now-blocking-third-party-Android-launchers-in-China.394336.0.html
- Smart Launcher, problemas por fabricante: alguns aparelhos Huawei e Honor não mostram a opção de escolher outro ecrã inicial, aparentemente só os importados da China; o firmware também repõe o ecrã inicial da Huawei depois de actualizações ou fechos inesperados. https://docs.smartlauncher.net/device-specific-issues/huawei-honor

O HarmonyOS NEXT (5.0 e seguintes) não instala APK. O NOTHING só funciona em HarmonyOS até à versão 4.

## O que o NOTHING declara

Gerado pelo plugin plugins/withLauncher.js na actividade principal:
- intent-filter com action MAIN e categorias HOME e DEFAULT, o que coloca o NOTHING na lista de ecrãs iniciais do Android.
- launchMode singleTask, stateNotNeeded, resizeableActivity e resumeWhilePausing, como o Launcher3.
- configChanges alargado (idioma, densidade, escala de texto, navegação, entre outros) para não recarregar o JavaScript; no Huawei isto tornava o regresso ao início lento.
- Tema da janela com windowShowWallpaper e fundo transparente, para mostrar o fundo do sistema.

Declarado em modules/ponto/android/src/main/AndroidManifest.xml:
- Consulta de pacotes com action MAIN e categoria HOME (saber qual é o ecrã inicial actual) e pacotes de ícones ADW e Nova.
- Widgets: ClockWidget, WeekWidget, BatteryWidget, PlayerWidget, SearchWidget (APPWIDGET_UPDATE).
- Definições rápidas: FdaieTile, VoiceTile (Falar com o FDAIE), MusicTile.
- Assistente: AssistActivity com ASSIST, VOICE_COMMAND e SEARCH_LONG_PRESS.
- Serviços: papel de parede animado (PontoWallpaper), leitor de notificações para média (MediaListener), acessibilidade para o controlo do telefone (PontoAccessibility) e teclado (KeyboardService).

Na app (packages/core/launcher.ts e launcher/screens.tsx):
- isHuaweiChina reconhece Huawei e Honor com modelo terminado em AL00, TL00, AN00, CL00, DL00, BD00 e semelhantes.
- Nesses aparelhos, o aviso "Tornar o NOTHING o ecrã inicial" não aparece no início, e as Definições, Ecrã inicial mostram um cartão que explica o bloqueio e as alternativas.
- Nos Huawei de versão global, o cartão mostra os passos: Apps predefinidas, Iniciador; Arranque de apps em gestão manual; reinício se o NOTHING não aparecer; navegação por três botões em alguns EMUI.

## O que funciona no Mate 60 chinês

| Função | Como usar | Estado |
|---|---|---|
| NOTHING como app | Abrir pelo ícone | Implementado |
| Ícone na barra inferior da Huawei | Arrastar o ícone do NOTHING para a barra do ecrã inicial da Huawei | Funciona por desenho do sistema; por verificar no aparelho |
| Widgets do NOTHING no ecrã da Huawei | Tocar sem largar no ecrã inicial da Huawei, Widgets (ou Cartões de serviço), NOTHING | Implementado; a Huawei pode mostrar widgets Android na secção própria. Por verificar no aparelho |
| Definições rápidas | Abrir o painel, editar, juntar FDAIE, Falar com o FDAIE e Música | Implementado (TileService); por verificar no aparelho |
| Entrada do assistente | Definições, Apps, Apps predefinidas, Assistente: escolher NOTHING (FDAIE) | Implementado (ASSIST e VOICE_COMMAND); a disponibilidade da escolha no HarmonyOS chinês está por verificar |
| Papel de parede | Temas do NOTHING aplicam fundo de início e bloqueio com SET_WALLPAPER | Implementado; por verificar no aparelho |
| Ecrã inicial predefinido | Não disponível | Limitado pelo sistema |
| Botão de início abre o NOTHING | Não disponível | Limitado pelo sistema |

## Lista de verificação no aparelho

Instalar a versão mais recente do APK e registar o resultado de cada linha (Sim, Não, Parcial) com uma captura de ecrã.

1. Instalação: o APK instala sem erro; a app abre e mostra o início.
2. Detecção: Definições do NOTHING, Ecrã inicial mostra o cartão "ALN-AL00: versão chinesa" e a loja indicada é a AppGallery.
3. Escolha do ecrã inicial: em Definições da Huawei, Apps, Apps predefinidas, confirmar se existe a opção Iniciador ou Ecrã inicial e se o NOTHING aparece. Registar o texto exacto do menu.
4. Escolha do Android: tocar em "Mostrar a escolha do Android" e registar o que acontece.
5. Ícone na barra: fixar o NOTHING na barra inferior e abrir a partir dela 5 vezes; medir o tempo até ao início aparecer.
6. Widgets: juntar cada um dos cinco widgets (relógio, semana, bateria, leitor, pesquisa); confirmar que actualizam e que o toque abre o NOTHING.
7. Definições rápidas: juntar os três atalhos; tocar em cada um com o ecrã desbloqueado e bloqueado.
8. Assistente: escolher o FDAIE como assistente; testar toque longo no botão de início (se a navegação for por botões) e o atalho Falar com o FDAIE.
9. Voz: dizer "volume 30" e "que tempo faz"; registar se o reconhecimento funciona sem rede e com rede.
10. Controlo do telefone: ligar o serviço de acessibilidade do NOTHING; pedir "faz: abre as definições de Wi-Fi"; confirmar que pede confirmação em botões arriscados.
11. Bateria: em Definições da Huawei, Bateria, Arranque de apps, pôr o NOTHING em gestão manual com as três opções ligadas; confirmar que os widgets e o leitor de música continuam a funcionar 30 minutos depois de bloquear o ecrã.
12. Papel de parede: aplicar dois temas prontos com fundo de início e bloqueio; confirmar ambos.
13. Modelo de IA: descarregar Qwen2.5 0.5B, fazer três perguntas e registar o tempo de resposta.
14. Estabilidade: usar 15 minutos; em Definições do NOTHING, Registo de erros, confirmar que não há erros fatais.

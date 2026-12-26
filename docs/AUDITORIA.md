# Auditoria do NOTHING

Data: 26/12/2026. Versão auditada: 1.0.11, depois corrigida na versão seguinte. Método: revisão do código de cada ecrã e de cada fluxo, verificação de tipos, compilação no GitHub Actions e verificação diária das fontes de dados. **Não houve testes num aparelho físico**: os resultados abaixo marcados como "por validar no aparelho" precisam de um telefone Huawei, um Samsung e um tablet.

## 1. Arquitectura

- Expo SDK 58, React Native 0.88, React 19, TypeScript. Uma actividade Android que é ao mesmo tempo app e ecrã inicial (filtro HOME).
- Módulo nativo próprio em Kotlin (`modules/ponto`): lista de apps, ícones, central de notificações e controlo, widgets do Android, ecrã de bloqueio, fundo animado, actualizador, atalhos das Definições rápidas.
- Navegação própria em pilha (`src/core/nav.tsx`). Cada app do NOTHING é um módulo registado em `src/modules`.
- Dados locais em AsyncStorage. Servidor opcional: Supabase só para o chat. O FDAIE corre no telefone (llama.rn).

## 2. Huawei

| Problema relatado | Causa encontrada no código | Correcção | Estado |
|---|---|---|---|
| Botão de início não volta à página inicial | O Android entrega o botão de início à actividade já aberta (singleTask); a navegação interna ficava no ecrã onde estava | Evento nativo `onHome` em `onNewIntent` com categoria HOME; a navegação volta à página inicial | Corrigido, por validar no aparelho |
| Muito lento ao voltar ao início | A lista de apps e os ícones eram relidos a cada regresso ao ecrã inicial | Receptor de instalação, remoção e actualização de pacotes; a lista só é relida quando muda | Corrigido, por validar no aparelho |
| Recarregamentos inesperados | A actividade era recriada quando mudava o idioma, a escala de texto, a densidade ou a navegação, o que recarrega todo o JavaScript | `configChanges` alargado, como no Launcher3; `resumeWhilePausing` activo | Corrigido, por validar no aparelho |
| Volta ao launcher da Huawei | O gestor de arranque e a optimização de bateria do EMUI fecham apps em segundo plano | Definições, Desempenho, abre o gestor de arranque da Huawei com instruções | Mitigado; depende da configuração do aparelho |
| Animação de abertura a cada regresso | A abertura corria sempre que o processo reiniciava | Abertura no máximo uma vez em cada 12 horas; desligada com animações reduzidas | Corrigido |
| Escolha do ecrã inicial | Alguns EMUI não têm o ecrã `HOME_SETTINGS`; não se usava o pedido oficial do Android | Pedido oficial `RoleManager.ROLE_HOME` (Android 10 ou superior), depois apps predefinidas, ecrã da Huawei e a escolha do Android; passos próprios para Huawei nas Definições | Corrigido, por validar no aparelho |

Limites do sistema: o HarmonyOS NEXT (5.0 e seguintes) não instala APKs. Em alguns EMUI 9 e 10, a navegação por gestos fica limitada com launchers de terceiros; a alternativa é a navegação com três botões. O NOTHING mostra o modelo e a versão em Definições, Desempenho, Diagnóstico, para relatar o aparelho exacto.

## 3. Revisão ecrã a ecrã

Escala: Bom, Aceitável, Por melhorar, Em falta.

| Ecrã | Hierarquia e consistência | Estados (carregar, vazio, erro) | Acessibilidade | Notas |
|---|---|---|---|---|
| Início, Widgets | Bom | Bom: cada widget mostra o estado de leitura e de falha | Aceitável | Botões de edição com área de toque alargada |
| Início, outros cinco estilos | Bom | Aceitável | Aceitável | Mudança por toque longo no relógio |
| Gaveta de apps | Bom | Bom | Bom | Apps ocultas com vista própria |
| Pesquisa | Aceitável | Aceitável | Aceitável | Junta apps instaladas e conteúdos |
| Central | Bom | Bom: pede o acesso às notificações quando falta | Bom | Wi-Fi, dados e Bluetooth abrem o painel do sistema |
| Definições | Bom | Bom | Bom | Oito secções, todas com efeito real |
| FDAIE | Bom | Bom | Bom | Modelo no telefone, por validar a velocidade num aparelho real |
| Música e leitor | Bom | Bom | Aceitável | Fila, temporizador, controlo no bloqueio |
| Rádio | Bom | Bom | Aceitável | |
| Cinema (Streaming) | Por melhorar | Aceitável | Aceitável | Filmes em domínio público no leitor próprio; séries e TV dependem dos serviços oficiais |
| Treino | Bom | Bom | Aceitável | Biblioteca aberta com demonstração |
| Leitura | Por melhorar | Aceitável | Aceitável | Faltam EPUB e PDF locais, Google Drive e IA |
| Bíblia | Bom | Bom | Aceitável | |
| Mapas | Por melhorar | Aceitável | Aceitável | Sem mapa interactivo; navegação abre apps de mapas |
| Notícias | Aceitável | Bom | Aceitável | |
| Motivação | Bom | Bom | Bom | |
| Chat | Em falta | Bom: avisa que está por configurar | Aceitável | Precisa do servidor |
| Tema Ponto | Bom | Bom | Aceitável | |
| Navegador | Aceitável | Aceitável | Aceitável | Falta a gestão de separadores |
| Calendário | Bom | Bom | Aceitável | Calendário do aparelho; Google Calendar directo por fazer |
| Correio | Por melhorar | Bom | Aceitável | Mostra mensagens novas pelas notificações; caixa completa precisa de ligação Google |

## 4. Percursos

| Percurso | Estado |
|---|---|
| Primeira abertura, escolha do ecrã inicial, tema | Funcional; o pedido de ecrã inicial aparece até ser escolhido ou dispensado |
| Uso diário: abrir apps, widgets, central, pesquisa | Funcional, por validar no aparelho |
| Personalização: estilo, widgets, grelha, ícones, cor, animações | Funcional |
| Actualização: aviso, descarga, confirmação do Android | Funcional a partir da 1.0.11; quem tem versões anteriores instala uma vez à mão |
| Cópia de segurança: exportar e restaurar | Funcional |
| Ferramentas pessoais: PDF, imagens, tarefas, hábitos | Em falta; ver `docs/REFERENCIAS.md` para as bases possíveis |

## 5. Segurança do repositório

- `CODEOWNERS`: todas as alterações precisam da revisão de @ruifrcosta.
- `Verificar contribuição`: em cada pull request, verificação de tipos, validação do XML do Android e procura de segredos, só com leitura e sem segredos.
- `Análise de segurança`: CodeQL para TypeScript e para os workflows.
- Dependabot semanal para dependências e acções.
- A compilação e a publicação só correm em `main`, com escrita limitada a esse trabalho.
- Regras de ramo e aprovação de workflows de forks: activadas nas definições do repositório pelo responsável (ver relatório).

## 6. Registo de problemas em aberto

| N.º | Descrição | Gravidade | Módulo | Estado |
|---|---|---|---|---|
| 1 | Comportamento como ecrã inicial no Huawei | Alta | Launcher | Corrigido, por validar no aparelho |
| 2 | Lentidão no Huawei | Alta | Launcher | Corrigido, por validar no aparelho |
| 3 | Chat sem servidor | Média | Chat | Bloqueado: precisa de projecto Supabase. O FDAIE já não depende de servidor |
| 4 | Leitor sem EPUB, PDF e Google Drive | Média | Leitura | Por fazer; Drive precisa de cliente OAuth do Google |
| 5 | Correio sem caixa completa | Média | Correio | Por fazer; Gmail precisa de cliente OAuth do Google |
| 6 | Navegador sem separadores | Média | Navegador | Por fazer |
| 7 | Mapas sem mapa interactivo | Média | Mapas | Por fazer |
| 8 | Arrastar widgets com o dedo (hoje: botões antes e depois) | Baixa | Início | Por fazer |
| 11 | Fundo escolhido pela pessoa com widgets adaptados | Alta | Início | Feito: análise local da imagem, modo automático e manual, por validar no aparelho |
| 12 | Vários ecrãs de widgets | Média | Início | Feito: páginas novas e apagáveis no modo de edição |
| 14 | FDAIE sem voz, memória nem rotinas | Alta | FDAIE | Feito: voz do Android (ouvir e falar), memória controlada pela pessoa, rotinas, contexto do telefone e vários pedidos numa frase; conversa livre passou para um modelo no telefone (v1.0.15) |
| 15 | Interface das apps pouco cuidada | Alta | Todas | Feito: título grande em pontos com o ícone da app, secções com destaque, listas em cartões, carregamento em pontos |
| 16 | FDAIE dependente de Claude, ChatGPT e Gemini | Alta | FDAIE | Feito: modelo Qwen2.5 (Leve 0.5B ou Completo 1.5B) a correr no telefone com llama.rn; acções do NOTHING escolhidas com saída JSON restrita; servidor removido |
| 17 | Temas dependentes de apps de terceiros | Alta | Temas | Feito: 10 temas prontos com fundo, cores, widgets, estilo e ícones, aplicados num toque e com Desfazer; Lawnchair, Arcticons e KLWP retirados |
| 18 | Falhas de uso nas apps | Alta | Todas | Feito: estado guardado ao voltar, botão voltar do Android tratado pelo navegador e pelo treino, puxar para actualizar, estados vazios, pesquisa com limpar, vibração ao tocar, leitor flutuante sem tapar botões, posição guardada em audiolivros, podcasts, filmes e livros, favoritos na Rádio, Navegador e Treino, calendário por meses com detalhe e apagar, chat com envio imediato |
| 19 | APK grande depois do motor do modelo (233 MB) | Alta | Desempenho | Feito: só ARM de 32 e 64 bits e três variantes do llama.cpp (genérica, ARMv8, ARMv8.2 com dotprod); aparelhos x86 deixam de ser suportados |
| 20 | Animações sem regra comum e sem material translúcido | Média | Todas | Feito: curvas ease-out fortes, molas criticamente amortecidas (resposta 0,35 s) e com ressalto só depois de um gesto, pressão a 0,97 em 160 ms, entradas em 220 ms, folhas que se arrastam para fechar com um gesto rápido, vidro com desfocagem no leitor a partir do Android 12, opção para desligar a desfocagem e a vibração |
| 21 | Ecrã de bloqueio com um só desenho | Média | Bloqueio | Feito: 8 temas desenhados no telefone, na cor de destaque escolhida, com pré-visualização |
| 22 | FDAIE sem alarmes, lembretes nem pesquisa | Alta | FDAIE | Feito: API do NOTHING com 19 acções (docs/API.md), ligações nothingapp://api e modelo restrito a essas acções |
| 23 | Huawei de versão chinesa (sufixo AL00, TL00, AN00) não deixa escolher outro ecrã inicial | Alta | Início | Limite do sistema da Huawei desde o EMUI 9 na China. A app detecta o modelo, explica e oferece o ícone na barra, os widgets e os atalhos rápidos |
| 24 | Mapa sem mapa | Alta | Mapas | Feito: Leaflet com mosaicos CARTO e OpenStreetMap, locais próximos pela Overpass, rota de carro pela OSRM |
| 25 | FDAIE lento | Alta | FDAIE | Feito: prompt fixo reaproveitado, contexto no fim da pergunta, escolha de acção só para comandos, resposta em fluxo, pré-carga e lotes de 512 |
| 26 | Definições em cartões | Média | Definições | Feito: linhas com separador fino em toda a app; nova secção do assistente |
| 27 | Textos em inglês | Média | Toda a app | Feito: fontes de notícias em português, catálogo de APIs com descrição marcada como original e tradução pelo modelo do telefone |
| 13 | Ícones próprios das apps do NOTHING | Média | Início, gaveta | Feito: matriz de pontos com destaque, gerada por scripts/icones-apps.py |
| 9 | Pastas na gaveta | Baixa | Gaveta | Por fazer |
| 10 | Testes automáticos de interface | Média | Qualidade | Por fazer; hoje há verificação de tipos e de fontes |

## 7. Plano de testes no aparelho

1. Instalar, escolher o NOTHING como ecrã inicial, carregar no botão de início a partir de uma app do NOTHING e de uma app externa: tem de voltar à página inicial.
2. Medir o regresso ao início (abrir uma app, carregar em início) dez vezes; anotar se há atraso visível.
3. Instalar e remover uma app: tem de aparecer e desaparecer na gaveta ao voltar.
4. Rodar um tablet; mudar o tamanho de letra do Android: o NOTHING não pode recarregar.
5. Ligar o fundo dinâmico do bloqueio e bloquear o telefone; criar um evento e voltar a abrir o NOTHING: o fundo tem de mudar.
6. Juntar os atalhos FDAIE e Música às Definições rápidas e tocar em cada um.
7. Exportar a configuração, mudar o estilo e restaurar.
8. Com o Huawei, configurar o gestor de arranque e reiniciar o telefone: o NOTHING tem de continuar como ecrã inicial.
9. No mapa, permitir a localização e tocar em Restaurantes: aparecem marcadores; tocar num local e confirmar a distância e o tempo de carro.
10. No FDAIE com o modelo Leve: medir o tempo até à primeira palavra numa pergunta simples e num comando (pôr um alarme).
11. Abrir um capítulo da Bíblia e uma notícia: mudar o tamanho, o tema Sépia e o tipo de letra; sair e voltar, as escolhas mantêm-se.

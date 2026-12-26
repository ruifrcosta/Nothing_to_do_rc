# Ponto, instalador do tema para Samsung

App Android que aplica o tema Ponto com um toque em "Aplicar tudo".

## O que faz sozinha
- Verifica se tens o Lawnchair, o Arcticons e o KLWP. Se faltar algum, mostra um alerta com
  "Instalar na Play Store", "Página oficial" ou "Continuar sem ele". Nunca instala nada sozinha.
- Aplica os fundos de ecrã de bloqueio e de início (escuro ou claro, grelha ou horizonte).
  Esta parte não pede confirmação.
- Traz 5 widgets próprios, sem precisar do KWGT: relógio em pontos, leitor de música, semana,
  bateria e pesquisa.

## O que o Android obriga a confirmar
1. Ecrã inicial: só tu podes escolher o Lawnchair como predefinido. A app abre essa definição.
2. Ícones: o pacote aplica-se dentro do Arcticons (botão Aplicar) ou nas definições do Lawnchair.
3. Widgets: o ecrã inicial mostra uma janela para cada widget, com Adicionar.
4. Leitor de música: o título, o artista e a capa precisam do acesso às notificações, que dás
   nas definições. Sem ele, os botões anterior, reproduzir e seguinte funcionam na mesma.
5. Fundo do WhatsApp: a app guarda-o na Galeria (Imagens > Ponto); o WhatsApp não deixa outra
   app escolhê-lo, por isso escolhes tu em Definições > Conversas > Fundo da conversa.
6. Animações a 0,5x: estão nas Opções de programador, que só tu podes alterar.

## Compilar o APK
Precisa de JDK 17 e do Android SDK (API 35). Não depende de nenhuma biblioteca externa.

Opção A, sem instalar nada no computador (GitHub Actions):
1. Cria um repositório privado no GitHub e envia esta pasta.
2. Separador Actions > "Compilar APK" > Run workflow.
3. No fim, descarrega o artefacto "ponto-apk" (contém app-debug.apk).

Opção B, Android Studio:
1. File > Open > esta pasta.
2. Build > Build App Bundle(s) / APK(s) > Build APK(s).
3. O ficheiro fica em app/build/outputs/apk/debug/app-debug.apk.

Opção C, linha de comandos: `./gradlew assembleDebug` com ANDROID_HOME definido.

## Instalar no telefone
Copia o app-debug.apk para o telefone e abre-o. O Android vai pedir para permitires instalar
apps a partir da app que usaste para o abrir (Ficheiros, Chrome ou WhatsApp). O Play Protect pode
avisar que é uma app desconhecida: é normal para apps que não vêm da Play Store.

## Notas
- Android 8 ou mais recente. Pensada para One UI 6, 7 e 8.
- A fonte dos widgets é a Doto (SIL OFL 1.1). Se o teu ecrã inicial não carregar a fonte no
  relógio, mostra a fonte do sistema; os outros widgets usam sempre a Doto.
- Tema original, sem recursos da Nothing.

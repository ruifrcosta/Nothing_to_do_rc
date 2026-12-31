# Teclado do NOTHING

Teclado do Android escrito em Kotlin, dentro do módulo local `modules/ponto`. Corre como serviço de método de entrada (`KeyboardService`) e desenha tudo numa só vista (`KeyboardView`), sem React Native: abre logo e gasta pouca memória. As definições ficam no NOTHING, em Temas, Teclado, e em Definições, Teclado.

## Como activar

1. Abra Definições, Teclado (ou Temas, separador Teclado) e toque em Abrir definições de teclados.
2. Active NOTHING na lista do Android. O Android mostra o mesmo aviso para todos os teclados; o teclado do NOTHING não usa a internet e não guarda o que escreve.
3. Volte ao NOTHING e toque em Escolher o teclado. Seleccione NOTHING.
4. Experimente nos três campos de teste (texto, email e número).

Em qualquer campo, toque sem largar no espaço para mudar de teclado. Quando há vários teclados activos, aparece também a tecla de mudar de teclado ao lado do espaço.

## Disposições

| Campo | Teclado |
| --- | --- |
| Texto | QWERTY português (Portugal e Angola) com ç; inglês opcional, sem ç |
| Email | Igual, com @ no lugar da vírgula e a tecla .com (toque longo: .pt, .ao, .co.ao, .net, .org) |
| Endereço web | Igual, com / no lugar da vírgula e a tecla .com |
| Número | Teclado numérico com vírgula, ponto e sinal menos |
| Telefone | Teclado de telefone com letras, +, * e # |
| Data e hora | Teclado numérico com / e : |

- Acentos por toque longo, a deslizar até à opção: á à â ã, é ê è, í, ó ô õ, ú ü, ç, ñ e outros. A primeira opção fica escolhida se largar sem mexer.
- Sem a fila de números, o toque longo na primeira fila dá o algarismo (q dá 1, w dá 2 e assim por diante).
- Símbolos em duas páginas; toque longo no € dá Kz, $, £ e ¥. Na página de símbolos, um espaço a seguir a um sinal (20€, depois espaço) volta às letras; a seguir a um algarismo fica nos números, para escrever 923 000 000. O apóstrofo também volta às letras.
- A tecla Enter mostra a acção do campo: Enviar, Ir, Pesquisar, Seguinte, Concluído ou Anterior. Em campos de várias linhas muda de linha.

## Escrita

- Toque: cada tecla vai até meio do espaço para as vizinhas e as teclas das pontas até à margem, por isso um toque ao lado conta para a tecla mais próxima. Com o deslize desligado, deslizar o dedo para outra letra antes de largar escreve essa letra. Com dois dedos seguidos, o segundo confirma a tecla do primeiro.
- Deslize: passe o dedo pelas letras da palavra sem levantar. O teclado escolhe a palavra, põe um espaço antes dela (salvo a seguir a parêntese, aspas, barra ou arroba) e mostra outras duas propostas na faixa; tocar numa troca a palavra. Apagar logo a seguir tira a palavra inteira e o espaço que o deslize pôs. Letras escritas a seguir continuam a palavra. Com Shift ligado sai com maiúscula; com maiúsculas fixas, toda em maiúsculas. Só nas letras, em campos de texto com sugestões (nunca em palavras-passe, emails ou endereços), e só em português (em inglês não há lista de palavras). Uma linha fina na cor de destaque segue o dedo no cimo do teclado e o rasto do dedo pode ser desligado.
- Maiúsculas: um toque na seta liga para uma letra; dois toques seguidos (ou toque longo) fixam; mais um desliga. Maiúscula automática no início da frase, só quando o campo a pede, sem disparar depois de abreviaturas como Sr., Dr., Eng. ou de iniciais.
- Dois espaços seguidos depois de uma palavra escrevem ponto final e espaço.
- Apagar: um toque apaga um carácter (um emoji composto conta como um). A segurar, repete e acelera; depois de cerca de vinte repetições apaga palavras inteiras. Deslizar para a esquerda no apagar marca palavras inteiras; ao largar apaga-as; voltar à direita cancela.
- Deslizar no espaço move o cursor, uma letra por passo.
- Vibração ao tocar, curta, com três forças: leve (o tique mais curto do telefone), média (o toque de teclado do Android) e forte (um clique). Segue a definição de vibração ao tocar do Android. Os passos do cursor e o início de um deslize usam sempre a leve. Som das teclas opcional, com três volumes (só com o telefone em modo normal).
- Pontuação inteligente (ligada por defeito): sem espaço antes de , . ! ? (e também antes de ; e : quando o espaço foi posto pelo teclado, para :) e ;) continuarem a funcionar) e espaço antes da palavra seguinte a seguir a , ; ! ? (números não: 3,5 e 10:30 ficam iguais). Depois de ! ou ? a palavra seguinte começa com maiúscula. Fechar aspas e parênteses sozinho é opcional: escreve o par, deixa o cursor no meio e passa por cima do fecho quando se escreve o fecho.
- Balão por cima da tecla premida, que pode ser desligado.

## Sugestões e correcção

- A faixa por cima das teclas mostra três sugestões. A do meio é a principal; quando vai ser aplicada sozinha ao escrever espaço, fica a negro com um ponto na cor de destaque.
- O motor completa palavras, corrige erros de uma tecla (tecla vizinha, letra a mais, letra a menos, duas letras trocadas) e acentos em falta (nao fica não, voce fica você). Prefere a grafia anterior ao Acordo de 1990 quando a pessoa escreve sem a consoante (acao fica acção, otimo fica óptimo, direcao fica direcção).
- Desfazer: um toque no apagar logo a seguir a uma correcção volta à palavra escrita, e essa palavra deixa de ser corrigida no campo.
- A correcção automática pode ser desligada. Nunca corrige nomes, filtros, emails, endereços web, números nem palavras-passe.
- Palavra seguinte: depois de um espaço, a faixa sugere a palavra que costuma vir a seguir (por exemplo bom dia, muito obrigado, por favor), a partir de uma pequena tabela escrita para o NOTHING e dos pares de palavras que a pessoa escreve (aprendidos no telefone; depois de umas vezes passam à frente da tabela). Os pares também ajudam a correcção e o deslize a escolher. Esta aprendizagem pode ser desligada à parte. No início da frase as sugestões vêm com maiúscula; com maiúsculas fixas, em maiúsculas.
- Contracções: verbo e pronome escritos juntos ganham hífen (ligote fica ligo-te, chamase fica chama-se, dame fica dá-me, fimdesemana fica fim-de-semana). Em inglês, dont fica don't, im fica I'm e i fica I.
- Abreviaturas de mensagens: vc, tb, obg, pf, hj, fds, msg e outras mostram a palavra inteira no meio da faixa, mas nunca são trocadas sozinhas.
- Emojis nas sugestões (podem ser desligados): para algumas palavras (obrigado, parabéns, café, Angola e outras) aparece um emoji à direita da faixa; tocar escreve-o depois da palavra. Só aparecem emojis que a letra do telefone sabe desenhar.
- Barra de ferramentas (ligada por defeito): por cima das sugestões, com área de transferência (se ligada), emojis, teclas de cursor, voz, uma mão e definições. A seta à direita fecha-a; com a barra fechada, os três pontos à esquerda da faixa voltam a abri-la. A escolha fica guardada. Desligada nas definições, as ferramentas aparecem na faixa quando não há sugestões, como antes. Com a barra aberta e o histórico da área de transferência ligado, um texto copiado no último minuto e meio aparece na faixa para colar com um toque.
- Teclas de cursor: no lugar das letras, setas (repetem a segurar), palavra anterior e seguinte, início e fim, Seleccionar (as setas passam a seleccionar), Tudo, Copiar, Cortar, Colar, Apagar e ABC para voltar.

## Extras

- Emojis: painel com os emojis do próprio Android por grupos e os recentes. Abre pela ferramenta ou com toque longo na vírgula. Esconde os emojis que a letra do telefone não tem; essa verificação corre uma vez numa linha de fundo quando o teclado arranca (antes corria em cada abertura do painel, na linha principal, com uma pausa de dezenas de milissegundos).
- Procurar emojis: a lupa, primeiro separador do painel, volta às letras e a faixa passa a mostrar a pesquisa, com o Cursor na cor de destaque, e os emojis que batem. As letras vão para a pesquisa e não para o campo. Tocar num emoji escreve-o (a pesquisa continua aberta para escolher mais); Enter escreve o primeiro; a seta à esquerda volta ao painel. Pesquisa sem acentos e por início de palavra (coracao, anivers), com várias palavras (coração azul), numa tabela de mais de 300 emojis com palavras de Angola e de Portugal escrita para o NOTHING (`keyboard/EmojiSearch.kt`). Pesquisa vazia mostra os recentes.
- Área de transferência: desligada por defeito. Ligada, guarda os textos copiados na última hora, só em memória, até 20. Nunca guarda textos marcados como sensíveis pelo Android nem texto copiado num campo de palavra-passe, e não aparece em campos de palavra-passe. Botão Limpar no painel e nas definições; toque sem largar num texto tira-o da lista.
- Voz: se houver um teclado de voz activo no Android, muda para ele; sem isso, usa o reconhecimento de voz do Android dentro do teclado, de preferência no próprio telefone, e precisa da autorização de microfone do NOTHING. Em telefones sem serviço de reconhecimento (por exemplo, Huawei sem serviços Google) o teclado diz que a voz não está disponível.
- Uma mão: teclas encostadas à esquerda ou à direita. Do lado livre, a seta passa o teclado para o outro lado e o rectângulo volta ao teclado inteiro.
- Tema: Segue o NOTHING (escuro ou claro como a app, ou as cores do tema activo do NOTHING, Enter na cor de destaque, por defeito #E5322D), Cores do sistema (Material You, Android 12 ou superior) ou um dos oito temas de cores. Um só destaque: o Enter, o ponto da sugestão principal, a opção escolhida nos acentos e a linha fina de cima. Letra matricial (Doto) no espaço e na faixa de sugestões, opcional.
- Tamanho por ecrã (`keyboard/Sizing.kt`): nos telefones na vertical as teclas ocupam a largura toda; com mais de 760 dp de largura (telefone deitado largo, dobrável aberto, tablet) a área das teclas fica ao centro com 720 dp no máximo, e os toques nas margens contam para as teclas das pontas. A altura das filas desce nos telefones deitados (76%) e muito estreitos (90%, menos de 340 dp) e sobe nos tablets (108%).
- Desenho: grelha certa com intervalos claros entre teclas, cinco alturas de tecla (mínimo, compacto, normal, alto, máximo) iguais em letras e símbolos, tecla premida que encolhe um pouco e cor que desvanece em cerca de um décimo de segundo ao largar. Com a voz, a linha fina de cima cresce com o som.
- Acessibilidade: com o TalkBack, cada tecla é lida e escreve-se ao levantar o dedo.

## Privacidade

- O teclado não usa a rede. O código do teclado não abre ligações nem regista o que se escreve (os testes verificam que não há chamadas de rede nem de registo nesses ficheiros).
- As palavras aprendidas ficam em `noBackupFilesDir/teclado/aprendidas.txt`, um ficheiro privado da app, fora das cópias de segurança do Android. Guardam-se palavras com letras (sem números, endereços nem símbolos) e pares de palavras seguidas, com limites de 4000 palavras e 8000 pares.
- Uma palavra nova só deixa de ser corrigida depois de escrita duas vezes, ou logo que a pessoa a escolhe nas sugestões ou desfaz a correcção.
- Nada é aprendido em campos de palavra-passe (TYPE_TEXT_VARIATION_PASSWORD, VISIBLE_PASSWORD, WEB_PASSWORD, NUMBER_VARIATION_PASSWORD), em campos sem sugestões, nem quando a app pede IME_FLAG_NO_PERSONALIZED_LEARNING (modo anónimo dos navegadores, por exemplo). A aprendizagem também pode ser desligada.
- Apagar palavras aprendidas, nas definições, apaga a memória e o ficheiro.

## Lista de palavras

- Ficheiro: `modules/ponto/android/src/main/assets/teclado/pt.txt`, cerca de 42 mil palavras por ordem de frequência, 370 KB.
- Origem: FrequencyWords, de Hermit Dave, ficheiro `content/2018/pt/pt_50k.txt` (https://github.com/hermitdave/FrequencyWords), feito a partir das legendas do OpenSubtitles 2018 (http://opus.nlpl.eu/OpenSubtitles2018.php).
- Licença do conteúdo: Creative Commons Atribuição-PartilhaIgual 4.0 Internacional (CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/. O código do FrequencyWords tem licença MIT. A lista do NOTHING é uma obra derivada e fica com a mesma licença CC BY-SA 4.0; os créditos estão no início do próprio ficheiro e nas fontes da app Temas.
- Alterações feitas pelo NOTHING: só palavras com letras, sem as contagens; retiradas as formas sem acentos quando a forma com acentos aparece pelo menos 20 vezes mais (nao, voce, amanha); acrescentadas palavras de Angola e de Portugal que as legendas quase não trazem (Luanda, kwanza, Kilamba, telemóvel e outras); acrescentada uma tabela pequena de palavras seguintes, escrita para o NOTHING.
- Para gerar outra vez: descarregar `pt_50k.txt` e correr `python3 scripts/teclado-palavras.py caminho/para/pt_50k.txt`.
- Em inglês não há lista: o teclado usa só as palavras aprendidas.

## Ficheiros

| Ficheiro | Papel |
| --- | --- |
| `KeyboardService.kt` | Serviço do teclado: campo actual, composição da palavra, correcção e desfazer, apagar, cursor, painéis, voz, área de transferência |
| `KeyboardModule.kt` | Ponte para a app: guardar definições, activar, escolher, estado, apagar palavras e histórico, modo de uma mão |
| `keyboard/KeyboardView.kt` | Vista única em Canvas: barra, faixa, teclas, balão, acentos, teclas de cursor, rasto do deslize, linha fina, toque, acessibilidade |
| `keyboard/Layouts.kt` | Disposições, geometria, toque com tecla mais próxima, vizinhança das teclas |
| `keyboard/Editor.kt` | Regras do campo a partir de inputType e imeOptions |
| `keyboard/TextRules.kt` | Maiúsculas automáticas, ponto com dois espaços, palavras, repetição do apagar |
| `keyboard/Dictionary.kt` | Lista de palavras compacta, procura sem acentos e por prefixo |
| `keyboard/Suggest.kt` | Sugestões, correcção, contracções, abreviaturas, emojis e palavra seguinte |
| `keyboard/Glide.kt` | Escrita por deslize: teclas, traço, índice por primeira e última tecla, descodificador |
| `keyboard/Phrases.kt` | Abreviaturas, contracções e emojis sugeridos |
| `keyboard/Punct.kt` | Pontuação inteligente, pares de aspas e parênteses, regresso às letras nos símbolos |
| `keyboard/UserWords.kt` | Palavras aprendidas e pares, com limites e gravação em texto |
| `keyboard/KeyboardStore.kt` | Dados partilhados: lista, palavras aprendidas, emojis recentes, histórico |
| `keyboard/KeyboardPrefs.kt` | Definições lidas da app e cores (NOTHING, Material You, temas) |
| `keyboard/Panels.kt`, `keyboard/Emoji.kt` | Painéis de emojis e da área de transferência |
| `keyboard/EmojiSearch.kt` | Pesquisa de emojis por palavras em português |
| `keyboard/Sizing.kt` | Área das teclas e altura das filas conforme o ecrã |
| `modules/ponto/keyboard.ts` | Tipos, definições por defeito e envio para o Android |
| `launcher/apps/ponto/keyboardSettings.tsx` | Ecrã de definições do teclado |

## Escrita por deslize: como funciona

- O traço do dedo e as teclas ficam num espaço normalizado (uma tecla tem largura 1), por isso o resultado não depende da largura do ecrã, da altura das teclas nem do modo de uma mão. O traço guarda no máximo 512 pontos em memória fixa: mover o dedo não cria objectos.
- O traço é reamostrado em 48 pontos à mesma distância. Só se comparam as palavras que começam numa das quatro teclas mais perto do início e acabam numa das quatro mais perto do fim (índice por primeira e última tecla, feito numa linha de fundo em cerca de 30 ms quando a lista é lida). Palavras com caminho muito mais curto ou mais comprido do que o traço ficam de fora.
- Primeira passagem: distância média ponto a ponto entre o traço e o caminho da palavra (centros das teclas). As 40 melhores passam à segunda: alinhamento elástico com banda (aceita velocidades diferentes ao longo do traço) e verificação, por programação dinâmica, de que o dedo passou perto de cada letra pela ordem. A pontuação junta a semelhança, a frequência da palavra e a palavra anterior.
- As palavras aprendidas (nomes, palavras novas) também entram.

## Verificação

- `scripts/kotlin/check-keyboard.sh` compila as partes sem Android (disposições, toque, regras do campo, maiúsculas, lista, sugestões, correcção, contracções, abreviaturas, emojis, aprendizagem e pares, pontuação inteligente, deslize, pesquisa de emojis, tamanho das teclas) e corre 151 verificações na JVM. Variável `KOTLINC` com o caminho do compilador Kotlin.
- Deslize, na JVM, com traços sintéticos para 94 palavras portuguesas comuns (erro de cerca de um quarto de tecla em cada letra, cantos arredondados, pontos irregulares e tremor; três traços por palavra): primeira proposta certa em 94%, certa entre as três primeiras em 100%. Com traços desleixados (um terço de tecla de erro): 99% entre as três primeiras, 93% à primeira. Com cantos muito cortados (deslize rápido): 100% entre as três primeiras, 94% à primeira. Cerca de 0,7 ms por palavra, com cerca de 680 palavras comparadas.
- `__tests__/teclado.test.ts` verifica as definições enviadas ao Android, a lista de palavras e a licença, a ausência de rede e de registo no código do teclado e o texto sem travessões.
- No telefone falta confirmar: pesquisa de emojis (escrever, escolher, apagar, voltar ao painel), área das teclas ao centro num telefone deitado ou num dobrável, velocidade de abertura, toque e balões, deslize com o dedo a sério (os números acima são de traços sintéticos), vibração nas três forças, voz e linha de cima, área de transferência, painel de emojis, teclas de cursor nas várias apps, barra de ferramentas, modo de uma mão e TalkBack.

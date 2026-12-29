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
- Símbolos em duas páginas; toque longo no € dá Kz, $, £ e ¥.
- A tecla Enter mostra a acção do campo: Enviar, Ir, Pesquisar, Seguinte, Concluído ou Anterior. Em campos de várias linhas muda de linha.

## Escrita

- Toque: cada tecla vai até meio do espaço para as vizinhas e as teclas das pontas até à margem, por isso um toque ao lado conta para a tecla mais próxima. Deslizar o dedo para outra letra antes de largar escreve essa letra. Com dois dedos seguidos, o segundo confirma a tecla do primeiro.
- Maiúsculas: um toque na seta liga para uma letra; dois toques seguidos (ou toque longo) fixam; mais um desliga. Maiúscula automática no início da frase, só quando o campo a pede, sem disparar depois de abreviaturas como Sr., Dr., Eng. ou de iniciais.
- Dois espaços seguidos depois de uma palavra escrevem ponto final e espaço.
- Apagar: um toque apaga um carácter (um emoji composto conta como um). A segurar, repete e acelera; depois de cerca de vinte repetições apaga palavras inteiras. Deslizar para a esquerda no apagar marca palavras inteiras; ao largar apaga-as; voltar à direita cancela.
- Deslizar no espaço move o cursor, uma letra por passo.
- Vibração ao tocar (segue também a definição de vibração ao tocar do Android) e som das teclas opcional (só com o telefone em modo normal).
- Balão por cima da tecla premida, que pode ser desligado.

## Sugestões e correcção

- A faixa por cima das teclas mostra três sugestões. A do meio é a principal; quando vai ser aplicada sozinha ao escrever espaço, fica a negro com um ponto na cor de destaque.
- O motor completa palavras, corrige erros de uma tecla (tecla vizinha, letra a mais, letra a menos, duas letras trocadas) e acentos em falta (nao fica não, voce fica você). Prefere a grafia anterior ao Acordo de 1990 quando a pessoa escreve sem a consoante (acao fica acção, otimo fica óptimo, direcao fica direcção).
- Desfazer: um toque no apagar logo a seguir a uma correcção volta à palavra escrita, e essa palavra deixa de ser corrigida no campo.
- A correcção automática pode ser desligada. Nunca corrige nomes, filtros, emails, endereços web, números nem palavras-passe.
- Palavra seguinte: depois de um espaço, a faixa sugere a palavra que costuma vir a seguir (por exemplo bom dia, muito obrigado), a partir de uma pequena tabela escrita para o NOTHING e das sequências que a pessoa escreve.
- Sem sugestões, a faixa mostra as ferramentas: emojis, área de transferência (se ligada), voz, uma mão e definições. Os três pontos à esquerda mostram as ferramentas a qualquer momento.

## Extras

- Emojis: painel com os emojis do próprio Android por grupos e os recentes. Abre pela ferramenta ou com toque longo na vírgula. Esconde os emojis que a letra do telefone não tem.
- Área de transferência: desligada por defeito. Ligada, guarda os textos copiados na última hora, só em memória, até 20. Nunca guarda textos marcados como sensíveis pelo Android nem texto copiado num campo de palavra-passe, e não aparece em campos de palavra-passe. Botão Limpar no painel e nas definições; toque sem largar num texto tira-o da lista.
- Voz: se houver um teclado de voz activo no Android, muda para ele; sem isso, usa o reconhecimento de voz do Android dentro do teclado, de preferência no próprio telefone, e precisa da autorização de microfone do NOTHING. Em telefones sem serviço de reconhecimento (por exemplo, Huawei sem serviços Google) o teclado diz que a voz não está disponível.
- Uma mão: teclas encostadas à esquerda ou à direita. Do lado livre, a seta passa o teclado para o outro lado e o rectângulo volta ao teclado inteiro.
- Tema: Segue o NOTHING (escuro ou claro como a app, Enter na cor de destaque, por defeito #E5322D), Cores do sistema (Material You, Android 12 ou superior) ou um dos oito temas de cores. A palavra NOTHING no espaço usa a letra Doto.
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
| `keyboard/KeyboardView.kt` | Vista única em Canvas: faixa, teclas, balão, acentos, toque, acessibilidade |
| `keyboard/Layouts.kt` | Disposições, geometria, toque com tecla mais próxima, vizinhança das teclas |
| `keyboard/Editor.kt` | Regras do campo a partir de inputType e imeOptions |
| `keyboard/TextRules.kt` | Maiúsculas automáticas, ponto com dois espaços, palavras, repetição do apagar |
| `keyboard/Dictionary.kt` | Lista de palavras compacta, procura sem acentos e por prefixo |
| `keyboard/Suggest.kt` | Sugestões, correcção e palavra seguinte |
| `keyboard/UserWords.kt` | Palavras aprendidas e pares, com limites e gravação em texto |
| `keyboard/KeyboardStore.kt` | Dados partilhados: lista, palavras aprendidas, emojis recentes, histórico |
| `keyboard/KeyboardPrefs.kt` | Definições lidas da app e cores (NOTHING, Material You, temas) |
| `keyboard/Panels.kt`, `keyboard/Emoji.kt` | Painéis de emojis e da área de transferência |
| `modules/ponto/keyboard.ts` | Tipos, definições por defeito e envio para o Android |
| `launcher/apps/ponto/keyboardSettings.tsx` | Ecrã de definições do teclado |

## Verificação

- `scripts/kotlin/check-keyboard.sh` compila as partes sem Android (disposições, toque, regras do campo, maiúsculas, lista, sugestões, correcção, aprendizagem) e corre 88 verificações na JVM. Variável `KOTLINC` com o caminho do compilador Kotlin.
- `__tests__/teclado.test.ts` verifica as definições enviadas ao Android, a lista de palavras e a licença, a ausência de rede e de registo no código do teclado e o texto sem travessões.
- No telefone falta confirmar: velocidade de abertura, toque e balões, voz, área de transferência, painel de emojis, modo de uma mão e TalkBack.

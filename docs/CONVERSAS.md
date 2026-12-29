# Conversas: desenho, segurança e estado

Versão da app: 1.2.0 (apps/chat). Este documento explica o que as Conversas fazem, como protegem as mensagens, o que o servidor ainda vê e o que falta aplicar no servidor.

## 1. Resumo

As Conversas passam a ter:

* sigilo futuro nas conversas a dois (acordo inicial ao estilo X3DH e catraca dupla) e chaves de remetente nos grupos, com reserva automática para o esquema anterior;
* anexos (fotografias, vídeos, notas de voz, ficheiros) cifrados no telefone aos blocos, que sobem já cifrados para o Neon Object Storage;
* estados de 24 horas cifrados para o público escolhido;
* autocolantes feitos no telefone, incluindo autocolantes de pontos animados gerados a partir de texto;
* reacções com qualquer emoji, respostas com citação, menções, editar até 15 minutos, apagar para todos, fixar, reencaminhar com limite, sondagens, efeitos discretos, mensagens agendadas, confirmações de leitura e "a escrever" com opções de privacidade;
* Cofre de conversas escondidas aberto com a impressão digital, mensagens para ver uma vez, ecrã protegido por conversa e teclado incógnito;
* três funcionalidades que não existem nos outros mensageiros (secção 4).

Tudo o que não é texto (reacções, votos, edições, widgets) viaja dentro da mensagem cifrada. Para o servidor, uma reacção é igual a uma mensagem: não sabe que tipo de acção é.

## 2. Estudo dos outros mensageiros

### Signal

* Acordo inicial X3DH: DH1 = DH(IKa, SPKb), DH2 = DH(EKa, IKb), DH3 = DH(EKa, SPKb) e DH4 = DH(EKa, OPKb) quando há pré-chave de uso único; SK = HKDF(0xFF x 32 || DH1 || DH2 || DH3 || DH4), com AD = IKa || IKb. A pré-chave assinada é assinada com XEdDSA e as de uso único são apagadas pelo servidor depois de entregues. Fonte: [X3DH](https://signal.org/docs/specifications/x3dh/).
* PQXDH acrescenta um encapsulamento pós-quântico (ML-KEM) ao X3DH. Fonte: [PQXDH](https://signal.org/docs/specifications/pqxdh/), [anúncio](https://signal.org/blog/pqxdh/).
* Catraca dupla: KDF_RK com HKDF (a raiz como sal), KDF_CK com HMAC e as constantes 0x01 (chave da mensagem) e 0x02 (cadeia seguinte); chaves saltadas guardadas com um limite (MAX_SKIP, por exemplo 1000) e apagadas depois de usadas ou passado algum tempo; o cabeçalho entra nos dados associados. Fonte: [Double Ratchet](https://signal.org/docs/specifications/doubleratchet/).
* Remetente selado: o envelope esconde quem envia; o servidor continua a saber a quem entrega, o endereço IP e a hora. Fonte: [Sealed sender](https://signal.org/blog/sealed-sender/).

### WhatsApp

* Usa o protocolo Signal nas conversas a dois e chaves de remetente nos grupos (cadeia por remetente, assinatura por remetente, distribuição pelas sessões a dois); anexos cifrados com uma chave aleatória por anexo, enviados para um armazenamento de blobs, com a chave e o resumo dentro da mensagem cifrada; vários aparelhos com uma identidade por aparelho. Fontes: [Security Whitepaper](https://www.whatsapp.com/security/WhatsApp-Security-Whitepaper.pdf) (o servidor recusou a leitura automática; cópias públicas: [edição de 2016](https://s3.documentcloud.org/documents/2786495/WhatsApp-Security-Whitepaper-April-4-2016.pdf)), [Key Transparency](https://www.whatsapp.com/security/WhatsApp-Key-Transparency-Whitepaper.pdf).

### Telegram

* As conversas "na nuvem" não são cifradas ponta a ponta (cifra entre cliente e servidor). As conversas secretas usam DH, mudam de chave a cada 100 mensagens ou a cada semana e ficam presas a um aparelho. Fontes: [Secret chats](https://core.telegram.org/api/end-to-end), [MTProto](https://core.telegram.org/mtproto), [FAQ técnica](https://core.telegram.org/techfaq).
* Autocolantes animados em formato vectorial leve. Fonte: [Animated stickers](https://telegram.org/blog/animated-stickers).

### iMessage

* Editar até 15 minutos, no máximo 5 vezes, com o histórico visível a quem recebe; anular o envio até 2 minutos. Fonte: [MacRumors, iOS 16](https://www.macrumors.com/2022/07/27/ios-16-beta-4-messages-changes/).
* Verificação da chave do contacto com códigos curtos comparados entre as pessoas e um registo público de chaves (Key Transparency). Fonte: [Contact Key Verification](https://security.apple.com/blog/imessage-contact-key-verification/).

### Viber

* Conversas escondidas por PIN, conversas secretas com temporizador, bloqueio de capturas no Android, imagens desfocadas até abrir, controlo do "visto" e das confirmações de leitura. Fontes: [Privacidade no Viber](https://www.viber.com/en/blog/2018-10-14/new-privacy-features-on-viber-for-everyone/), [Segurança](https://viber.com/en/security/).

### Cifra de ficheiros por blocos

* Como a libsodium secretstream: cada bloco autenticado, com contador e marca de fim, para detectar troca, repetição, remoção e corte. Fonte: [secretstream](https://doc.libsodium.org/secret-key_cryptography/secretstream).

### Armazenamento

* Neon Object Storage, compatível com S3, endereços assinados emitidos por uma Neon Function. Fontes: [Presigned uploads](https://neon.com/functions/templates/presigned-uploads), [Object Storage](https://neon.com/docs/storage/overview).

### O que falta em todos

1. Nenhum resume uma conversa longa no próprio telefone sem mandar as mensagens para um servidor.
2. Nenhum guarda uma mensagem para ser enviada quando a outra pessoa estiver perto, ou activa, sem que o servidor saiba que existe.
3. Nenhum muda sozinho para uma ligação local cifrada quando a internet cai a meio de uma conversa.
4. Nenhum tem widgets vivos dentro da conversa (lista partilhada, temporizador partilhado) sincronizados ponta a ponta.
5. Nenhum gera autocolantes animados de matriz de pontos a partir de texto, no telefone.

## 3. Interface (UX)

* Lista calma ao estilo NOTHING: filtros Todas, Por ler, Grupos e Cofre; estados no topo com anéis de pontos (acesos = por ver); pré-visualização tirada da cópia local decifrada (o servidor não tem o texto); deslizar para a direita fixa, para a esquerda silencia ou guarda no Cofre; toque longo para arquivar, esconder, bloquear e sair. As acções de deslizar também estão disponíveis aos leitores de ecrã.
* Pesquisa local sem acentos, com frases entre aspas e filtros (fotografias, vídeos, ficheiros, ligações, voz). Nunca vai ao servidor.
* Conversa: deslizar uma mensagem para a direita responde; toque longo abre reacções rápidas, qualquer emoji, responder, editar, fixar, reencaminhar, apagar; barra da mensagem fixada no topo; widgets partilhados em pastilhas; "a escrever" no subtítulo; resumo oferecido quando há 15 ou mais mensagens por ler num grupo.
* Compositor: botão Mais com fotografias, câmara, vídeo, ficheiro, ver uma vez, autocolante, sondagem, lista partilhada, temporizador partilhado, agendar e efeito; microfone com tocar sem soltar, deslizar para a esquerda para cancelar e para cima para trancar.
* Introdução num só ecrã que explica a cifra; definições completas; galeria por conversa; perfil do contacto; tema por conversa a partir dos temas NOTHING.
* Movimento reduzido: os efeitos não aparecem e as animações dos autocolantes param no último fotograma.

## 4. O que é novo

1. **Resumo do FDAIE**: em grupos com muitas mensagens por ler, o modelo local (llama.rn) resume no telefone. Conversas longas são partidas em pedaços e os resumos parciais juntos (resumo.ts). Nada sai do aparelho.
2. **Mensagem para depois**: fica cifrada no telefone até uma condição se cumprir: uma hora, a outra pessoa estar activa (leu esta conversa há menos de 2 minutos) ou os dois telefones estarem ligados em Perto de mim. Só então é cifrada e enviada (agenda.ts). O servidor não sabe que existia.
3. **Conversa Perto**: sem internet e com a outra pessoa ligada em Perto de mim, a conversa propõe continuar por lá, cifrado e sem custo (anexos.ts, nextLink).
4. **Widgets partilhados**: lista partilhada e temporizador partilhado (por exemplo um jejum a dois) como operações cifradas, que todos os telefones juntam com relógios de Lamport e chegam ao mesmo estado seja qual for a ordem (partilhados.ts).
5. **Autocolantes de pontos**: texto desenhado numa matriz 5 por 7, parado ou animado (acender, piscar, onda, rolar), cada fotograma uma grelha de bits (stickers.ts).

## 5. Desenho de segurança

### Esquemas de cifra

| Prefixo | Uso | Sigilo futuro | Ficheiro |
| --- | --- | --- | --- |
| e2e2 | conversa a dois quando a outra pessoa publicou pré-chaves | sim (catraca dupla) | ratchet.ts |
| e2g1 | grupo quando todos publicaram pré-chaves | para trás em cada cadeia; rotação quando alguém sai | senderkeys.ts |
| e2e1 | reserva (versões antigas, servidor sem a migração 008, estados) | não | crypto.ts |

A escolha é automática (sessoes.ts). Quem ainda tem uma versão antiga continua a receber e2e1.

### Primitivas (TweetNaCl, sem bibliotecas novas)

* X25519 por nacl.scalarMult (recusa resultados nulos de pontos de ordem baixa);
* HMAC-SHA-512 e HKDF-SHA-512 sobre nacl.hash (kdf.ts), testados com os vectores do RFC 4231 e contra o crypto do Node;
* XSalsa20 e Poly1305 (nacl.secretbox) com chave e nonce derivados de cada chave de mensagem por HKDF, com SHA-512(AD || cabeçalho) na derivação (o cabeçalho fica autenticado);
* Ed25519 (nacl.sign) para assinar a pré-chave assinada e as mensagens de grupo.

### Acordo inicial

Igual ao X3DH (secção 2), com HKDF-SHA-512 e a informação "NOTHING-Conversas-X3DH". A chave de identidade é a chave X25519 que já estava em device_keys e que cada telefone fixa no primeiro uso (crypto.ts). A tabela da TweetNaCl não tem XEdDSA, por isso a pré-chave assinada é assinada com uma chave Ed25519 derivada por HKDF da chave privada de identidade. A segurança assenta na chave de identidade fixada: sem a chave privada de IKb, ninguém calcula DH2. Antes de usar um pacote, a app confere que a chave de identidade do pacote é a fixada; se não for, pára e pede confirmação (KeyMismatch).

### Catraca dupla

KDF_RK, KDF_CK, inicialização de Alice e Bob e tratamento das chaves saltadas como na especificação da Signal. Limites: 1000 chaves saltadas por passo, 2000 guardadas no total, apagadas passados 30 dias. Uma falha de decifra não altera o estado. Corridas (as duas pessoas começam ao mesmo tempo) ficam resolvidas com até 3 sessões por contacto: a que decifra passa para a frente.

### Grupos

Cada membro tem uma cadeia própria por grupo e um par Ed25519. A cadeia é distribuída cifrada com nacl.box entre chaves de identidade, dentro da própria mensagem, só para quem ainda não a tem (e de 100 em 100 mensagens para todos). Rotação quando alguém sai, a cada 1000 mensagens ou 7 dias.

### Cópia local cifrada

Com a catraca, cada mensagem só pode ser decifrada uma vez. O texto decifrado, as sessões e as pré-chaves privadas ficam no telefone, cifrados com uma chave local de 32 bytes guardada no cofre do NOTHING (Android Keystore). As mensagens temporárias expiradas e as apagadas para todos saem também da cópia local. Sem cofre (pré-visualização web ou versão antiga), os dados ficam sem cifra local e as Definições avisam.

### O que o servidor vê

| Vê | Não vê |
| --- | --- |
| quem fala com quem (membros das conversas) | o texto, os anexos, as reacções, os votos, as edições |
| a hora e o tamanho aproximado de cada mensagem (preenchido a múltiplos de 64 bytes) | o tipo de mensagem (reacção, voto, autocolante, widget) |
| as chaves públicas e as pré-chaves públicas | as chaves privadas |
| o tamanho cifrado dos anexos e a conversa a que pertencem | se um anexo é fotografia, vídeo ou ficheiro, e a chave |
| quem publicou um estado, para quem, quando, e quem o viu (se ambos permitirem) | o conteúdo do estado |
| quem está a escrever, durante 6 segundos | as mensagens agendadas (ficam no telefone até serem enviadas) |

**Remetente selado**: não foi feito. O Data API do Neon autentica cada pedido com o JWT e a RLS precisa de saber quem envia para confirmar que é membro da conversa. Esconder o remetente exigiria uma função de entrega própria, com fichas de entrega derivadas da chave de perfil, como na Signal. O que foi feito para reduzir metadados: o tipo de mensagem e as acções vão dentro da cifra; os anexos usam chaves de objecto aleatórias; o preenchimento esconde o tamanho exacto.

**Pós-quântico**: a TweetNaCl não tem ML-KEM. Fica para uma versão futura (PQXDH).

## 6. Anexos e armazenamento

1. O telefone cifra o ficheiro aos blocos de 64 KiB para um ficheiro temporário (mediaCripto.ts, media.ts). Formato: "NCM1", prefixo aleatório de 16 bytes, blocos; nonce de cada bloco = prefixo, contador e marca de último.
2. Pede à função chatmedia um endereço assinado (PUT, 5 minutos). A função chama media_authorize_upload no Data API com o JWT da pessoa: membro da conversa, tamanho até 110 MB, 300 envios por hora; a chave do objecto é gerada pelo servidor.
3. Sobe com progresso e cancelamento; a função confere o tamanho real (HEAD) e marca o objecto como pronto.
4. A chave aleatória do anexo segue dentro da mensagem cifrada.
5. Para ler, a função confirma media_authorize_read e devolve um endereço assinado (GET, 1 hora). O telefone descarrega e decifra aos blocos; um bloco alterado, trocado ou cortado faz falhar.

Fila guardada no telefone: espera, a cifrar, a enviar, enviado; sem rede espera; falhas passageiras repetem com espera crescente até 5 vezes; cancelar a qualquer momento. Qualidade optimizada ou original; transferência automática por tipo (sempre, só Wi-Fi, nunca). Os objectos expiram no servidor passados 45 dias (media_expired devolve as chaves a apagar).

Miniaturas: a app usa a miniatura nativa quando a versão instalada a tiver (Ponto.imageThumbnail, ver secção 9); sem ela, mostra o tamanho e descarrega ao tocar.

## 7. Estados

Fotografia, vídeo (até 30 s) ou texto com fundo e letra de pontos. Cifrados com o envelope e2e1 para até 63 pessoas (contactos, próximos ou escolhidas, com exclusões). Respostas vão para a conversa privada. Silenciar por contacto. Lista de quem viu opcional dos dois lados.

## 8. Notificações sem serviços Google

O NOTHING é o ecrã inicial, por isso está quase sempre à frente. Enquanto está, o vigia de notificacoes.ts consulta a caixa de entrada (ou recebe o sinal do Realtime) e mostra um aviso local. O aviso nunca tem o texto; com o telefone bloqueado ou numa conversa do Cofre, nem o nome. Em segundo plano, o Android pára o JavaScript; a opção "Receber em segundo plano" fica guardada e liga-se quando existir o serviço em primeiro plano (secção 9), com aviso do gasto de bateria.

## 9. O que precisa da aprovação do Rui

### Migrações (escritas, NÃO aplicadas)

Ordem: 006_e2e_telefone.sql, depois 008_conversas_sigilo.sql, depois 009_conversas_media_estados.sql (a 007 é de diagnóstico e independente). Depois de cada uma: Consola, Data API, Refresh schema cache.

* 008: prekey_bundles, one_time_prekeys, publish_prekeys, prekey_count, claim_prekey_bundle (com limite de 30 por hora), has_prekeys, e um gatilho que apaga as pré-chaves quando a chave de identidade muda.
* 009: media_objects e as funções de autorização dos anexos; statuses, status_audience, status_views e as funções dos estados; "a escrever" (chat_private.typing); leitura privada (chat_private.seen e mark_seen) e a caixa de entrada actualizada.

A app detecta cada migração (backend.ts, serverCaps) e só liga o que o servidor já tem.

### Função (escrita, NÃO publicada)

db/neon/functions/chatmedia/index.mjs. Empacotar com esbuild (dependências @aws-sdk/client-s3 e @aws-sdk/s3-request-presigner), declarar o balde privado em neon.ts (`buckets: { conversas: { access: 'private' } }`), definir DATA_API_URL e publicar com `neon functions deploy chatmedia`. O Object Storage existe nas regiões aws-us-east-2, aws-us-east-1, aws-eu-central-1 e aws-ap-southeast-1; o projecto FDAIE está em eu-central-1.

Linha a juntar a .env.example (ficheiro partilhado, não alterado):

```
EXPO_PUBLIC_NEON_CHATMEDIA_URL=
```

Sem ela, a app usa o endereço do chatrt com "-chatmedia" no lugar de "-chatrt".

### Linhas nativas e ficheiros partilhados (não alterados)

* Microfone para as notas de voz: o AndroidManifest tem `RECORD_AUDIO` com `tools:node="remove"`. Tirar essa linha (ou mudar o plugin expo-audio em app.json para pedir o microfone, com o texto "O NOTHING usa o microfone para gravar notas de voz nas Conversas. A gravação é cifrada no telefone."). Sem isso, a app explica que não tem acesso.
* Miniaturas: função opcional no módulo Ponto (Kotlin), por exemplo `AsyncFunction("imageThumbnail") { uri: String, maxSide: Int, quality: Int -> ... }` que lê a imagem com `BitmapFactory` (inSampleSize), reduz com `Bitmap.createScaledBitmap`, comprime em JPEG e devolve Base64. A app já a usa se existir (media.ts, nativeThumbnail).
* Teclado incógnito exacto: o React Native não deixa pôr `IME_FLAG_NO_PERSONALIZED_LEARNING`. A app usa `autoCorrect={false}` (o teclado NOTHING não aprende nesses campos, ver Editor.kt). Para todos os teclados, seria preciso juntar a bandeira em `imeOptions` num componente nativo de texto.
* Receber em segundo plano: serviço em primeiro plano (FOREGROUND_SERVICE_DATA_SYNC) que mantém a ligação ao Realtime e mostra avisos locais; ou o pacote `expo-background-task` (instalar com `npx expo install expo-background-task`) para consultas periódicas quando o sistema deixar.
* Avisos com a app à frente: expo-notifications só aceita um tratador global. A app Saúde (Jejum) define um que só mostra os seus; as Conversas definem um que mostra os dois. O ideal é passar o tratador para packages/services, partilhado.
* Abrir a conversa ao tocar no aviso: os avisos levam `data: { module: 'chat', screen: 'conversation', id }`; falta o launcher abrir esse ecrã ao receber a resposta da notificação.

## 10. Testes

Lógica pura com testes em __tests__/conversas-*.test.ts:

* conversas-ratchet: HMAC e HKDF (RFC 4231, Node), KDF_RK e KDF_CK, X3DH com vector calculado à parte, ponto de ordem baixa, assinatura trocada, conversa com mudanças de direcção, fora de ordem, repetição, limite de chaves saltadas, alteração do cabeçalho, sigilo futuro, início simultâneo, mudança de identidade, rotação das pré-chaves;
* conversas-grupos: distribuição, fora de ordem, assinatura, chave de identidade esperada, conversa e remetente errados, limite, rotação quando alguém sai;
* conversas-media: blocos (tamanhos de fronteira, chave errada, alterado, cortado, trocado, repetido), cifra aos pedaços, fila, forma de onda, gestos da gravação, Conversa Perto;
* conversas-conteudo: validação, reacções, edições (janela e limite), apagar, fixar, sondagens, ordem de chegada, reencaminhar, menções, emojis;
* conversas-estados, conversas-autocolantes, conversas-agenda, conversas-pesquisa (pesquisa, widgets partilhados, resumo com modelo simulado), conversas-definicoes (Cofre, filtros, notificações, PBKDF2 contra o Node, cópia de segurança);
* conversas-sessoes: integração com o servidor simulado (e2e2 nos dois sentidos, cópia local, chave trocada, e2g1, reserva e2e1).

## 11. Limites

* Um aparelho por conta (dispositivos ligados está desenhado nas Definições, não activo).
* Sem remetente selado e sem pós-quântico (secção 5).
* A verificação continua a ser o número de segurança comparado ao vivo; não há registo público de chaves.
* Estados limitados a 63 pessoas (o envelope e2e1 aceita 64 destinatários).
* As mensagens que este telefone enviou com a catraca não podem ser lidas noutro telefone nem depois de reinstalar sem cópia de segurança.
* A cópia de segurança usa PBKDF2-HMAC-SHA-512 com 120 000 iterações em JavaScript (alguns segundos); não inclui as chaves de cifra, por isso os contactos vêem a chave mudar depois de repor.
* Remoção de fundo nos autocolantes: não há método local; o recorte é por forma.
* O efeito "Eco" e o efeito "Brilho" usam a mesma animação de pontos nesta versão.

# Ecossistema FDAIE

Versão 0.1, 29/12/2026. Define como as peças do projecto NOTHING passam a funcionar como um só ecossistema, de que aparelhos é feito, como se reconhecem sem conta na nuvem, como sincronizam com cifra ponta a ponta, como o trabalho passa de um aparelho para outro e como o agente FDAIE usa o aparelho mais forte que estiver perto. Cada secção separa o que **já existe no repositório** do que é **plano**. Números marcados como meta são objectivos a medir, não medições.

## 1. Em poucas linhas

O FDAIE é o conjunto dos aparelhos de uma pessoa (telefone, relógio, tablet, computador) a trabalhar como um só: os mesmos dados, o mesmo agente, os mesmos widgets e o mesmo tema, sem conta numa empresa, sem publicidade e com os dados cifrados de ponta a ponta sempre que saem de um aparelho.

Princípios:

1. **Sem conta obrigatória.** Os aparelhos reconhecem-se por chaves criadas neles e emparelham-se por QR. Uma conta na nuvem nunca é condição para usar nada.
2. **Local primeiro.** Cada aparelho tem a sua cópia completa e funciona sem rede. A rede só serve para sincronizar.
3. **Cifra ponta a ponta.** O que passa por um servidor vai cifrado com chaves que só os aparelhos da pessoa têm. O servidor vê tamanhos e horas, nunca conteúdo.
4. **O agente pensa onde há força, age onde estão os dados.** Um modelo grande pode correr no computador da pessoa; as acções correm sempre no aparelho dono dos dados, com as regras de hoje (docs/AGENTE.md).
5. **Tudo o que se aprende vê-se e apaga-se**, em cada aparelho.
6. **Contratos públicos.** Ferramentas, métricas, widgets e o formato dos widgets gerados são contratos estáveis, para as apps NOTHING e, mais tarde, para terceiros.

## 2. Estado hoje

| Peça | Construído (no repositório a 29/12/2026) | Planeado |
|---|---|---|
| Launcher NOTHING | Ecrã inicial agêntico: barra FDAIE, acções seguintes, cartões dos agentes, anel de pontos, temas, registo de widgets (`launcher/home/widgetRegistry.ts`) | Ecrã inicial do FDAIE OS (docs/os/FDAIE-OS.md) |
| Apps NOTHING | 24 apps em `apps/<nome>`, cada uma com versão própria e compilável como APK autónomo (docs/ARQUITECTURA.md) | Publicação nas lojas; apps de sistema no FDAIE OS |
| NOTHING Watch | App Wear OS em `watch/` (jejum, água, passos, música, mosaicos), ligada ao telefone pela Data Layer do Google (docs/RELOGIO.md) | Ligação pelo círculo FDAIE (secção 4), para deixar de depender dos serviços Google |
| Agente FDAIE | Registo de ferramentas com níveis de risco, motor ReAct e planeador por regras, regras de segurança numa função pura, marca de conteúdo de fora, agentes automáticos, registo (docs/AGENTE.md) | Agente distribuído (secção 7) |
| Modelos locais | llama.cpp com llama.rn, Qwen 2.5 de 0,5B a 3B no telefone, `structured()` com esquema JSON estrito (`packages/core/llm.ts`, docs/RUNTIMES-IA.md) | Modelos maiores no computador da pessoa, por delegação |
| Camada de dados | Registo de métricas, modelos estatísticos, leituras, auto-análise (docs/DADOS.md) | Métricas sincronizadas entre aparelhos |
| Conversas | Cifra ponta a ponta com X25519, Ed25519, HKDF e Double Ratchet (tweetnacl) em `apps/chat`, com servidor no Neon. Em trabalho por outra sessão | Mesma identidade de aparelho do círculo, se a análise de segurança o permitir |
| Sincronização | Opcional e desligada por omissão: linhas no Neon protegidas por RLS, a mais recente ganha (`packages/services/sync.ts`). **Não é cifrada de ponta a ponta** | Sincronização local primeiro com cifra ponta a ponta e servidor cego (secção 5) |
| Ecrã por pedido | Novo: widgets e painéis gerados a partir de um pedido, com os dados e as acções do telefone (docs/ecossistema/ECRA-POR-PEDIDO.md) | Os mesmos widgets no relógio, tablet e computador |
| FDAIE OS | Plano técnico e esqueleto em `os/` (docs/os/FDAIE-OS.md) | ROM baseada em LineageOS, telefone, depois tablet, depois computador |

## 3. Aparelhos e papéis

| Aparelho | Papel no FDAIE | Hoje | Plano |
|---|---|---|---|
| Telefone | Centro: dados principais, agente, ecrã inicial | Launcher e apps | Âncora do círculo |
| Relógio | Olhar e tocar: jejum, água, temporizador, música, próximo evento, confirmações rápidas | Wear OS pela Data Layer | Membro do círculo; mostra widgets gerados simples (número, anel, botão) |
| Tablet | Ecrã grande do mesmo launcher | O launcher corre, sem disposição própria | Disposições de ecrã grande e painéis por pedido lado a lado |
| Computador | Força de cálculo e ecrã de trabalho | Nada | **FDAIE Estação**: app de computador com o motor de modelos, a caixa de entrada do círculo e os painéis |

Para a FDAIE Estação a recomendação é Tauri com react-native-web: o repositório já usa react-native-web, a lógica pura de `packages/core` e `packages/services` corre sem mudanças, o pacote fica pequeno e o motor de modelos (llama.cpp, já usado no telefone) corre como processo local. A alternativa é React Native para Windows e macOS; decide-se no início da Fase 3 com um protótipo de cada.

## 4. Identidade e emparelhamento sem conta

### 4.1 Chaves de cada aparelho

Cada aparelho cria, na primeira vez, dois pares de chaves que nunca saem dele:

- **Identidade (Ed25519):** assina o que o aparelho publica (certificados, operações de sincronização, pedidos ao agente).
- **Acordo (X25519):** combina segredos com outros aparelhos.

A chave privada fica cifrada com uma chave do Android Keystore (no relógio, o mesmo; no computador, o cofre do sistema). O identificador do aparelho é o resumo SHA-256 da chave de identidade, cortado a 16 bytes.

### 4.2 O círculo

O **círculo** é o conjunto dos aparelhos de uma pessoa. Tem:

- a lista dos aparelhos, cada um com a sua chave de identidade, nome e papel, assinada por um aparelho que já pertence ao círculo;
- uma **chave do círculo** simétrica de 256 bits, que cifra os dados sincronizados e muda (rotação) sempre que um aparelho sai;
- um número de época, que sobe a cada rotação.

### 4.3 Emparelhar por QR

1. O aparelho que já está no círculo (A) mostra um QR com: versão, identificador e chave de identidade de A, uma chave X25519 de uso único, o endereço na rede local (quando há) e um segredo de uso único de 128 bits. O QR vale 2 minutos.
2. O aparelho novo (B) lê o QR, cria a sua chave de uso único e liga-se a A pela rede local (ou pelo servidor cego, quando não estão na mesma rede).
3. Os dois combinam as chaves de uso único (X25519) e o segredo do QR com HKDF-SHA256 e obtêm a chave da sessão de emparelhamento. Quem não leu o QR não consegue esta chave.
4. Os dois ecrãs mostram 6 algarismos derivados da sessão. A pessoa confirma que são iguais (protege contra um QR trocado ou fotografado por outra pessoa).
5. A envia a B, já cifrados: a lista assinada do círculo, a chave do círculo e a época. B envia a sua chave de identidade, nome e papel; A assina a entrada de B e publica a lista nova.

O relógio, de ecrã pequeno, faz o contrário: mostra o QR e o telefone lê-o.

### 4.4 Retirar um aparelho e recuperar

- **Retirar:** qualquer aparelho do círculo retira outro (por exemplo um telefone perdido). A chave do círculo roda; o aparelho retirado deixa de receber dados novos. O que já tinha continua nele: não há forma honesta de apagar à distância um aparelho que não volta a ligar-se.
- **Recuperar sem conta:** se a pessoa perder todos os aparelhos, perde os dados, salvo se tiver uma **cópia de recuperação**: um ficheiro cifrado com uma chave derivada de uma frase dela (Argon2id), guardado onde ela quiser. O FDAIE lembra de a fazer, nunca a envia para lado nenhum.

## 5. Sincronização local primeiro, cifrada de ponta a ponta

### 5.1 Modelo de dados

Cada loja (tarefas, notas, água, jejum, treinos, biblioteca de widgets, temas, definições) é um **conjunto de elementos com a escrita mais recente a ganhar (LWW-element-set), campo a campo**, com relógio lógico híbrido (HLC):

```ts
type Operacao = {
  loja: string;          // 'tarefas'
  id: string;            // id do elemento
  campo: string | null;  // null: o elemento inteiro (criar ou apagar)
  valor: unknown;        // null com apagado: true é a marca de apagado
  apagado?: true;
  hlc: string;           // tempo físico + contador, ordenável como texto
  aparelho: string;      // desempata quando o hlc é igual
};
```

Regra de junção: para cada (loja, id, campo) fica a operação com o maior (hlc, aparelho). É comutativa, associativa e idempotente, por isso todos os aparelhos convergem, pela ordem que for. É a mesma ideia da sincronização de hoje (`decideMerge` em `packages/core/schema.ts`, a mais recente ganha), mas por campo e sem depender do relógio do servidor.

As marcas de apagado ficam até todos os aparelhos do círculo confirmarem que as viram (vector de versões por aparelho) e saem depois.

O texto das notas é a excepção: duas pessoas, ou dois aparelhos, a escrever no mesmo parágrafo perdem texto com LWW. Na Fase 2 a nota fica LWW por nota com conflito visível (as duas versões guardadas, a pessoa escolhe). Numa fase seguinte, um CRDT de texto ao estilo Automerge, só para notas.

### 5.2 Transporte

| Caminho | Quando | Como |
|---|---|---|
| Rede local | Aparelhos na mesma rede Wi-Fi | Descoberta por mDNS (`_fdaie._tcp`), canal Noise IK com as chaves X25519 do círculo: os dois lados autenticam-se sem certificados |
| Servidor cego | Aparelhos longe um do outro | Caixa de correio por aparelho: envelopes cifrados com a chave do círculo (XChaCha20-Poly1305), assinados pelo aparelho de origem (Ed25519), guardados até 30 dias |
| Relógio | Relógio perto do telefone | Bluetooth; na Fase 1 ainda pela Data Layer, com o conteúdo já cifrado pelo círculo |

O servidor cego pode correr no projecto Neon que já existe (uma tabela de envelopes e uma função para depositar e levantar) ou num Worker. Vê: identificadores pseudónimos dos aparelhos, tamanhos (arredondados a 1, 4, 16 ou 64 KB), horas e endereços de rede. Não vê: conteúdo, nomes das lojas, quantos elementos mudaram.

### 5.3 Passagem da sincronização de hoje

A sincronização com o Neon de hoje fica como está para quem a ligou. Quando a nova estiver pronta para uma área, a área passa para o círculo e as linhas antigas no Neon apagam-se com confirmação da pessoa. Nada muda sem ela pedir.

## 6. Continuidade

Começar num aparelho e continuar noutro.

- Cada app que aceita continuidade publica, ao mudar de ecrã, um **estado de continuidade**: módulo, ecrã, parâmetros e posição (página do PDF, segundo da música, artigo aberto, rota no mapa). A navegação de hoje já guarda módulo, ecrã e parâmetros em formato serializável (`packages/core/navState.ts`).
- O estado vai cifrado para o círculo, vale 10 minutos e não fica no histórico.
- Os outros aparelhos mostram um cartão discreto: "Continuar: PDF, página 14, do telefone". Tocar abre o mesmo ecrã no mesmo sítio.
- No relógio, a continuidade é de acompanhar: temporizador em curso, jejum, música a tocar, próximo passo da rota.
- Cada app escolhe o que publica; a pessoa desliga a continuidade por app.

Hoje: o relógio já segue o jejum, a água e a música do telefone pela Data Layer. O resto é plano.

## 7. O agente no aparelho mais forte

### 7.1 Ideia

O telefone decide e age; quando há um computador do círculo na mesma rede, o raciocínio pesado (modelos de 7B ou mais, textos longos, PDF inteiros, imagens) corre lá.

### 7.2 Como

1. Cada aparelho anuncia ao círculo as suas capacidades: memória, modelos instalados, tokens por segundo medidos no próprio aparelho, se está a carregar, bateria.
2. Para cada pedido ao modelo, o telefone escolhe onde correr: o aparelho com mais tokens por segundo cujo modelo cabe no contexto do pedido, com bateria acima de 30% ou a carregar, penalizado pela latência medida. Pedidos curtos e com esquema (decisões de passo do agente, planos de widgets) ficam no telefone, porque a ida e volta custa mais do que a geração.
3. O pedido vai pelo canal Noise: mensagens, esquema JSON e limite de texto. É o mesmo contrato de `structured()` e `chat()` em `packages/core/llm.ts` e de `StepModel` em `packages/services/agente/runtime.ts`, por isso a delegação entra no motor sem mudar as regras.
4. **As ferramentas correm sempre no telefone**, dono dos dados, com `policy.ts`: leitura corre, escrita com Desfazer, externo com confirmação, conteúdo de fora marcado. O computador só pensa.
5. Se o computador desaparece a meio, o passo repete no telefone, ou por regras. A pessoa vê "Corri no telefone" em vez de um erro.

### 7.3 No computador

O motor é llama.cpp (o mesmo do telefone), ligado só ao canal do círculo: nenhuma porta aberta na rede. O registo do que foi pedido fica no telefone, em O que aprendi, como hoje.

## 8. Privacidade

### 8.1 Onde fica cada coisa

| Dados | Onde | Sai do aparelho? |
|---|---|---|
| Métricas, tarefas, notas, saúde, biblioteca de widgets | Cada aparelho do círculo | Só cifrados para o círculo |
| Chaves privadas | Cofre do aparelho | Nunca |
| Chave do círculo | Aparelhos do círculo | Só cifrada, de aparelho para aparelho |
| Pedidos ao modelo | Telefone; computador do círculo quando delegados | Só pelo canal do círculo |
| Mensagens das Conversas | Aparelhos de quem conversa | Cifradas de ponta a ponta (apps/chat) |
| Aprendizagem (pesos das ferramentas, temas de interesse, consultas do Ecrã por pedido) | Aparelho onde aconteceu | Não, na Fase 2; depois, só se a pessoa ligar |
| Registo de erros | Aparelho | Só com autorização (packages/core/telemetry.ts, como hoje) |

### 8.2 Ameaças e respostas

| Ameaça | Resposta |
|---|---|
| Servidor cego comprometido | Só vê envelopes cifrados e assinados; não consegue ler nem forjar operações |
| Telefone perdido | Retirar o aparelho roda a chave do círculo; bloqueio do telefone e chaves no Keystore |
| Alguém na mesma rede Wi-Fi | Canal Noise autenticado pelas chaves do círculo |
| QR fotografado por outra pessoa | Validade de 2 minutos e confirmação dos 6 algarismos nos dois ecrãs |
| Texto de terceiros a dar ordens ao agente | Marca de conteúdo de fora e confirmação no que é externo (policy.ts, taint.ts), igual em qualquer aparelho |
| Mini-app maliciosa | Assinatura, manifesto de permissões e, nas primeiras versões, mini-apps só declarativas (secção 9) |

## 9. Plataforma para programadores

### 9.1 Contratos públicos

| Contrato | Onde | Estado |
|---|---|---|
| Registo de ferramentas: nome estável, parâmetros, risco `read`, `write` ou `external`, `match` | `packages/services/agente/tools.ts`, docs/AGENTE.md | Construído; usado por todas as apps |
| Registo de métricas | `packages/services/dados/metrics.ts`, docs/DADOS.md | Construído |
| Registo de widgets do ecrã inicial | `launcher/home/widgetRegistry.ts` | Construído (em trabalho por outra sessão) |
| Formato dos widgets gerados, versão 1, e código de partilha `FDAIE1` | `packages/services/gerador`, docs/ecossistema/ECRA-POR-PEDIDO.md | Construído |
| Protocolo do círculo (emparelhamento, operações, envelopes) | a criar em `packages/services/circulo` | Plano |

Regras de estabilidade: um nome publicado nunca muda de significado; campos novos são opcionais; uma mudança incompatível sobe a versão (`v` no formato dos widgets, `FDAIE2` no código) e a versão anterior continua a ser lida.

### 9.2 Mini-apps de terceiros

Por fases, da menos à mais arriscada:

1. **Declarativas (Fase 4):** um pacote assinado com especificações de widgets, painéis e receitas feitas só de ferramentas e métricas que já existem. Não corre código. Validado pelo mesmo validador do Ecrã por pedido, por isso não pode ligar escrita como fonte nem saltar confirmações.
2. **Com código (depois):** isoladas num motor JavaScript próprio, sem rede por omissão, com manifesto de permissões (métricas lidas, ferramentas usadas, sites) que a pessoa vê antes de instalar. As ferramentas que registam passam pelo mesmo `policy.ts`.

Assinaturas: chave Ed25519 do programador e, para a NOTHING Store, uma segunda assinatura do FDAIE depois de revisão. A Store já verifica o SHA-256 dos pacotes; passa a verificar também as assinaturas.

## 10. Primeira peça: Ecrã por pedido

Nenhum ecrã inicial deixa hoje a pessoa descrever o que quer ver e receber um widget vivo, montado com os seus próprios dados e acções. O Ecrã por pedido faz isso no telefone, com o modelo local ou sem ele, e é a primeira peça pensada para o ecossistema:

- a especificação é só JSON, sem dados: viaja entre aparelhos pelo círculo e desenha-se no telefone, no tablet, no computador e, num subconjunto, no relógio;
- as acções passam pelo motor do agente, com as mesmas regras em qualquer aparelho;
- o código de partilha leva só a forma do widget; quem recebe valida-a contra o próprio aparelho.

Detalhe em [ECRA-POR-PEDIDO.md](ECRA-POR-PEDIDO.md).

## 11. Roteiro

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| 0. Base (feito, em curso) | Launcher agêntico, 24 apps autónomas, relógio, agente com ferramentas, Conversas cifradas, Ecrã por pedido versão 1 | Testes verdes em cada compilação; Ecrã por pedido a compor os exemplos sem modelo; nenhuma acção externa corre a partir de um widget |
| 1. Identidade e círculo | Chaves por aparelho, emparelhamento por QR (telefone com telefone, telefone com relógio), ecrã Os meus aparelhos, retirar aparelho | Emparelhar dois telefones em menos de 30 segundos (meta); testes com vectores conhecidos de X25519, Ed25519 e HKDF; retirar um aparelho roda a chave e ele deixa de abrir envelopes novos (teste automático) |
| 2. Sincronização local primeiro | HLC e LWW por campo nas lojas principais e na biblioteca de widgets; rede local com Noise; servidor cego; cópia de recuperação | Dois aparelhos sem rede durante 7 dias convergem ao voltar; teste de propriedades com 10 000 operações aleatórias em ordens diferentes dá o mesmo estado; um despejo do servidor não tem texto legível (teste automático) |
| 3. Continuidade e agente distribuído | FDAIE Estação no computador, delegação de modelos, Continuar em, widgets gerados no relógio | Um pedido pesado feito no telefone corre no computador da mesma rede e o resultado chega ao telefone; sem o computador, o mesmo pedido acaba no telefone sem erro; continuar um PDF e a música do telefone no computador |
| 4. Plataforma | Contratos publicados e versionados, mini-apps declarativas assinadas na NOTHING Store | Um widget de terceiros assinado instala-se e corre; uma assinatura inválida é recusada; o validador recusa fontes de escrita e acções internas vindas de mini-apps |
| 5. FDAIE OS | Conforme docs/os/FDAIE-OS.md: ROM, tema do sistema, IA como serviço do sistema | Critérios do próprio plano |

## 12. Limites honestos

- Sem conta, perder todos os aparelhos sem cópia de recuperação é perder os dados.
- O servidor cego esconde o conteúdo, não esconde que há tráfego, de que tamanho e a que horas.
- O relógio continua a depender dos serviços Google enquanto a ligação for pela Data Layer; relógios Huawei e telefones Huawei recentes ficam de fora até lá (docs/RELOGIO.md).
- Os modelos do telefone (0,5B a 3B) planeiam pouco; por isso as regras, os esquemas fechados e a validação de tudo o que o modelo devolve.
- A delegação ao computador só funciona com os dois na mesma rede, na Fase 3.
- Nada nesta versão do documento foi testado entre aparelhos: as Fases 1 a 4 são plano.

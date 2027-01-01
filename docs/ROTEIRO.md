# Roteiro e margem de crescimento do FDAIE OS

Versão de 1 de Janeiro de 2027. Junta o que está planeado nos documentos do projecto num só sítio, por horizonte. Os prazos são estimativas de trabalho, não compromissos. Os custos vêm de docs/os/FDAIE-OS.md e docs/DISTRIBUICAO-LOJAS.md, onde estão as fontes; os marcados como estimativa não vêm de fonte.

## 1. Próximas semanas: fechar o que já está escrito

| N.º | Trabalho | Quem | Porquê | Detalhe |
|---|---|---|---|---|
| 1 | Criar a chave de assinatura própria e os quatro segredos do GitHub | Rui | Actualizações seguras, lojas, verificação de programadores | docs/DISTRIBUICAO.md |
| 2 | Aplicar as migrações 006, 008, 009 (Conversas), 012 (Família), 013 (Academia), 011 (Música) e 007 (diagnóstico), e publicar `chatmedia`, `catalogo` e `academia` | Rui aprova; a aplicação segue os passos no topo de cada ficheiro | Liga a cifra ponta a ponta, os anexos, a Família, os rankings e o relatório diário | docs/ESTADO.md secção 4 |
| 3 | Correr os planos de teste no Samsung (One UI) e no Huawei P40 Pro (EMUI 10) | Rui com o telefone | Confirmar o que só foi verificado em lógica e na web | docs/AUDITORIA.md, docs/APPS-REAIS.md, docs/FAMILIA.md, docs/GAVETA.md, docs/PERSONALIZAR.md |
| 4 | Decidir o nome público (FDAIE ou NOTHING) antes das lojas com revisão | Rui | Risco de marca | docs/DISTRIBUICAO-LOJAS.md |
| 5 | Registo na verificação de programadores do Android e dos 28 pacotes (launcher e 27 apps) | Rui | Obrigatória em 2027 para APK fora da Play Store em telefones certificados | docs/DISTRIBUICAO.md |
| 6 | Publicar a Academia FDAIE 1.0.0 e o NOTHING Watch 1.0.0 | Integração contínua | Ainda sem lançamento | docs/ESTADO.md |
| 7 | Retirar o que já não se usa: `@supabase/supabase-js`, `supabase/`, variáveis antigas do `.env.example`; actualizar docs/APIS.md | Código | Menos peso, menos confusão | docs/ESTADO.md secção 5 |
| 8 | Dividir o repositório em sistema e apps, quando os repositórios existirem | Rui cria; o código muda | Ciclos de lançamento separados | docs/ESTADO.md secção 5 |

## 2. Próximos meses: lojas, qualidade e ecossistema

| Trabalho | Resultado esperado | Detalhe |
|---|---|---|
| Lojas sem custo: APKPure, Uptodown, Huawei AppGallery fora da China, repositório F-Droid próprio | Instalação sem o GitHub, actualizações pela loja | docs/DISTRIBUICAO-LOJAS.md |
| Play Store com `NOTHING_CANAL=play` | Teste fechado com 12 testadores durante 14 dias, depois produção; sem bloqueio por VPN nem Loja própria | docs/DISTRIBUICAO.md |
| Testes de interface no emulador com KVM na integração contínua | Arranque de cada app autónoma e tempo até ao primeiro ecrã em cada pull request | docs/os/FDAIE-OS.md secção 8 |
| Metas de desempenho medidas em cada versão | Arranque a frio até 1,5 s num gama média, voltar ao início até 300 ms, Personalizar até 300 ms | docs/os/FDAIE-OS.md secção 5.4 |
| Sincronização local primeiro com cifra ponta a ponta e servidor cego | O servidor deixa de ver o conteúdo das apps sincronizadas | docs/ecossistema/ECOSSISTEMA.md secção 5 |
| Conversas: receber em segundo plano, abrir a conversa pelo aviso, vários aparelhos por conta | Mensageiro de uso diário | docs/CONVERSAS.md secções 9 e 11 |
| Letra FDAIE no teclado nativo | Identidade igual em todo o lado | docs/PERSONALIZAR.md |
| Mapas 2.0 | App de mapas refeita (trabalho em curso) | apps/mapas |
| iPhone, fase 1 e 2 | Apps em iOS pelo EAS Build; widgets e Live Activities | docs/IPHONE.md |
| Decisões de produto em aberto | Uma só lista de tarefas, menos apps com a mesma forma | docs/REVISAO-APPS.md |

## 3. Longo prazo: FDAIE OS e novos ecrãs

| Fase | Duração (estimativa) | Marco | Detalhe |
|---|---|---|---|
| 0. Launcher e apps estáveis no Android de origem | 0 a 3 meses | 4 semanas sem falha crítica, 99,5% de sessões sem fecho inesperado | docs/os/FDAIE-OS.md secção 7 |
| 1. ROM de teste | 3 a 6 meses | Pixel 8a com LineageOS e o launcher como ecrã inicial privilegiado; tema do sistema escrito pelo launcher; testes em Cuttlefish | docs/os/FDAIE-OS.md |
| 2. Árvore própria e OTA | 6 a 12 meses | Pixel 8a e Nothing Phone (2); servidor OTA; IA do FDAIE como serviço do sistema; beta com 20 a 50 pessoas | docs/os/FDAIE-OS.md |
| 3. Tablet | 12 a 18 meses | Ecrã inicial em dois painéis, janelas livres, teclado e rato | docs/os/FDAIE-OS.md |
| 4. Computador | a partir de 18 meses | Decisão entre o modo de ambiente de trabalho do Android, a via Android e ChromeOS, ou Linux com as apps em versão web; FDAIE Estação como motor de modelos maiores para o telefone | docs/os/FDAIE-OS.md, docs/ecossistema/ECOSSISTEMA.md |
| Hardware próprio | depois da fase 3 | Fabricante contratado; 0,5 a 3 milhões USD antes de produção em volume (estimativa) | docs/os/FDAIE-OS.md secção 9 |

## 4. Margem de crescimento

### Para quem

- Pessoas que querem um telefone Android sem publicidade, com os dados no aparelho e um assistente que age sem enviar a conversa para a nuvem.
- Famílias que querem partilhar localização e limites de ecrã com consentimento de cada membro, em vez de aplicações de vigilância.
- Falantes de português, em particular em Angola: interface escrita em português de Angola, intenções do agente com variantes de Angola, Portugal e Brasil, fontes de notícias angolanas, câmbio com o kwanza, categorias da gaveta com bancos e carteiras angolanos.
- Telefones de gama média e sem serviços Google (Huawei com EMUI), onde o agente corre só no processador.

### Formas de financiar sem vender dados

| Opção | Como respeita a privacidade | Notas |
|---|---|---|
| Patrocínios e doações (por exemplo GitHub Sponsors) | Nada muda na app | Depende da comunidade |
| Serviço opcional de sincronização e cópia de segurança cifradas ponta a ponta | O servidor não lê o conteúdo; a app funciona sem ele | Precisa da sincronização cifrada (secção 2) |
| Versões por medida para empresas, escolas e instituições (apps próprias, marca do cliente, instalação gerida) | Dados no aparelho do cliente ou no servidor do cliente | Aproveita a arquitectura em que cada app compila sozinha |
| Academia FDAIE para equipas (pacotes de conteúdo e rankings privados) | Rankings só com alcunha; banco de perguntas no servidor da equipa | Aproveita a função `academia` |
| Telefones com o FDAIE OS pré-instalado, com parceiros | Sem serviços de publicidade; microG opcional | Depende das fases 1 e 2 do FDAIE OS |
| Apoio pago e integração (por exemplo através da OSAM, titular dos pacotes `com.osam.*`) | Não toca nos dados das pessoas | Serviço, não produto |

Fora de questão: publicidade, venda ou partilha de dados, rastreadores, subscrição obrigatória para funções que correm no telefone.

### Parcerias possíveis

- Fontes abertas já usadas (Internet Archive, Jamendo, Audius, OpenStreetMap, Wikimedia): atribuição correcta e, em produção, servidores próprios ou planos pagos onde os termos o pedem.
- Fabricantes com desbloqueio aberto (Google Pixel, Nothing, Fairphone) para a ROM.
- Instituições de ensino para a Academia e para o Estudo.
- Operadoras e retalhistas locais para telefones com o FDAIE OS.

### Riscos

| Risco | Efeito | Resposta |
|---|---|---|
| Marca "Nothing" | Recusa em lojas com revisão, conflito público | Publicar como FDAIE; os textos estão num só sítio |
| Verificação de programadores da Google em 2027 | APK fora da Play Store bloqueados em telefones certificados | Registo antes do prazo |
| Uma só pessoa a manter | Atrasos e dependência | Documentação em `docs/`, testes, integração contínua |
| Limites das fontes públicas | Serviço degradado com muitas pessoas | Servidores próprios ou planos pagos por fonte |
| React Native como ecrã inicial | Memória e arranque piores do que um launcher nativo | Partes críticas em Kotlin; metas medidas por versão |
| Fabricantes a fechar o desbloqueio | Menos aparelhos para a ROM | Aparelhos com política aberta; hardware próprio a prazo |
| Regras das lojas (VPN, acessibilidade, saúde, lojas dentro de apps) | Recusas | Compilação própria para a Play Store; declarações preparadas |

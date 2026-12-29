# FDAIE OS: plano técnico

Versão 0.1, 29/12/2026. Documento de trabalho para decidir se e como o projecto NOTHING passa de launcher e apps para um sistema operativo próprio. Cada afirmação sobre fabricantes, licenças e plataformas tem a fonte na secção Fontes, com a data de consulta. Valores de custo, tempo e desempenho marcados como estimativa não vêm de fonte: são ordens de grandeza para planear e devem ser confirmados com orçamentos e medições.

## 1. Visão

O FDAIE OS é uma distribuição Android leve, com o launcher NOTHING como ecrã inicial do sistema, as apps NOTHING como apps de origem, a IA local do FDAIE como serviço do sistema e um tema único aplicado à barra de estado, às notificações e às Definições rápidas. A ordem é telefone, depois tablet, depois computador.

Princípios de produto:

- **Liberdade:** sem contas obrigatórias, sem publicidade, dados no aparelho por omissão, tudo o que se aprende é visível e apagável (como já acontece em FDAIE, O que aprendi).
- **Leveza:** cada serviço de sistema tem um orçamento de memória e bateria medido em cada versão.
- **Funcionalidade:** as 22 apps NOTHING cobrem o uso diário sem depender de lojas de terceiros.
- **Escalabilidade:** a mesma base (monorepo em `packages/`) serve telefone, tablet e ecrã grande.

## 2. É possível mudar o sistema operativo de um telefone?

Sim, mas só em aparelhos cujo fabricante deixa desbloquear o carregador de arranque (bootloader). O procedimento padrão do Android é activar Desbloqueio OEM nas Opções de programador e correr `fastboot flashing unlock`; o aparelho apaga os dados e mostra um aviso de software não oficial [F1]. Depois de desbloqueado, pode receber:

- uma **imagem genérica do sistema (GSI)**, que corre em qualquer aparelho Project Treble com Android 9 ou superior e bootloader desbloqueável, sem árvore de aparelho própria [F2];
- uma **ROM compilada para o aparelho** (por exemplo LineageOS), que usa a árvore e o kernel desse modelo e recebe actualizações completas.

Chegar a nível mundial é possível como produto de software (ROM para aparelhos escolhidos) e, mais tarde, com hardware próprio feito por um fabricante contratado. O caminho exige infra-estrutura de compilação dedicada, testes automáticos e uma equipa pequena mas especializada (secções 9 a 12).

### 2.1 Política de desbloqueio por fabricante

| Fabricante | Situação | Fonte |
|---|---|---|
| Google Pixel | Desbloqueio por `fastboot flashing unlock` após activar Desbloqueio OEM. Em versões vendidas por operadoras o interruptor pode estar bloqueado: confirmar antes de comprar (cautela de compra, sem fonte lida) | [F1] |
| Nothing | Desbloqueio por fastboot sem código; o guia LineageOS do Phone (1) usa só `fastboot flashing unlock`; uma lista comunitária indica o mesmo para os outros modelos e suporte de chaves AVB próprias | [F11], [F14] |
| Fairphone | Desbloqueio OEM e `fastboot flashing unlock` e `unlock_critical`, para todos os modelos excepto o Fairphone 2 | [F13] |
| OnePlus | Historicamente desbloqueável por fastboot; não confirmado nesta pesquisa para os modelos actuais | sem fonte lida |
| Xiaomi | Desde 01/01/2025, na China continental só aparelhos de retalho chineses, uma conta desbloqueia um aparelho, prazo de 14 dias | [F15] |
| Samsung | O One UI 8 retirou a opção de desbloqueio "independentemente da região"; nos EUA já não existia antes. Desbloquear queima o fusível Knox, que não se repõe e bloqueia funções Knox e Samsung Pay | [F5], [F6], [F7] |
| Huawei | Fim dos códigos de desbloqueio anunciado a 24/05/2018; aparelhos lançados depois dessa data não são elegíveis | [F8] |

### 2.2 Veredicto para os telefones do Rui

**Samsung Galaxy SM-S9280.** O código SM-S9280 corresponde ao Galaxy S24 Ultra da China, Hong Kong e Taiwan, com Snapdragon [F9]. Não serve para instalar o FDAIE OS:

- com One UI 8 ou superior, a opção Desbloqueio OEM deixa de existir, seja qual for a região [F5], [F6];
- mesmo numa versão anterior, o desbloqueio queima o fusível Knox de forma permanente, com perda de dados ligados ao aparelho e das funções Knox [F7];
- a wiki do LineageOS não lista o Galaxy S24 [F16].

Fica como aparelho principal da Fase 0: NOTHING como ecrã inicial e apps NOTHING sobre o One UI. Para confirmar: versão do One UI em Definições, Acerca do telefone, Informações de software.

**Huawei Mate 60 ALN-AL00 (HarmonyOS 4.2, China).** Não serve para instalar o FDAIE OS:

- a Huawei deixou de dar códigos de desbloqueio para aparelhos lançados depois de 24/05/2018 [F8], e o Mate 60 é posterior;
- o HarmonyOS 4.x tem camada de compatibilidade AOSP, mas o HarmonyOS NEXT (5) já não inclui o núcleo AOSP nem corre apps Android [F10];
- este modelo não aceita outro ecrã inicial (registo do projecto, 2026).

Fica como aparelho de teste de compatibilidade das apps NOTHING autónomas enquanto estiver no HarmonyOS 4.2. Se a Huawei oferecer a actualização para o HarmonyOS 5, aceitá-la acaba com os testes de APK neste aparelho.

### 2.3 Aparelhos de teste recomendados

| Aparelho | Porquê | Preço | Fontes |
|---|---|---|---|
| **Google Pixel 8a** (versão desbloqueada, não de operadora) | LineageOS 23.2 (Android 16) oficial; GrapheneOS também o suporta; 7 anos de actualizações prometidos no lançamento; serve de referência para CTS e desempenho | Lançamento a 499 USD em 07/05/2024. Usado: 250 a 350 USD (estimativa) | [F16], [F17], [F18] |
| **Nothing Phone (2)** | LineageOS 23.2 oficial; kernel e devicetree publicados pela própria Nothing; desbloqueio sem código segundo [F14] (confirmado no guia do Phone (1), [F11]); tem Glyph para experimentar a API pública | Usado: 250 a 350 USD (estimativa) | [F19], [F14], [F20] |

Recomendação: comprar primeiro o Pixel 8a (base de Fase 1 e 2) e depois o Nothing Phone (2) para a segunda árvore. Alternativa mais barata ao Pixel 8a: Pixel 7a, mas a wiki do LineageOS indica 22.1 (Android 15) como versão actual, uma versão atrás [F21].

Disponibilidade em Angola: não confirmada nesta pesquisa. A via provável é compra online com envio para Luanda (lojas de usados recondicionados ou mercados internacionais) e verificação, à chegada, de que Desbloqueio OEM está activo nas Opções de programador.

## 3. Base recomendada: LineageOS

| Base | Licença | Aparelhos | Actualizações | Adequação |
|---|---|---|---|---|
| AOSP puro | Apache 2.0 na maior parte; kernel GPLv2 [F22] | Só Cuttlefish e GSI como referência; a Google deixou de publicar as árvores dos Pixel com o Android 16 [F23] | Código publicado duas vezes por ano (2.º e 4.º trimestres) desde 2026 [F24] | Bom para CI e GSI; insuficiente para aparelhos reais |
| **LineageOS** | Baseado em AOSP (Apache 2.0) | Dezenas de modelos, incluindo Pixel 8a e Nothing Phone (1) e (2) [F16], [F12], [F19] | Versão 24 (Android 17) lançada a 12/10/2026; actualizador próprio com actualizações por streaming [F25] | **Recomendado** |
| GrapheneOS | Licença permissiva; exclui GPLv3 [F26] | Só Pixel, por requisitos de segurança de hardware [F26] | Muito rápido | Óptimo em segurança, mas limita a Pixel e tem objectivos próprios |
| /e/OS | Código aberto, com microG [F27] | Lista própria; instalador WebUSB [F27] | Próprio | Já é um produto com marca e serviços; menos flexível como base |

Justificação:

1. **Aparelhos.** Cobre os dois aparelhos de teste recomendados e muitos outros, o que reduz o trabalho de árvore e kernel.
2. **Actualizações.** Absorve as publicações semestrais do AOSP e os patches mensais, e já traz actualizador OTA.
3. **Licença.** Compatível com o NOTHING (MIT) desde que o código GPL do kernel fique em repositório próprio.
4. **Sem Google por omissão.** Desde 26/02/2024 o LineageOS permite a falsificação de assinatura só para o microG, o que deixa instalar o microG (Apache 2.0) para apps que dependem de serviços Google [F28], [F29].
5. **Saída.** Se um dia houver hardware próprio, a camada FDAIE (`os/product`, overlays, apps) passa para uma árvore AOSP do fabricante sem reescrita.

O AOSP puro fica para os testes automáticos em Cuttlefish e para GSI. O GrapheneOS fica como referência de segurança (verificação de arranque com reposição de chaves, isolamento).

## 4. Arquitectura

| Camada | Conteúdo | Origem | Licença |
|---|---|---|---|
| 7. Apps | 22 apps NOTHING autónomas (`apps/<nome>`) como apps de sistema actualizáveis | este repositório | MIT |
| 6. Ecrã inicial | Launcher NOTHING em `/product/priv-app`, privilegiado | este repositório (`os/product`) | MIT |
| 5. Serviços FDAIE | IA local, bloqueio de anúncios por DNS, aprendizagem no aparelho | este repositório, a criar | MIT |
| 4. Tema do sistema | Overlays RRO para framework e SystemUI, paleta escrita pelo launcher | `os/overlay` | MIT |
| 3. Base | LineageOS (framework, SystemUI, Definições, actualizador) | LineageOS | Apache 2.0 |
| 2. Aparelho | Árvore do aparelho, HAL, blobs do fabricante | LineageOS e fabricante | Apache 2.0 e proprietário |
| 1. Kernel | Kernel Linux do fabricante | fabricante (por exemplo NothingOSS) | GPL-2.0 |

Regra de dependência, igual à do monorepo: uma camada só usa a de baixo. As camadas 4 a 7 são o produto FDAIE; as 1 a 3 vêm de fora e são mantidas em sincronia.

### 4.1 Launcher como ecrã inicial

- O NOTHING entra como `android_app_import` com `presigned: true` e `privileged: true` (`os/product/Android.bp`). Manter a assinatura do Rui deixa as actualizações pela NOTHING Store e pelo GitHub instalar por cima da versão do sistema.
- Apps privilegiadas ficam em `priv-app` e cada permissão privilegiada tem de constar de uma lista `privapp-permissions`; com `ro.control_privapp_permissions=enforce`, uma permissão em falta impede o arranque [F30]. A lista está em `os/product/privapp-permissions-fdaie.xml`, com base na do Launcher3 do AOSP [F31].
- **Recentes e gestos.** No AOSP, o Launcher3QuickStep fornece o ecrã inicial e os Recentes ao mesmo tempo [F32]. Na comunidade, quem deu prioridade a outro launcher na categoria HOME perdeu os gestos do QuickStep; a solução relatada foi retirar o filtro HOME ao QuickStep e mantê-lo como fornecedor de Recentes [F33]. Plano: Fase 1 mantém o QuickStep para Recentes e gestos e dá ao NOTHING a prioridade HOME; Fase 2 avalia Recentes próprios no NOTHING.

### 4.2 Tema do sistema a partir do launcher

O Rui quer que o tema escolhido no launcher se aplique à interface nativa (barra de estado, notificações, Definições rápidas), sem botões próprios para abrir esses painéis. Há três caminhos, por ordem de alcance:

1. **Telefone de origem, sem root (Fase 0).** O NOTHING já pode mudar o fundo (`SET_WALLPAPER`). Em Android 12 ou superior, a paleta do sistema deriva das cores do fundo quando a cor dinâmica está activa. Escolher um fundo cuja cor dominante é o acento do tema faz o sistema seguir o tema. Por confirmar no SM-S9280 (o One UI tem a sua própria paleta de cores).
2. **ROM própria, paleta (Fase 1).** A SystemUI do AOSP lê a definição segura `theme_customization_overlay_packages` como JSON e aplica a paleta e o estilo [F34]. As chaves incluem `android.theme.customization.system_palette`, `android.theme.customization.theme_style`, `android.theme.customization.color_source` e `android.theme.customization.accent_color` [F35]. O NOTHING, privilegiado com `WRITE_SECURE_SETTINGS`, escreve esse JSON quando o tema muda. O formato exacto dos valores confirma-se na Fase 1 com `adb shell settings put secure theme_customization_overlay_packages '...'`.
3. **ROM própria, overlays (Fase 1).** Os overlays `com.osam.fdaie.overlay.android` e `com.osam.fdaie.overlay.systemui` mudam acento, forma dos ícones e raios. Com `CHANGE_OVERLAY_PACKAGES`, o NOTHING liga e desliga variantes por tema [F3].

**Aviso explícito.** Os overlays RRO que alteram a SystemUI só têm efeito quando estão instalados como overlays de sistema, numa ROM própria ou num aparelho com root. Se o alvo não declara recursos sobrepostos, o overlay tem de estar pré-instalado ou assinado com a mesma chave do alvo, e activar um overlay exige `CHANGE_OVERLAY_PACKAGES` [F3]. **Num Samsung de origem, como o SM-S9280, instalar estes overlays não faz nada.**

### 4.3 IA local do FDAIE como serviço do sistema

Hoje o modelo local corre dentro do launcher (`packages/core/llm.ts`, `llama.rn`), e as apps autónomas não o incluem (docs/ARQUITECTURA.md). No FDAIE OS passa a ser um serviço do sistema:

- APK próprio `com.osam.fdaie.ia`, privilegiado, com um serviço vinculado (AIDL) para resumir, traduzir, explicar e perguntar;
- permissão própria (`com.osam.fdaie.permission.USAR_IA`) que as apps NOTHING pedem e o utilizador pode retirar;
- um só modelo carregado para todo o sistema, descarregado da memória após um período sem uso, em vez de uma cópia por app;
- sem rede por omissão; registo do que foi pedido, visível em FDAIE, O que aprendi.

### 4.4 Bloqueio de anúncios no sistema

Na Fase 0 o bloqueio funciona por VPN local de DNS e tem limites conhecidos (DNS cifrado próprio de algumas apps, DNS privado em modo estrito, consultas TCP), descritos em docs/BLOQUEIO.md. Numa ROM própria, o bloqueio passa para o sistema sem ocupar a VPN do utilizador. As apps que fazem DNS sobre HTTPS por conta própria continuam a ser um limite: o objectivo de bloqueio total mede-se por listas de teste, não se promete.

## 5. Direcção de design

### 5.1 Material 3 Expressive

Anunciado a 13/05/2025 com o Android 16: movimento com molas (espaciais para posição, de efeitos para cor e opacidade), desfoque nos painéis do sistema, 35 formas novas com animação de transformação, paleta mais ampla, novos estilos de letra e 15 componentes novos ou revistos (grupos de botões, menu do botão flutuante, indicadores de carregamento, botão dividido, barras de ferramentas) [F36]. O LineageOS 24 já redesenhou as suas apps com o M3 Expressive [F25].

O que o FDAIE adopta: molas em vez de curvas fixas, formas com transformação para estados (por exemplo o ponto do Jejum), desfoque só nos painéis do sistema, componentes M3 nas Definições.

### 5.2 Apple Human Interface Guidelines

O pedido referia clareza, deferência, profundidade e consistência, princípios de versões anteriores do HIG. A versão actual reintroduziu, a 08/06/2026, oito princípios: propósito, agência, responsabilidade, familiaridade, flexibilidade, simplicidade, cuidado no detalhe e prazer de uso [F37]. A profundidade continua presente nos materiais, "efeito visual que cria profundidade, camadas e hierarquia" [F38].

| Princípio HIG | Decisão no FDAIE OS |
|---|---|
| Agência ("deixar as pessoas fazer à sua maneira", recuperar de erros) | Cinco estilos de ecrã inicial, desfazer em todas as acções destrutivas, nenhum fluxo obrigatório |
| Responsabilidade (transparência, recolher só o necessário) | Aprendizagem no aparelho, visível e apagável; sem publicidade; permissões explicadas no momento |
| Familiaridade (consistência, retorno claro) | Gestos e posições iguais aos do Android; um só acento; háptica em cada confirmação |
| Flexibilidade (acessibilidade desde o início, vários modos de entrada) | Respeitar a escala de letra do sistema, leitor de ecrã, teclado e rato na Fase 3 |
| Simplicidade ("simplicidade não é minimalismo") | Só o essencial no ecrã inicial, o resto a um gesto |
| Cuidado no detalhe | Orçamentos de desempenho em cada versão (5.4) |

### 5.3 Linguagem própria

Monocromático com um acento (vermelho `#E5322D` por omissão, 16 acentos em `packages/core/theme.tsx`), raio base 22, letra de pontos Doto (OFL) para números e títulos, letra do sistema para texto corrido. Ideias da Nothing a estudar sem copiar código nem activos (camada de luz como estado, matriz de pontos no ecrã sempre ligado) estão em [NOTHING-REPOS.md](NOTHING-REPOS.md).

### 5.4 Metas de desempenho

Referência externa: o Android vitals considera excessivo um arranque a frio de 5 s ou mais, morno de 2 s ou mais e quente de 1,5 s ou mais, medido pelo tempo até ao primeiro ecrã (TTID) [F39]. As metas do FDAIE são internas e mais exigentes; os números abaixo são estimativas a calibrar com medições na Fase 0.

| Medida | Meta (estimativa) | Como medir |
|---|---|---|
| Arranque a frio do launcher (TTID) | até 1,0 s no Pixel 8a; até 1,5 s num gama média | `adb shell am start -S -W`, linha Displayed no Logcat [F40] |
| Voltar ao ecrã inicial (arranque quente) | até 300 ms | `am start -W` com a app em memória |
| Fluidez | menos de 1% de fotogramas lentos no ecrã inicial e na gaveta | `dumpsys gfxinfo <pacote> framestats`, Perfetto |
| Memória em repouso | launcher até 200 MB (PSS) sem modelo de IA carregado | `dumpsys meminfo com.osam.nothingapp` |
| IA local | modelo fora da memória ao fim de 60 s sem uso | `dumpsys meminfo`, registo do serviço |
| Bateria em espera | até 1% por hora com Wi-Fi ligado; zero wakelocks parciais do launcher em repouso | `dumpsys batterystats`, Battery Historian |
| Arranque do sistema até ao ecrã inicial | até 25 s | cronómetro em 10 arranques, mediana |

## 6. Compilação e infra-estrutura

### 6.1 Requisitos

Compilar AOSP pede Linux de 64 bits, pelo menos 400 GB livres (250 GB para o código e 150 GB para a compilação) e no mínimo 64 GB de RAM; a Google compila em máquinas de 72 núcleos e 64 GB [F4]. O macOS não é suportado desde o Android 11 [F4].

### 6.2 Porque os executores do GitHub não chegam

O executor `ubuntu-latest` para repositórios públicos tem 4 CPU, 16 GB de RAM e 14 GB de SSD; para privados, 2 CPU e 8 GB [F41]. Cada tarefa pode correr no máximo 6 horas [F42]. Faltam cerca de 386 GB de disco e 48 GB de RAM, e uma primeira compilação completa não cabe nas 6 horas com 4 CPU.

O que o GitHub faz bem e continua a fazer: testes das apps, compilação dos APK, os overlays (`.github/workflows/os-overlay.yml`) e testes no emulador Android com aceleração KVM, disponível nos executores Linux de 2 vCPU desde 02/04/2024 [F43].

### 6.3 Opções para compilar a ROM

| Opção | Custo (estimativa) | Vantagens | Limites |
|---|---|---|---|
| Estação de trabalho própria: 32 threads, 128 GB RAM, 2 TB NVMe | 2 500 a 4 500 USD uma vez, mais electricidade | Sem custo por hora; ccache local; pode ser executor próprio do GitHub para o repositório da ROM | Energia estável em Luanda (UPS), manutenção |
| Máquina virtual na nuvem a pedido (32 vCPU, 128 GB, 1 TB SSD) | 1 a 3 USD por hora; 150 a 600 USD por mês com uso moderado | Sem investimento inicial; desligar quando não se usa | Custo cresce com o uso; transferir o código cada vez sem disco persistente |

Tempos (estimativa): primeira compilação completa de 2 a 4 horas em 32 threads; compilações incrementais com ccache de 20 a 60 minutos.

Um executor próprio do GitHub nunca deve correr pull requests de forks de um repositório público; usar só em ramos protegidos.

### 6.4 Testes do sistema

- **Cuttlefish:** aparelho Android virtual, local em Linux x86 e ARM64 ou remoto, registado no adb como um aparelho físico, usado para CTS, integração contínua e vários aparelhos em paralelo [F44]. A Google mantém Cuttlefish e GSI como alvos de referência do AOSP [F23]. Primeiro teste automático da Fase 1: arrancar a ROM em Cuttlefish, confirmar que o ecrã inicial é o NOTHING e que os overlays estão activos.
- **CTS:** conjunto de testes de compatibilidade, para correr em integração contínua contra um aparelho ou emulador [F45]. Um aparelho compatível cumpre o CDD e passa o CTS, o que o torna elegível para licenciar a Play Store e os serviços Google, sem garantia de licença [F46].
- **VTS:** testes da interface com o fabricante; usa a GSI do mesmo nível de lançamento do aparelho [F2].

### 6.5 Serviços Google

Sem certificação, o FDAIE OS não traz serviços Google. Alternativa: microG (Apache 2.0), que o LineageOS aceita desde 26/02/2024 através da falsificação de assinatura limitada ao microG [F28], [F29]. Apps que exigem verificação de integridade do aparelho (por exemplo algumas apps bancárias) podem não funcionar: testar app a app e publicar a lista.

### 6.6 Assinatura e actualizações

- As chaves de teste do AOSP são públicas; qualquer imagem distribuída tem de ser assinada com chaves próprias (platform, shared, media, networkstack, releasekey), com `sign_target_files_apks` e `ota_from_target_files`, e os pacotes OTA têm de vir assinados com a chave que o aparelho espera [F47].
- Actualizações A/B virtuais: instalação em segundo plano na partição inactiva, reposição automática se a nova versão não arrancar, escrita directa durante o download [F48].
- Chaves de produção guardadas fora de linha (cofre físico ou módulo de segurança), nunca no GitHub; o repositório já ignora `*.jks`, `*.p12` e `*.key`.

### 6.7 Distribuição das apps nos telefones de origem

A Google vai exigir verificação de identidade do programador para apps instaladas fora da Play Store em aparelhos Android certificados: a partir de 30/09/2026 na Indonésia, Singapura e Tailândia, e a nível global em 2027 [F49]. Afecta a Fase 0 (NOTHING no Samsung). O registo de programador fica do lado do Rui (docs/DISTRIBUICAO.md). A página não diz se se aplica a aparelhos não certificados como uma ROM própria.

## 7. Roteiro

| Fase | Duração (estimativa) | Marcos | Critério de saída |
|---|---|---|---|
| **0. Launcher e apps estáveis no Android de origem** | 0 a 3 meses | Apps autónomas instalam e abrem fora do launcher em Samsung, Pixel e emulador; metas de 5.4 medidas em cada versão; tema do sistema pelo fundo testado no SM-S9280; registo de programador | 4 semanas seguidas sem falha crítica; pelo menos 99,5% de sessões sem fecho inesperado; metas cumpridas em dois aparelhos |
| **1. ROM de teste com NOTHING pré-instalado** | 3 a 6 meses | Pixel 8a com LineageOS e `os/product/fdaie.mk`; NOTHING privilegiado como ecrã inicial; overlays activos; paleta do sistema escrita pelo launcher; teste em Cuttlefish na integração contínua; GSI como via alternativa num aparelho Treble | ROM arranca e passa os testes Cuttlefish; botão de início abre o NOTHING; mudança de tema aplica-se à SystemUI; OTA de uma versão para a seguinte com chaves próprias |
| **2. Árvore própria e OTA** | 6 a 12 meses | Produto `fdaie_<aparelho>` para Pixel 8a e Nothing Phone (2); servidor OTA próprio; serviço de IA do sistema; patches de segurança integrados até 30 dias após o LineageOS; beta com 20 a 50 testadores | Três actualizações mensais seguidas sem regressão; lista de falhas CTS documentada e justificada; VTS no aparelho |
| **3. Tablet** | 12 a 18 meses | Tablet com bootloader desbloqueável e suporte LineageOS (a escolher na Fase 2); ecrã inicial em dois painéis; janelas livres, teclado e rato | Todas as apps NOTHING utilizáveis em paisagem e em janela; metas de 5.4 no tablet |
| **4. Computador** | a partir de 18 meses | Avaliar três vias: modo de ambiente de trabalho do Android, disponível no Android 16 QPR3 com ecrã externo, janelas livres, barra de tarefas, teclado e rato [F50]; acompanhar o Aluminium OS, a fusão Android e ChromeOS ainda não oficial [F51]; ou base Linux com as apps NOTHING em versão web | Decisão escrita com protótipo de cada via e medições |

## 8. Estratégia de testes até qualidade de produção

| Nível | O quê | Onde | Quando |
|---|---|---|---|
| Unitário e arquitectura | Jest e `__tests__/arquitectura.test.ts` (já existem) | GitHub | Cada pull request |
| Overlays | XML válido, compilação aapt2, `verificar-recursos.sh` contra a SystemUI da versão alvo | GitHub (`os-overlay.yml`) e máquina de compilação | Cada alteração em `os/overlay` |
| Apps em emulador | Arranque de cada app autónoma, navegação básica, medição de TTID | GitHub com KVM [F43] | Cada pull request |
| Sistema em Cuttlefish | Arranque, ecrã inicial, overlays, permissões privilegiadas, OTA | Máquina de compilação | Cada compilação nocturna |
| Compatibilidade | CTS e VTS completos | Aparelhos de teste | Cada versão mensal |
| Desempenho | Tabela 5.4, regressões acima de 10% bloqueiam a versão | Pixel 8a e um gama média | Cada versão |
| Estabilidade | Monkey de 8 horas, arranques repetidos, 72 horas em espera | Aparelhos de teste | Antes de cada beta |
| Beta | 20 a 50 testadores, relatórios de falhas com consentimento | Aparelhos reais | Fase 2 em diante |

## 9. Equipa e orçamento

Todos os valores são **estimativas** de ordem de grandeza, a confirmar com orçamentos reais. Salários variam muito entre contratação local e remota.

| Fase | Pessoas | Equipamento | Custo anual de pessoas (estimativa) |
|---|---|---|---|
| 0 | Rui e 1 programador React Native a tempo parcial | 2 aparelhos de teste: 600 a 1 000 USD | até 30 000 USD |
| 1 | mais 1 engenheiro de plataforma Android (AOSP e LineageOS) | estação de compilação 2 500 a 4 500 USD, ou nuvem 150 a 600 USD por mês | 40 000 a 120 000 USD |
| 2 | 3 a 5: plataforma, kernel e aparelho, QA, design, segurança a tempo parcial | mais 2 a 4 aparelhos, servidor OTA | 150 000 a 450 000 USD |
| 3 e 4 | 6 a 12 | tablets, portáteis, laboratório de testes | 500 000 a 1 500 000 USD |
| Hardware próprio com fabricante contratado | equipa da fase 3 mais gestão de produto e cadeia de fornecimento | engenharia inicial, certificações de rádio por mercado, encomenda mínima | 0,5 a 3 milhões USD, antes de produção em volume |

## 10. Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| Fabricantes fecham o desbloqueio (Samsung, Huawei, Xiaomi na China) [F5], [F8], [F15] | Menos aparelhos possíveis | Escolher aparelhos com política aberta (Pixel, Nothing, Fairphone); a prazo, hardware próprio |
| AOSP só duas vezes por ano e árvores Pixel deixaram de ser publicadas [F24], [F23] | Mais trabalho de integração | Assentar no LineageOS, que já absorve estas mudanças |
| Atraso nos patches de segurança | Risco para os utilizadores | Meta de 30 dias após o LineageOS; não sair de beta sem cumprir |
| Apps sem serviços Google ou com verificação de integridade | Apps bancárias e algumas lojas falham | microG; lista pública de compatibilidade |
| React Native como ecrã inicial do sistema | Memória e arranque piores que um launcher nativo | Metas de 5.4 em cada versão; partes críticas em Kotlin (`modules/ponto`) |
| Recentes e gestos dependem do Launcher3QuickStep [F32], [F33] | Gestos degradados se mal integrados | Manter o QuickStep para Recentes na Fase 1 |
| Perda das chaves de assinatura | Fim das actualizações para quem já instalou | Chaves fora de linha, cópia em dois locais, procedimento escrito |
| Licenças: GPL do kernel, EULA do Glyph SDK, letras sem licença | Problemas legais | Regras de NOTHING-REPOS.md; kernel em repositório separado |
| Marca NOTHING coincide com a Nothing Technology | Conflito de marca em lojas e imprensa | Parecer jurídico; FDAIE como marca principal |
| Verificação de programador da Google em 2027 [F49] | APK fora da Play Store bloqueados em aparelhos certificados | Registo de programador antes do prazo |
| Equipa pequena | Dependência de uma pessoa | Documentação em `docs/os`, automação e revisão cruzada |

## 11. Questões para o Rui

1. Que versão do One UI tem o SM-S9280? (Definições, Acerca do telefone, Informações de software.)
2. O Mate 60 continua no HarmonyOS 4.2? Recomenda-se não actualizar para o HarmonyOS 5 enquanto servir para testes.
3. Aprova a compra de um Pixel 8a desbloqueado para a Fase 1 e, depois, de um Nothing Phone (2)?
4. Prefere estação de compilação própria ou máquina na nuvem a pedido?
5. Aceita o FDAIE OS sem serviços Google, com microG opcional?
6. Mantém o nome NOTHING nas apps ou passa a marca principal para FDAIE?
7. Quanto tempo por semana pode dedicar à Fase 1, e há orçamento para um engenheiro de plataforma?

## 12. Fontes

Consultadas entre 28 e 29/12/2026, salvo indicação. Onde o serviço de leitura devolveu uma cópia guardada, a data da cópia vem entre parênteses.

- [F1] Android Open Source Project, Lock and unlock the bootloader. https://source.android.com/docs/core/architecture/bootloader/locking_unlocking (actualizada a 16/12/2026)
- [F2] AOSP, Generic system images. https://source.android.com/docs/core/tests/vts/gsi (actualizada a 16/12/2026)
- [F3] AOSP, Runtime resource overlays. https://source.android.com/docs/core/runtime/rros (actualizada a 16/12/2026)
- [F4] AOSP, Hardware and software requirements. https://source.android.com/docs/setup/start/requirements (actualizada a 16/12/2026)
- [F5] SamMobile, One UI 8 kills bootloader unlock, 27/07/2025. https://www.sammobile.com/news/say-goodbye-to-your-custom-roms-as-one-ui-8-kills-bootloader-unlock/
- [F6] 9to5Google, One UI 8 bootloader unlock, 26/07/2025. https://9to5google.com/2025/07/26/samsung-galaxy-one-ui-8-bootloader-unlock/
- [F7] Samsung Knox, Hardware-backed security (fusível Knox). https://docs.samsungknox.com/admin/fundamentals/whitepaper/samsung-knox-mobile-security/system-security/hw-backed-security/
- [F8] 9to5Google, Huawei bootloader unlock stop, 24/05/2018. https://9to5google.com/2018/05/24/huawei-bootloader-unlock-stop/
- [F9] Samsung Hong Kong, Galaxy S24 Ultra SM-S9280 (endereço da página de compra). https://www.samsung.com/hk/smartphones/galaxy-s/galaxy-s24-ultra-titanium-violet-256gb-sm-s9280zvgtgy/buy
- [F10] Wikiwand, HarmonyOS NEXT. https://www.wikiwand.com/en/articles/HarmonyOS_NEXT
- [F11] LineageOS Wiki, Install LineageOS on Spacewar (Nothing Phone (1)). https://wiki.lineageos.org/devices/Spacewar/install/
- [F12] LineageOS Wiki, Spacewar. https://wiki.lineageos.org/devices/Spacewar/
- [F13] Fairphone, Manage the bootloader (actualizada a 09/07/2026). https://support.fairphone.com/hc/en-us/articles/10492476238865-Manage-the-Bootloader
- [F14] Bootloader Unlock Wall of Shame, página Nothing (fonte comunitária, sem data). https://tangled.org/zenfyr.dev/bootloader-unlock-wall-of-shame/raw/main/brands/nothing/README.md
- [F15] Gizmochina, Xiaomi tightens bootloader unlocking rules for 2025, 18/01/2025. https://www.gizmochina.com/2025/01/18/xiaomi-tightens-bootloader-unlocking-rules-for-2025/
- [F16] LineageOS Wiki, lista de aparelhos e página do Pixel 8a (akita). https://wiki.lineageos.org/devices/ e https://wiki.lineageos.org/devices/akita/
- [F17] GrapheneOS, FAQ, aparelhos suportados. https://grapheneos.org/faq
- [F18] Google, Meet Pixel 8a, 07/05/2024. https://blog.google/products/pixel/pixel-8a-launch/
- [F19] LineageOS Wiki, Pong (Nothing Phone (2)). https://wiki.lineageos.org/devices/Pong/
- [F20] NothingOSS, kernel do Phone (2). https://github.com/NothingOSS/android_kernel_msm-5.10_nothing_sm8475
- [F21] LineageOS Wiki, lynx (Pixel 7a). https://wiki.lineageos.org/devices/lynx/
- [F22] AOSP, Licenses. https://source.android.com/docs/setup/about/licenses
- [F23] 9to5Google, AOSP Pixel change, 12/06/2025. https://9to5google.com/2025/06/12/android-open-source-project-pixel-change/
- [F24] Droid Life, Google switches to publishing Android source code twice per year, 06/01/2026. https://www.droid-life.com/2026/01/06/google-switches-to-publishing-android-source-code-twice-per-year/
- [F25] 9to5Google, LineageOS 24 launches based on Android 17, 12/10/2026. https://9to5google.com/2026/10/12/lineageos-24-launches-based-on-android-17-with-app-redesigns-and-simple-flash-tool/
- [F26] GrapheneOS, FAQ (requisitos de aparelho e licença). https://grapheneos.org/faq
- [F27] e Foundation, /e/OS. https://e.foundation/e-os/
- [F28] microG, GmsCore (Apache 2.0). https://github.com/microg/GmsCore (cópia de 08/12/2026)
- [F29] microG Wiki, Signature Spoofing. https://www.github.com/microg/GmsCore/wiki/Signature-Spoofing (cópia de 10/11/2026)
- [F30] AOSP, Privileged permission allowlisting. https://source.android.com/docs/core/permissions/perms-allowlist (actualizada a 16/12/2026)
- [F31] AOSP, com.android.launcher3.xml (lista de permissões do Launcher3). https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/data/etc/com.android.launcher3.xml
- [F32] AOSP, commit "Changing the default launcher and recents implementation for aosp build". https://android.googlesource.com/device/google/marlin/+/85558f8%5E%21/
- [F33] Stack Overflow (arquivo), How can I set my own launcher as default in AOSP A11 build. https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/68557107/how-can-i-set-my-own-launcher-as-default-in-aosp-a11-build (fonte comunitária, a confirmar na Fase 1)
- [F34] AOSP, ThemeOverlayController.java. https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/packages/SystemUI/src/com/android/systemui/theme/ThemeOverlayController.java
- [F35] AOSP, ThemeOverlayApplier.java (cópia de 10/10/2026). https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/packages/SystemUI/src/com/android/systemui/theme/ThemeOverlayApplier.java
- [F36] 9to5Google, Android 16 Material 3 Expressive redesign, 13/05/2025. https://9to5google.com/2025/05/13/android-16-material-3-expressive-redesign/
- [F37] Apple, Human Interface Guidelines, Design principles (registo de alterações: 08/06/2026). https://developer.apple.com/design/Human-Interface-Guidelines/design-principles
- [F38] Apple, Human Interface Guidelines. https://developer.apple.com/design/human-interface-guidelines/
- [F39] Android Developers, App startup time in Android vitals. https://developer.android.com/google/play/vitals/launch-time
- [F40] Android Developers, App startup time (TTID e TTFD). https://developer.android.com/topic/performance/vitals/launch-time
- [F41] GitHub Docs, GitHub-hosted runners (cópia de 09/12/2026). https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- [F42] GitHub Docs, Actions limits (cópia de 23/11/2026). https://docs.github.com/en/actions/reference/limits
- [F43] GitHub Changelog, Hardware accelerated Android virtualization now available, 02/04/2024. https://blog.github.com/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/
- [F44] AOSP, Cuttlefish. https://source.android.com/docs/devices/cuttlefish (actualizada a 16/12/2026)
- [F45] AOSP, Compatibility Test Suite. https://source.android.com/docs/compatibility/cts (actualizada a 16/12/2026)
- [F46] AOSP, Android compatibility overview. https://source.android.com/docs/compatibility/overview
- [F47] AOSP, Sign builds for release. https://source.android.com/docs/core/ota/sign_builds (actualizada a 16/12/2026)
- [F48] AOSP, A/B system updates. https://source.android.com/docs/core/ota/ab (actualizada a 16/12/2026)
- [F49] Google, Understanding Android developer verification (cópia de 24/12/2026). https://support.google.com/android-developer-console/answer/16561738
- [F50] Thurrott, Android 16 QPR3 delivers long-awaited desktop mode, 06/03/2026. https://www.thurrott.com/mobile/android/333445/android-16-qpr3-delivers-long-awaited-desktop-mode
- [F51] Android Authority, Google Aluminium OS first look, 28/01/2026. https://www.androidauthority.com/google-aluminium-os-first-look-bug-report-3635801

Fontes dos repositórios da Nothing e das letras: [NOTHING-REPOS.md](NOTHING-REPOS.md).

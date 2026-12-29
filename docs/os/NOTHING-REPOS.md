# Repositórios públicos da Nothing: o que existe e o que podemos usar

Levantamento feito a 29/12/2026. O NOTHING e o FDAIE OS são projectos independentes, sob licença MIT, sem ligação à Nothing Technology Limited. O nome do projecto coincide com a marca da empresa; ver a questão aberta no fim.

## Organizações

| Organização | Dono | Conteúdo | Fonte |
|---|---|---|---|
| [github.com/NothingOSS](https://github.com/NothingOSS) | Nothing Technology Limited (perfil indica nothing.tech) | Código do kernel dos telefones, 13 repositórios segundo a página | página da organização, cópia de 20/10/2026 |
| [github.com/Nothing-Developer-Programme](https://github.com/Nothing-Developer-Programme) | Programa de programadores da Nothing | Kits do Glyph e do Glyph Matrix, projecto de exemplo | [nothingarchive.tech, recursos oficiais](https://nothingarchive.tech/docs/official), cópia de 28/12/2026 |

O índice nothingarchive.tech declara que não tem ligação à Nothing; classifica estas duas organizações como oficiais. A organização `Nothing-Technology` não foi confirmada como da empresa.

## Repositórios e licenças

| Repositório | Conteúdo | Licença lida | Reutilizar no NOTHING (MIT)? |
|---|---|---|---|
| [NothingOSS/android_kernel_msm-5.4_nothing_sm7325](https://github.com/NothingOSS/android_kernel_msm-5.4_nothing_sm7325) | Kernel do Phone (1) | GPL-2.0 (kernel Linux, nota 1) | Não no código MIT. Só num repositório separado, sob GPL-2.0, para uma árvore de aparelho na Fase 2 |
| [NothingOSS/android_kernel_msm-5.10_nothing_sm8475](https://github.com/NothingOSS/android_kernel_msm-5.10_nothing_sm8475) | Kernel e devicetree do Phone (2) | GPL-2.0 (nota 1) | Igual |
| [NothingOSS/android_kernel_msm-6.1_nothing_sm7635](https://github.com/NothingOSS/android_kernel_msm-6.1_nothing_sm7635) | Kernel e devicetree do Phone (3a), (3a) Pro e (4a) | `COPYING`: "GPL-2.0 WITH Linux-syscall-note", lido a 29/12/2026 | Igual |
| [NothingOSS/android_kernel_5.15_nothing_mt6886](https://github.com/NothingOSS/android_kernel_5.15_nothing_mt6886) | Kernel do Phone (2a) e (2a) Plus | GPL-2.0 (nota 1) | Igual |
| [NothingOSS/android_kernel_6.1_nothing_mt6878](https://github.com/NothingOSS/android_kernel_6.1_nothing_mt6878) | Kernel do CMF Phone (1) | GPL-2.0 (nota 1) | Igual |
| [NothingOSS/android_kernel_msm-6.6_nothing_sm8735](https://github.com/NothingOSS/android_kernel_msm-6.6_nothing_sm8735) | Kernel e devicetree do Phone (3) | GPL-2.0 (nota 1) | Igual |
| [NothingOSS/android_kernel_msm-6.6_nothing_sm7750](https://github.com/NothingOSS/android_kernel_msm-6.6_nothing_sm7750) | Kernel do Phone (4a) Pro | GPL-2.0 (nota 1) | Igual |
| [NothingOSS/android_kernel_modules_nothing_mt6878](https://github.com/NothingOSS/android_kernel_modules_nothing_mt6878) | Módulos do kernel do Phone (3a) Lite e CMF Phone (2) Pro | GPL-2.0 (nota 1) | Igual |
| [Nothing-Developer-Programme/Glyph-Developer-Kit](https://github.com/Nothing-Developer-Programme/Glyph-Developer-Kit) | SDK do Glyph Interface (luzes traseiras): AAR, README com tabelas de API e mapas de canais, imagens | Sem ficheiro LICENSE no repositório (verificado a 29/12/2026); o AAR é o mesmo do Glyph Matrix, coberto pelo EULA abaixo | Não redistribuir o AAR. Uso permitido: integrar uma app com a API pública num telefone Nothing |
| [Nothing-Developer-Programme/GlyphMatrix-Developer-Kit](https://github.com/Nothing-Developer-Programme/GlyphMatrix-Developer-Kit) | SDK do Glyph Matrix (Phone (3) e (4a) Pro), "Glyph Toys" | `LICENSE.md`: Glyph SDK End User License Agreement. Produto de código fechado, proíbe engenharia inversa, redistribuição e uso comercial sem autorização escrita (cláusulas 2.1 e 2.2), lido a 29/12/2026 | Não. Só como referência de padrões de interacção |
| [Nothing-Developer-Programme/GlyphMatrix-Example-Project](https://github.com/Nothing-Developer-Programme/GlyphMatrix-Example-Project) | Projecto Android de exemplo de Glyph Toys | MIT, "Copyright (c) 2025 Nothing Technology Limited", lido a 29/12/2026 | Sim, com o aviso de copyright e licença. Na prática depende do AAR fechado, por isso só serve como exemplo |

Nota 1: o kernel Linux é distribuído sob GPL-2.0; o ficheiro `COPYING` foi lido só no repositório sm7635. Confirmar nos outros antes de usar.

Requisitos do Glyph SDK segundo o README: Android 14 ou superior num telefone Nothing, permissão `com.nothing.ketchum.permission.ENABLE`, só apps em primeiro plano, chave `NothingKey` no manifesto (dispensada a partir do Android 16, mas recomendada) ([README](https://github.com/Nothing-Developer-Programme/Glyph-Developer-Kit), lido a 15/12/2026).

## Fora do GitHub da Nothing

| Recurso | Situação | Decisão |
|---|---|---|
| Letra Ndot (Ndot 55 e 57), NType 82 | Sem download oficial nem licença publicada; a comunidade Nothing pergunta se pode usar e não há resposta da equipa ([nothing.community](https://nothing.community/d/104-ndot57-the-nothing-typeface)) | Não usar |
| Repositório [xeji01/nothingfont](https://github.com/xeji01/nothingfont) | Conta pessoal, sem LICENSE (404 em LICENSE, LICENSE.md e OFL.txt a 29/12/2026); junta Ndot, NType 82, Lettera Mono LL, Space Mono e Space Grotesk | Não usar o repositório. Space Mono e Space Grotesk existem por outra via com licença aberta |
| Fundos de ecrã | Alojados em archive.org por terceiros, sem licença ([nothingarchive.tech](https://nothingarchive.tech/docs/official)) | Não usar |
| Firmware e imagens do sistema | dumps.tadiphone.dev, terceiros | Não usar. Binários proprietários |
| BetterGDK, NothingOS.Unity | Projectos não oficiais | Não avaliados; não usar sem ler a licença |

## Letras que podemos usar

| Letra | Licença | Fonte |
|---|---|---|
| Doto (matriz de pontos, eixos de peso e arredondamento) | SIL Open Font License 1.1, Óliver Lalan | [google/fonts, ofl/doto](https://github.com/google/fonts/tree/main/ofl/doto), lido a 29/12/2026. Já está no repositório em `assets/fonts/DotoRedondo-Bold.ttf` com `OFL-DotoRedondo.txt` |
| Space Grotesk | SIL OFL, Florian Karsten | [google/fonts, ofl/spacegrotesk](https://github.com/google/fonts/tree/main/ofl/spacegrotesk), lido a 29/12/2026 |

## Ideias a estudar, sem copiar código nem activos

- **Glyph Interface como camada de estado.** Luzes por canal (contacto, app, progresso de um temporizador ou da carga). No FDAIE OS, o equivalente sem hardware próprio é uma faixa de pontos no ecrã sempre ligado e na barra de estado: progresso do Jejum, temporizador do Treino, chamada em curso.
- **Glyph Matrix e "Toys".** Pequenas peças de 25 x 25 pontos no ecrã sempre ligado, com um botão físico para alternar. Paralelo directo com os widgets do NOTHING: um formato de widget de matriz de pontos com API própria do FDAIE, para apps de terceiros.
- **Linguagem visual.** Monocromático, um acento vermelho, letra de pontos para números e títulos, cartões de cantos largos. O NOTHING já segue esta linha (`packages/core/theme.tsx`).
- **Regras do SDK que fazem sentido.** Só apps em primeiro plano controlam a camada de luz; modo de depuração por `adb` que desliga ao fim de 48 horas; chave de programador opcional. Servem de modelo para as permissões da futura API de widgets do FDAIE.

## O que fica de fora

- APIs privadas, serviços internos do Nothing OS e engenharia inversa de APK ou firmware da Nothing.
- Código GPL dentro do monorepo MIT. Uma árvore de aparelho para um telefone Nothing (Fase 2) fica num repositório próprio, sob GPL-2.0 para o kernel e Apache 2.0 para o resto.
- Nomes e logótipos da marca Nothing nos materiais do FDAIE OS.

## Questão aberta

O nome NOTHING coincide com a marca Nothing Technology Limited, que também faz telefones e um sistema operativo (Nothing OS). Para lojas, imprensa e uma eventual proposta de financiamento, convém confirmar com um advogado de marcas se o nome da app e dos pacotes `com.osam.nothing.*` pode criar conflito, e considerar FDAIE como marca principal.

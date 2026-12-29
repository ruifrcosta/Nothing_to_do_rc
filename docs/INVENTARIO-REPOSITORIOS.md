# Inventário de repositórios e matriz de compatibilidade

Data: 26/12/2026. Âmbito: lista de repositórios do prompt mestre do dono, avaliada para o NOTHING (licença MIT, Expo SDK 58, React Native 0.88, módulo Expo local em Kotlin, Android 7 ou superior, Huawei sem Google).

## Método

- A licença foi lida no ficheiro LICENSE, LICENSE.txt, LICENSE.md ou COPYING do ramo principal, em https://raw.githubusercontent.com/<dono>/<repositório>/<ramo>/<ficheiro>. A coluna indica o ficheiro e o ramo lidos.
- A stack e os sinais de manutenção vêm do README do mesmo ramo. A API do GitHub não foi usada, por isso datas de commits, estrelas e estado de arquivo só aparecem quando o README os indica. O ano do aviso de copyright no LICENSE é indicado quando ajuda a datar o projecto.
- "Não confirmado" quer dizer que o repositório não foi aberto ou que o nome é ambíguo. Nenhum endereço foi deduzido sem verificação.
- Linhas já verificadas em docs/REFERENCIAS.md foram reconfirmadas nesta sessão.

## Decisões

| Decisão | Significado |
|---|---|
| Nativo | A funcionalidade é escrita de raiz dentro do NOTHING (TypeScript ou Kotlin do módulo ponto). Pode reutilizar código MIT, Apache-2.0 ou BSD com crédito. |
| Modular | Biblioteca ou motor que entra no APK como dependência ou módulo isolado, com licença compatível. |
| Externo | App companheira: o NOTHING detecta o pacote e abre a app ou o intent. Sem mistura de código. |
| Só referência | Ideias de produto ou de interface. Código não reutilizável por licença (GPL, AGPL, EUPL) ou por stack. |

Regra de licença: o NOTHING é MIT. Código GPL, AGPL ou EUPL não se copia; lêem-se as funcionalidades e reescreve-se de raiz.

## 1. Produtividade, hábitos e treino

| Projecto | Repositório | Licença (ficheiro lido) | Stack | Manutenção | O que o NOTHING reutiliza | Decisão e motivo |
|---|---|---|---|---|---|---|
| Kadō | https://github.com/scastiel/kado | MIT (LICENSE, main, copyright 2026) | Swift, SwiftUI, só iPhone e iPad | README activo, app publicada na App Store | Modelo de pontuação de hábitos não binária e regra offline sem conta | Só referência. Código Swift não corre em React Native; a licença permitiria copiar a lógica com crédito se for portada. |
| MoonBase | https://github.com/mitchkoko/moonbase-template | MIT (LICENSE, main, copyright 2025) | Flutter, BLoC, autenticação Google e Apple, RevenueCat | Não visível | Nada: é um modelo de rede social com subscrições | Só referência. Fora do âmbito do NOTHING (sem rede social nem subscrições). |
| Loop Habit Tracker | https://github.com/iSoron/uhabits | GPL-3.0 (LICENSE.txt, master) | Kotlin e Java, Android | Não visível | Ideias: força do hábito, calendário anual, lembretes, widgets | Só referência. GPL-3.0 incompatível com MIT; funcionalidades reescritas de raiz. |
| Taskee | https://github.com/junaidjamel/Taskee | MIT (LICENSE, main, copyright 2026) | Flutter, Hive, armazenamento local | Não visível | Funcionalidades das Tarefas: listas, prioridades, notas, lembretes | Nativo. Módulo apps/tarefas reescrito em TypeScript; código Dart não aproveitável. |
| Prumo | Não confirmado | Não confirmado | Não confirmado | Não confirmado | Nada | Só referência até o dono indicar o repositório. A pesquisa não encontrou um projecto com este nome. |
| openGym | https://github.com/alexpcosta/opengym | AGPL-3.0 (LICENSE, main) | React, Node, Docker Compose, passkeys | O README diz que é um fork de DuarteSantos8/openGym que acrescenta um treinador com IA | Ideias de funcionalidades do Treino (planos, sessão guiada, séries, peso corporal) | Nativo. Reescrito de raiz em apps/treino (Treino 2.0, docs/TREINO.md), com crédito "só ideias, nenhum código copiado". |
| FreeDIVE | https://github.com/larrywg/freedive | MIT (LICENSE, main, copyright 2026) | Android (Gradle Kotlin DSL), serviço de acessibilidade, modelos escolhidos pela pessoa | README indica versão 0.7.0 Beta 1 | Padrões do controlo do telefone: passos visíveis, botão Parar, confirmação antes de acções | Nativo. O controlo do telefone do FDAIE já existe em PontoAccessibility.kt; excertos MIT podem entrar com crédito. |

## 2. Leitura e livros

| Projecto | Repositório | Licença (ficheiro lido) | Stack | Manutenção | O que o NOTHING reutiliza | Decisão e motivo |
|---|---|---|---|---|---|---|
| Readest | https://github.com/readest/readest | AGPL-3.0 (LICENSE, main) | Next.js, React, Tauri, Rust | Não visível | Ideias do leitor: progresso, tipografia ajustável, modo de leitura | Só referência. AGPL-3.0. |
| Readset | https://readset.app/ (sem código público encontrado) | Não aplicável | App para iPhone | Não aplicável | Ideia de vocabulário e cartões durante a leitura | Só referência. |
| Openreads | https://github.com/mateusz-bak/openreads | GPL-2.0 (LICENSE, master) | Flutter | Não visível | Ideias: estantes lido, a ler, por ler; estatísticas | Só referência. GPL. |
| Frog Reader | Não confirmado | Não confirmado | Não confirmado | Não confirmado | Nada | Só referência até o dono indicar o repositório. A pesquisa só devolveu o FBReader. |

## 3. Ficheiros, imagem, PDF e transferência

| Projecto | Repositório | Licença (ficheiro lido) | Stack | Manutenção | O que o NOTHING reutiliza | Decisão e motivo |
|---|---|---|---|---|---|---|
| PDF Tools (sammyZi) | https://github.com/sammyZi/pdf-tools | MIT (LICENSE, master, copyright 2026) | Kotlin, Compose, Material 3 | README com versões publicadas | Lista de ferramentas PDF; possível porte de rotinas Kotlin para Pdf.kt | Nativo. A criação de PDF já está em Pdf.kt (PdfDocument do Android); excertos MIT podem entrar com crédito. |
| Image Toolbox | https://github.com/T8RIN/ImageToolbox | Apache-2.0 (LICENSE, master) | Kotlin, Compose, variante FOSS com LiteRT | Não visível | Filtros e conversão de imagem, se o NOTHING precisar | Externo por agora; Modular possível para módulos de filtros (Apache-2.0 exige NOTICE). |
| Fossify Gallery | https://github.com/FossifyOrg/Gallery | GPL-3.0 (LICENSE, main) | Kotlin | Não visível | Nada | Externo. Abrir a galeria escolhida pela pessoa. |
| LocalSend | https://github.com/localsend/localsend | Apache-2.0 (LICENSE, main) | Flutter (Dart), protocolo REST documentado | Não visível | Protocolo de envio na rede local, se for implementado | Externo agora; Nativo possível ao implementar o protocolo em Kotlin. |
| KDE Connect | https://github.com/KDE/kdeconnect-android | GPL-2.0 (COPYING, master) | Kotlin e Java | Não visível | Nada | Externo. GPL; abrir a app. |
| Seal | https://github.com/JunkFood02/Seal | GPL-3.0 (LICENSE, main) | Kotlin, Compose, yt-dlp | Não visível | Nada | Externo, e só para conteúdo que a pessoa tenha direito a descarregar. Fora do APK por licença e por termos dos serviços de vídeo. |
| Hail | https://github.com/aistra0528/Hail | GPL-3.0 (LICENSE, main) | Kotlin | Não visível | Ideia de congelar apps | Só referência. Congelar apps exige Shizuku, root ou dono do dispositivo; fora do âmbito. |

## 4. Segurança, rede e lojas

| Projecto | Repositório | Licença (ficheiro lido) | Stack | Manutenção | O que o NOTHING reutiliza | Decisão e motivo |
|---|---|---|---|---|---|---|
| Bitwarden | https://github.com/bitwarden/android | GPL-3.0 (LICENSE.txt, main) | Kotlin, Compose | Não visível | Nada | Externo. O NOTHING não guarda palavras-passe. O controlo do telefone recusa campos de palavra-passe. |
| Aegis | https://github.com/beemdevelopment/Aegis | GPL-3.0 (LICENSE, master) | Java | Não visível | Nada | Externo. |
| KeePassDX | https://github.com/Kunzisoft/KeePassDX | GPL-3.0 (LICENSE, master) | Kotlin e Java | Não visível | Nada | Externo. |
| Proton VPN | https://github.com/ProtonVPN/android-app | GPL-3.0 (LICENSE, master) | Java e Kotlin | Não visível | Atalho para o painel de VPN do Android | Externo. O NOTHING não fornece VPN. |
| F-Droid client | https://github.com/f-droid/fdroidclient (origem em gitlab.com/fdroid/fdroidclient) | GPL-3.0 (LICENSE, master) | Java e Kotlin | Não visível | Nada | Externo. |
| Droid-ify | https://github.com/Droid-ify/client | GPL-3.0 (LICENSE, main) | Kotlin | Não visível | Nada | Externo. |
| Catima | https://github.com/CatimaLoyalty/Android | GPL-3.0 (LICENSE, main) | Java e Kotlin | Não visível | Nada | Externo. |

## 5. Som, mapas, teclado, tempo e média

| Projecto | Repositório | Licença (ficheiro lido) | Stack | Manutenção | O que o NOTHING reutiliza | Decisão e motivo |
|---|---|---|---|---|---|---|
| Wavelet | https://github.com/Pittvandewitt/Wavelet (só documentação) | Não confirmado: nenhum ficheiro LICENSE nos ramos main, master, dev ou develop | Android, código da app não publicado | Não visível | Ideia de equalizador global | Externo. O Centro de som do NOTHING (Sound.kt) usa as APIs de áudio do Android. |
| Organic Maps | https://github.com/organicmaps/organicmaps | Apache-2.0 (LICENSE, master, aponta para LICENSES/Apache-2.0.txt); mapas com licença própria | C++ (motor), Java e Kotlin | Não visível | Nada no APK; o NOTHING usa MapLibre e OpenFreeMap | Externo. Motor C++ desproporcionado para integrar. |
| HeliBoard | https://github.com/Helium314/HeliBoard | GPL-3.0 (LICENSE, main) | Kotlin e Java, base AOSP LatinIME | Não visível | Ideias de temas de teclado | Só referência. O teclado do NOTHING (KeyboardService.kt) é escrito de raiz. |
| Breezy Weather | https://github.com/breezy-weather/breezy-weather | LGPL-3.0 (LICENSE, main) | Kotlin, Compose | Não visível | Ideia de várias fontes de tempo | Só referência. O NOTHING usa Open-Meteo directamente. |
| Ruddarr | https://github.com/ruddarr/app | MIT (LICENSE, main, copyright 2024 a 2026) | Swift (iOS), cliente de Radarr e Sonarr | Não visível | Nada | Só referência. Cliente iOS de servidores próprios, fora do âmbito. |
| Ghibli app | Não confirmado. Há vários projectos com este nome (por exemplo apps de exemplo sobre a Studio Ghibli API e o Muzei Ghibli no F-Droid) | Não confirmado | Não confirmado | Não confirmado | Nada | Só referência até o dono indicar qual é. |

## 6. Inteligência artificial no telefone

Ver também docs/RUNTIMES-IA.md.

| Projecto | Repositório | Licença (ficheiro lido) | Stack | Manutenção | O que o NOTHING reutiliza | Decisão e motivo |
|---|---|---|---|---|---|---|
| llama.cpp | https://github.com/ggml-org/llama.cpp | MIT (LICENSE, master, copyright 2023 a 2026) | C e C++, formato GGUF | Copyright actualizado a 2026 | Motor do FDAIE no telefone | Modular. Em uso através do llama.rn. |
| llama.rn | https://github.com/mybigday/llama.rn | MIT (LICENSE, main) | Módulo React Native sobre llama.cpp | Não visível | Ligação JS ao llama.cpp (versão 0.13.1 no package.json) | Modular. Escolha actual. |
| MLC LLM | https://github.com/mlc-ai/mlc-llm | Apache-2.0 (LICENSE, main) | TVM, compilação de modelos, Vulkan e OpenCL | Não visível | Nada por agora | Só referência. Exige compilar cada modelo e um módulo nativo próprio. |
| ExecuTorch | https://github.com/pytorch/executorch | BSD (LICENSE, main) | C++, modelos .pte exportados do PyTorch | Não visível | Nada por agora | Só referência. Ver comparação. |
| LiteRT | https://github.com/google-ai-edge/LiteRT | Apache-2.0 (LICENSE, main) | C++, Kotlin, modelos .tflite | Não visível | Nada por agora | Só referência para visão e áudio; LiteRT-LM para texto. |
| LiteRT-LM | https://github.com/google-ai-edge/LiteRT-LM | Apache-2.0 (LICENSE, main) | C++, Kotlin, modelos .litertlm | Não visível | Nada por agora | Só referência. Candidato a segundo motor se a aceleração GPU for prioritária. |
| Google AI Edge Gallery | https://github.com/google-ai-edge/gallery | Apache-2.0 (LICENSE, main) | Kotlin, Compose, LiteRT-LM | Não visível | Ideias de ecrã de modelos (descarga, medição de velocidade) | Só referência. |
| EdgeDroid | Não confirmado. A pesquisa não encontrou um repositório com este nome ligado a modelos no telefone; cmusatyalab/edgedroid não respondeu | Não confirmado | Não confirmado | Não confirmado | Nada | Só referência até o dono indicar o repositório. |
| TinyAI | Não confirmado. Existe uma app com este nome nas lojas, sem repositório encontrado | Não confirmado | Não confirmado | Não confirmado | Nada | Só referência até o dono indicar o repositório. |
| ONNX Runtime | https://github.com/microsoft/onnxruntime | MIT (LICENSE, main) | C++, pacote onnxruntime-react-native | Não visível | Nada por agora | Modular possível para modelos pequenos (classificação, voz). |
| whisper.cpp | https://github.com/ggml-org/whisper.cpp | MIT (LICENSE, master, copyright 2023 a 2026) | C e C++, GGML | Copyright actualizado a 2026 | Reconhecimento de fala sem rede, se adoptado | Modular, através de whisper.rn (MIT, mybigday/whisper.rn). Decisão em docs/RUNTIMES-IA.md. |
| Piper | https://github.com/rhasspy/piper | MIT (LICENSE.md, master) no repositório original; o README diz que o desenvolvimento passou para https://github.com/OHF-Voice/piper1-gpl, que é GPL-3.0 (COPYING, main) | C++, ONNX, vozes VITS | Repositório original parado, sucessor GPL | Nada no APK | Só referência. A versão mantida é GPL-3.0. |
| MNN | https://github.com/alibaba/MNN | Apache-2.0 (LICENSE.txt, master) | C++, OpenCL e Vulkan, MNN-LLM | Não visível | Nada por agora | Só referência. |
| NobodyWho | https://github.com/nobodywho-ooo/nobodywho | EUPL-1.2 (LICENSE, main) | Rust sobre llama.cpp, ligações Godot, Flutter, Swift, Kotlin, Python e React Native (react-native-nobodywho) | Não visível | Ideia de chamadas de ferramentas com gramática gerada | Só referência. EUPL-1.2 é copyleft; o llama.rn cobre o mesmo motor sob MIT. |

## 7. Matriz de compatibilidade

| Critério | Nativo | Modular | Externo | Só referência |
|---|---|---|---|---|
| Licença MIT, Apache-2.0 ou BSD | Kadō (lógica), Taskee, FreeDIVE, PDF Tools | llama.cpp, llama.rn, whisper.cpp, ONNX Runtime | Image Toolbox, LocalSend, Organic Maps | MoonBase, Ruddarr, MLC LLM, ExecuTorch, LiteRT, LiteRT-LM, AI Edge Gallery, MNN |
| Licença GPL, LGPL, AGPL ou EUPL | openGym (só ideias, reescrito) | nenhuma | Bitwarden, Aegis, KeePassDX, Proton VPN, F-Droid, Droid-ify, Catima, Fossify Gallery, KDE Connect, Seal | Loop Habit Tracker, Readest, Openreads, HeliBoard, Breezy Weather, Hail, Piper (sucessor), NobodyWho |
| Stack integrável em React Native sem reescrever | não aplicável | llama.rn, whisper.rn, onnxruntime-react-native | não aplicável | Flutter, Swift, Tauri e Compose exigem reescrita |
| Funciona em Huawei sem Google | Sim (código próprio) | Sim (CPU; sem serviços Google) | Depende da app; verificado para Organic Maps e Image Toolbox FOSS | não aplicável |

## 8. Por confirmar com o dono

- Repositórios exactos de Prumo, Frog Reader, Ghibli app, EdgeDroid e TinyAI.
- Licença do Wavelet (o repositório público não tem o código da app).
- Se o openGym pretendido é o fork alexpcosta/opengym ou o original DuarteSantos8/openGym (ambos AGPL, segundo o README do fork; a licença do original não foi lida).

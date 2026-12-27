# Motores de IA no telefone: comparação e decisão

Data: 26/12/2026. Contexto: o FDAIE corre sem servidor, num APK React Native (Expo SDK 58, RN 0.88) para Android 7 ou superior, arquitecturas armeabi-v7a e arm64-v8a, incluindo Huawei sem serviços Google (Mate 60 com HarmonyOS 4.2).

Licenças lidas no ficheiro LICENSE de cada repositório (ver docs/INVENTARIO-REPOSITORIOS.md).

## Situação actual no código

- Motor: llama.cpp através do llama.rn 0.13.1 (package.json), carregado com import dinâmico em packages/core/llm.ts.
- Configuração: n_gpu_layers 0, use_mmap ligado, use_mlock desligado, contexto e número de threads calculados pelo aparelho. No app.json, enableOpenCLAndHexagon está a false: a inferência corre só no CPU.
- Modelos: GGUF quantizados Q4_K_M, descarregados do Hugging Face a pedido da pessoa, com a licença mostrada antes: SmolLM2 360M e 1.7B, Qwen2.5 0.5B, 1.5B e 3B, Gemma 3 1B, Llama 3.2 1B e 3B, Phi-4 mini. O ecrã de modelos avalia a compatibilidade pela memória do aparelho.
- Voz: reconhecimento pelo SpeechRecognizer do Android (no aparelho quando isOnDeviceRecognitionAvailable, API 31 ou superior; caso contrário com EXTRA_PREFER_OFFLINE) e fala pelo TextToSpeech do sistema, voz de Portugal quando existe (Voice.kt).

## Comparação dos motores de texto

| Motor | Licença | Ligação a React Native | Custo de integração | Android | Aceleração | Formatos de modelo | Peso no APK |
|---|---|---|---|---|---|---|---|
| llama.cpp com llama.rn (actual) | MIT e MIT | Módulo pronto (llama.rn), já integrado | Nulo: em produção | API 24 ou superior com arm64 e armv7 | CPU com NEON; OpenCL (Adreno) e Hexagon opcionais no llama.rn, hoje desligados | GGUF, todos os modelos abertos comuns | Médio |
| MLC LLM | Apache-2.0 | Sem módulo RN oficial; exige módulo nativo próprio | Alto: compilar cada modelo com TVM e embalar os pesos | arm64 com Vulkan ou OpenCL | GPU (OpenCL, Vulkan) | Pesos compilados por modelo (formato MLC) | Alto |
| ExecuTorch | BSD | react-native-executorch (Software Mansion), não avaliado nesta sessão | Médio a alto: exportar modelos .pte e escolher o backend | arm64 | XNNPACK (CPU), Vulkan, Qualcomm QNN, MediaTek | .pte exportado do PyTorch | Médio |
| LiteRT-LM | Apache-2.0 | Sem módulo RN; ponte Kotlin no módulo ponto | Médio: API Kotlin, modelos prontos da Google | arm64; GPU via OpenCL | CPU, GPU, NPU em alguns chips | .litertlm (Gemma e alguns outros convertidos) | Médio |
| ONNX Runtime | MIT | onnxruntime-react-native | Médio para modelos pequenos; alto para LLM (onnxruntime-genai à parte) | arm64 e armv7 | CPU, XNNPACK, NNAPI (descontinuado no Android 15), QNN | .onnx | Médio |
| MNN | Apache-2.0 | Sem módulo RN; ponte própria | Alto | arm64 e armv7 | CPU, OpenCL, Vulkan | .mnn convertido | Médio |

Notas:
- Huawei Mate 60 (Kirin 9000S): sem Adreno nem Hexagon. A aceleração por OpenCL do llama.rn visa GPU Adreno; no Kirin o caminho seguro é o CPU. LiteRT e MNN têm OpenCL genérico, sem garantia de ganho no Maleoon 910.
- NNAPI está descontinuada desde o Android 15; não deve ser base de uma decisão nova.

## Recomendação para o texto

Manter llama.cpp com llama.rn como motor único.

Motivos:
1. Já integrado e testado no APK; trocar de motor obriga a reescrever packages/core/llm.ts, o ecrã de modelos e a descarga.
2. GGUF cobre todos os modelos que o FDAIE oferece, com licenças claras, e corre em qualquer CPU arm, Huawei incluída.
3. MIT, compatível com o NOTHING.
4. As alternativas só ganham com GPU ou NPU específicos (Adreno, Hexagon, Tensor), que não existem no aparelho principal do dono.

Melhorias dentro do mesmo motor, por ordem:
1. Ligar OpenCL no llama.rn só em aparelhos com GPU Adreno, com n_gpu_layers calculado pelo aparelho e recuo para CPU se falhar.
2. Gramática GBNF para respostas de acção em JSON, em vez de validar o texto depois.
3. Medir tokens por segundo no primeiro arranque e sugerir o modelo adequado.

Reavaliar LiteRT-LM se a Google publicar um módulo React Native oficial ou se o alvo passar a ser Pixel e Samsung com NPU.

## Fala sem rede

| Projecto | Licença | Ligação a React Native | Modelos | Tamanho típico | Português |
|---|---|---|---|---|---|
| SpeechRecognizer do Android (actual) | Parte do sistema | Já integrado (Voice.kt) | Do serviço de voz do aparelho | 0 no APK | Depende do serviço instalado; na Huawei chinesa pode não existir reconhecimento em português sem rede |
| whisper.cpp com whisper.rn | MIT e MIT | Módulo pronto (whisper.rn) | GGML tiny, base, small; multilíngue | tiny cerca de 75 MB, base cerca de 140 MB | Sim, com qualidade aceitável a partir do base |
| TextToSpeech do Android (actual) | Parte do sistema | Já integrado | Vozes do motor instalado | 0 no APK | pt-PT ou pt-BR conforme o motor |
| Piper | MIT no repositório original, parado; sucessor OHF-Voice/piper1-gpl em GPL-3.0 | Sem módulo RN; exige ONNX Runtime e fonemização (espeak-ng, GPL) | Vozes VITS em .onnx | 20 a 60 MB por voz | Há vozes pt-PT e pt-BR |

## Decisão para a fala

1. Reconhecimento: manter o SpeechRecognizer do Android como caminho principal. Acrescentar whisper.rn como opção descarregável (modelo base multilíngue, a pedido da pessoa, como os modelos de texto) para aparelhos sem reconhecimento em português sem rede, caso típico das Huawei sem Google. Licença MIT, mesmo autor e padrão do llama.rn.
2. Fala: manter o TextToSpeech do sistema. Piper fica como referência: a versão mantida é GPL-3.0 e a fonemização depende de espeak-ng (GPL), o que não entra num APK MIT.

## Pontos por confirmar no aparelho

- Tokens por segundo de Qwen2.5 1.5B e Gemma 3 1B no Mate 60 em CPU.
- Disponibilidade de reconhecimento de fala em português sem rede no HarmonyOS 4.2 chinês.
- Memória livre real com o modelo carregado e o NOTHING como app em primeiro plano.

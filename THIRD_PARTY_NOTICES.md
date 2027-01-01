# Avisos de terceiros

Código e dados de terceiros usados neste repositório e nas apps publicadas, com a licença de cada um. As fontes de dados de cada app aparecem em Definições, Fontes e licenças.

Resumo:

| Componente | Onde | Licença | Texto |
|---|---|---|---|
| Pacotes npm de produção (React Native, Expo, llama.rn, tweetnacl e os restantes) | todas as apps | várias (MIT na maioria) | `licencas/NPM.md`, gerado por `node scripts/avisos-npm.mjs` |
| Jakarta Mail (JavaMail para Android) 1.6.7 | Correio, módulo nativo | EPL-2.0 ou GPL-2.0 com a excepção Classpath | abaixo; `licencas/javamail/` |
| OpenLayers 10.11.0 | Mapas (embutido) | BSD-2-Clause | abaixo |
| ol-mapbox-style 13.12.0 | Mapas (embutido) | BSD-2-Clause | abaixo |
| pdf.js (pdfjs-dist) 3.11.174 | PDF (lido do jsDelivr, confirmado por SHA-384) | Apache-2.0; mapas de caracteres da Adobe BSD-3-Clause; letras Foxit e Liberation | abaixo; `licencas/pdfjs/` |
| AndroidX, CameraX, Health Connect, Wear Compose e Tiles | módulo nativo, relógio | Apache-2.0 | abaixo |
| Google Play services (Nearby, Wearable, Base) | módulo nativo, relógio | licença do Android SDK (proprietária) | abaixo |
| Vectores de teste do Noise (cacophony, snow) | só testes (`packages/circle/vectors/`), não entram nas apps | Unlicense; MIT (snow, licença dupla Apache-2.0 ou MIT) | `packages/circle/vectors/README.md` e as duas licenças na mesma pasta |
| Modelos de linguagem e de visão (GGUF) | descarregados pela pessoa, nunca no APK | a de cada modelo, mostrada antes da descarga | `packages/core/llm.ts`, `vision.ts` |

## Jakarta Mail (JavaMail para Android) 1.6.7

Ficheiros: `com.sun.mail:android-mail` e `com.sun.mail:android-activation` 1.6.7, juntos num só jar em `modules/ponto/android/build.gradle`. A licença e o aviso originais seguem dentro desse jar em `META-INF/licencas/jakarta-mail/` e estão também em `licencas/javamail/LICENSE.md` e `licencas/javamail/NOTICE.md` (texto integral, sem alterações). O código não foi modificado.

- Projecto: Jakarta Mail, Eclipse Foundation, https://github.com/eclipse-ee4j/mail
- Licença: Eclipse Public License 2.0, ou GNU General Public License versão 2 com a excepção Classpath (`SPDX-License-Identifier: EPL-2.0 OR GPL-2.0 WITH Classpath-exception-2.0`)
- Código-fonte: https://github.com/eclipse-ee4j/mail (etiqueta 1.6.7)

Aviso do projecto (NOTICE.md), resumido: conteúdo produzido e mantido pelo projecto Jakarta Mail; Jakarta Mail é marca da Eclipse Foundation; o conteúdo pertence aos respectivos autores ou empregadores; pode conter software de cifra sujeito a regras de importação e exportação. O texto integral está em `licencas/javamail/NOTICE.md`.

## OpenLayers 10.11.0 (Mapas)

Ficheiro: `apps/mapas/vendor/openlayers.ts`, gerado por `scripts/vendor-mapa.mjs` a partir de `node_modules/ol/dist/ol.js`, sem alterações.

```
BSD 2-Clause License

Copyright 2005-present, OpenLayers Contributors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## ol-mapbox-style 13.12.0 (Mapas)

Ficheiro: `apps/mapas/vendor/openlayers.ts`, a partir de `node_modules/ol-mapbox-style/dist/olms.js`, sem alterações.

```
Copyright 2016-present ol-mapbox-style contributors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
this list of conditions and the following disclaimer in the documentation
and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## pdf.js 3.11.174 (PDF)

O visualizador lê o `pdfjs-dist` 3.11.174 do jsDelivr (`apps/pdf/viewer.ts`) e confirma o SHA-384 do script e do worker antes de os correr. Não foi modificado. O pacote não traz ficheiro NOTICE.

- Projecto: pdf.js, Mozilla Foundation, https://github.com/mozilla/pdf.js
- Licença: Apache License 2.0, texto integral em `licencas/pdfjs/LICENSE`
- Mapas de caracteres (`cmaps/`): Adobe Systems, BSD-3-Clause, `licencas/pdfjs/cmaps-LICENSE`
- Letras de substituição (`standard_fonts/`): Foxit (dados do PDFium, licença BSD), `licencas/pdfjs/LICENSE_FOXIT`; Liberation (Google e Red Hat, SIL Open Font License 1.1), `licencas/pdfjs/LICENSE_LIBERATION`

## AndroidX, CameraX, Health Connect, Wear Compose e Tiles

Bibliotecas da Google para Android, usadas sem alterações pelo módulo nativo (`modules/ponto/android/build.gradle`) e pelo relógio (`watch/gradle/libs.versions.toml`). Licença: Apache License 2.0 (texto integral em `licencas/pdfjs/LICENSE`, que é a mesma licença, ou em https://www.apache.org/licenses/LICENSE-2.0). Estes artefactos não publicam ficheiros NOTICE.

## Google Play services (Nearby, Wearable, Base)

`com.google.android.gms:play-services-nearby`, `-wearable` e `-base`: software proprietário da Google, distribuído ao abrigo dos termos do Android Software Development Kit (https://developer.android.com/studio/terms). Por isso a versão por omissão não entra no repositório principal do F-Droid (`docs/DISTRIBUICAO-LOJAS.md`).

## FSRS: pesos por omissão do FSRS-5 (Academia FDAIE)

Ficheiro: `apps/academia/logica/fsrs.ts`. O algoritmo foi escrito a partir da descrição pública ("The Algorithm", wiki do fsrs4anki). Os 19 pesos por omissão do FSRS-5 são os publicados pelo projecto ts-fsrs.

- Projecto: ts-fsrs, open-spaced-repetition, https://github.com/open-spaced-repetition/ts-fsrs
- Licença: MIT

```
MIT License

Copyright (c) 2023 Open Spaced Repetition

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Glicko-2 (Academia FDAIE)

Ficheiro: `apps/academia/logica/glicko2.ts`. Escrito a partir do documento público de Mark Glickman, "Example of the Glicko-2 system" (http://www.glicko.net/glicko/glicko2.pdf). Nenhum código copiado.

## mulberry32 e cyrb53 (Academia FDAIE)

Ficheiro: `apps/academia/logica/rng.ts`. Funções de domínio público (mulberry32, de Tommy Ettinger; cyrb53, de bryc).

## Ideias sem código

Anki, AnkiDroid, Lichess, LibreLingo e Brain Workshop (licenças GPL e AGPL) serviram só de referência de mecânicas; nenhum código nem conteúdo destes projectos está neste repositório. Detalhe em `docs/ACADEMIA.md`.

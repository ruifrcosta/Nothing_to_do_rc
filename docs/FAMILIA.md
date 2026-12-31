# Família: desenho, consentimento, segurança e estado

Versão da app: 1.0.0 (apps/familia, pacote com.osam.nothing.familia). Pedido do Rui: uma app para gerir a família e ver o que fazem os filhos (controlo parental, localização, apps), em que tudo é aceite pelos membros.

## 1. Princípios (valem para todo o código)

1. **Consentimento primeiro.** Nada é partilhado sem a pessoa aceitar no próprio telefone, função a função (localização, bateria, avisos de lugares, "cheguei bem", tempo de ecrã, limites, hora de deitar, filtro, pedidos de autorização). Só o próprio membro passa uma função a "aceite": o servidor só aceita essa escrita de quem é dono da linha.
2. **Sempre visível.** Enquanto há alguma coisa partilhada, a notificação "Família" fica no telefone, com "O que partilho" e "Pausar 1 hora". O serviço de limites aparece na lista de Acessibilidade do Android.
3. **Cada pessoa vê o que partilha** (ecrã O que partilho) e pode pausar, parar ou sair a qualquer momento. Numa criança, pausar, parar e sair avisam sempre os responsáveis em vez de serem bloqueados ou escondidos; a criança continua a ver o que está activo.
4. **Nada escondido.** Sem modo invisível, sem leitura de mensagens, sem câmara, sem microfone, sem registo de teclas, sem capturas de ecrã, sem instalação no telefone de outra pessoa sem ela saber. Os adultos nunca são monitorizados sem aceitarem.
5. **Cifra ponta a ponta.** O servidor (Neon) guarda só envelopes cifrados e metadados mínimos de encaminhamento. A localização guarda 7 dias por omissão (1 a 30, escolha do organizador) e apaga-se sozinha; ao sair, os dados da pessoa são apagados.

## 2. O que cada pessoa vê

### Responsável (organizador ou adulto)

* Início: lista da família com o que cada um partilha (lugar combinado, distância, há quanto tempo, bateria), radar com as posições (sem mosaicos, funciona sem rede), pedidos à espera, SOS e "Cheguei bem".
* Perfil de um membro: posição e "Pedir agora" (só com a localização aceite), bateria, "cheguei bem", SOS recente, tempo de ecrã de hoje por app (crianças, só com "uso" aceite), o que partilha e o que está em pausa, pedir novas partilhas (a pessoa decide), "Deixar de pedir tudo", código de verificação, retirar da família (organizador).
* Regras de uma criança: tempo total por dia, por tipo de app, por app (das apps que a criança reportou), sempre permitidas, precisam de autorização, hora de deitar com dias. Mostra que partes a criança aceitou.
* Pedidos: aprovar ou recusar mais tempo (15, 30 ou 60 minutos) ou uma app.
* Lugares: casa, escola, treino, com raio e avisos de chegada e saída.
* Definições: nome, retenção da localização, membros, o que o servidor vê, limites do Android.

### Criança

* Os mesmos ecrãs da família, mais **O que partilho** com cada pedido explicado em linguagem simples: aceitar, recusar, partilhar por iniciativa própria, pausar 1 hora ou até amanhã, parar. Mostra o que falta no Android (acesso ao uso, acessibilidade, localização) com o botão que leva lá.
* **As minhas regras**: as regras combinadas e quanto tempo falta hoje em cada app com limite.
* **Ecrã de limite**: quando o tempo acaba, aparece por cima da app com o motivo ("Acabou o tempo de hoje para YouTube"), "Pedir mais tempo" e "Voltar ao início".
* **Pedidos**: pedir mais tempo, com uma nota.
* Sair da família a qualquer momento (os responsáveis são avisados).

## 3. Consentimento (packages/services/familia/consentimento.ts)

Estados por função: nao_pedido, pedido, aceite, recusado, pausado, terminado.

| Acção | Quem | De | Para | Aviso |
| --- | --- | --- | --- | --- |
| pedir | responsável (a adultos só o organizador, e só funções de adulto) | nao_pedido, recusado (passadas 24 h), terminado | pedido | ao membro |
| retirar_pedido | responsável | qualquer | nao_pedido | ao membro; o telefone dele deixa de partilhar |
| aceitar | o membro | pedido, recusado | aceite | aos responsáveis, se criança |
| oferecer | o membro | qualquer excepto aceite | aceite | idem |
| recusar | o membro | pedido | recusado | idem |
| pausar (até 7 dias, ou sem fim) | o membro | aceite | pausado | idem |
| retomar | o membro | pausado | aceite | idem |
| parar | o membro | aceite, pausado | recusado | idem |
| sair | o membro | qualquer | terminado | idem (sempre, numa criança) |

Funções de adulto: localização, bateria, lugares, checkin. As restantes (uso, limites, deitar, filtro, aprovações) só existem para crianças, também no servidor. "Lugares" só está activa com a localização activa. Uma pausa com hora de fim volta sozinha a aceite. As regras de tempo valem por partes: limites, hora de deitar e autorizações, cada uma só com a sua função aceite (tempo.ts, politicaEfectiva).

Os pedidos dos responsáveis viajam cifrados (kind proposta); o estado aceite, recusado ou pausado fica no servidor (family_consents), escrito só pelo próprio membro, para o servidor recusar dados sem consentimento e para os responsáveis verem as mudanças. O telefone do responsável compara as leituras e notifica (mudancas).

## 4. Segurança

### Chaves e cifra (packages/services/familia/cripto.ts, identidade.ts)

* Cada conta tem um par X25519 da Família no cofre do NOTHING (Android Keystore), com o formato das Conversas. É próprio da Família porque a app autónoma é outra instalação: partilhar a chave das Conversas faria as duas apps no mesmo telefone trocar a chave pública uma da outra. A chave pública fica em family_members.public_key.
* Envelope fam1: o mesmo esquema dos grupos das Conversas (chaves de remetente, docs/CONVERSAS.md, secção 5). Cadeia por membro com HMAC-SHA-512, assinatura Ed25519 por cadeia, distribuição com nacl.box entre chaves de identidade, rotação quando alguém sai, a cada 1000 envios ou 7 dias, reenvio da cadeia a todos de 100 em 100. O cabeçalho autenticado leva a família, o remetente, o tipo (kind), a geração e a posição: o servidor não muda um envelope de família, de autor nem de tipo. O conteúdo é preenchido a múltiplos de 64 bytes.
* A cadeia só fica marcada como entregue depois de o servidor aceitar o envio (um envio recusado volta a levar a cadeia no seguinte).
* Fixação no primeiro uso, como nas Conversas; a chave do organizador vem no próprio convite (lido lado a lado ou enviado pela pessoa), por isso quem entra fixa a chave certa mesmo que o servidor tente outra. Código de verificação de 6 algarismos, igual nos dois telefones. Se uma chave muda, nada dessa pessoa é mostrado nem enviado até confirmar.
* Cópia local (dados recebidos e cadeias) cifrada com uma chave de 32 bytes do cofre (selarLocal).
* As primitivas (HMAC, HKDF, Base64) estão em cripto.ts porque uma app não importa outra; os testes conferem que dão o mesmo que as das Conversas e que o crypto do Node. Proposta: mover kdf.ts e senderkeys.ts das Conversas para packages/services/cripto e usar nos dois lados.

### O que o servidor vê

| Vê | Não vê |
| --- | --- |
| quem pertence a que família, papel, quando entrou e saiu, a chave pública da Família | posições, nomes de lugares, raios |
| o estado de cada função de cada membro (aceite, recusado, pausado e até quando) | nomes de apps, tempos de ecrã, regras |
| de cada envio: tipo (loc, bat, uso, checkin, sos, pedido, decisao, politica, lugar, alerta, pedir_loc, pedir_checkin, proposta, familia), quem, quando, tamanho aproximado | o texto do "cheguei bem", os pedidos, o nome da família |
| o SHA-512 do segredo de cada convite, até ser usado ou expirar | o segredo do convite |

O tipo fica em claro de propósito: permite ao servidor recusar posições, bateria, uso e avisos de lugares de quem não os aceitou, e expirar a localização mais cedo.

### Convites (convite.ts)

Segredo de 16 bytes, papel proposto, nomes, validade (48 h por omissão, 10 minutos a 7 dias), conta e chave do organizador. Vai num código QR gerado no telefone (qr.ts, escrito de raiz e conferido no teste contra outro codificador) e na ligação nothingapp://m/family/join, que a câmara do telefone abre. O servidor guarda só o SHA-512 do segredo e aceita-o uma vez. Máximo 12 pessoas por família e 20 convites abertos.

## 5. Android (modules/ponto/android/src/main/java/expo/modules/ponto/familia)

| Ficheiro | O que faz |
| --- | --- |
| FamiliaModule.kt | Ponte NothingFamilia: estado das autorizações, ligar e parar o serviço, fila, posição agora, eventos de uso, nomes e categorias das apps, regras, atalhos para as Definições |
| FamiliaServico.kt | Serviço em primeiro plano com notificação permanente. Localização pelo fornecedor combinado do Android (FUSED_PROVIDER, Android 12 ou superior, com ou sem serviços Google) ou pela rede e GPS (Huawei pelo HMS Core), uma posição a cada 10 minutos e só depois de 50 metros; bateria só quando muda 5 pontos, a carga muda ou de 30 em 30 minutos; avisos de lugares calculados no telefone; limites sem acessibilidade (ver abaixo) |
| FamiliaGeo (em FamiliaRegras.kt) | Distância e lugares com histerese, igual a geo.ts |
| FamiliaUso.kt | UsageStatsManager com a autorização da própria pessoa: eventos, totais do dia (regra igual a tempo.ts), app à frente, nomes e categorias |
| FamiliaRegras.kt | Decisão de bloquear, igual a tempo.ts (decidir) |
| FamiliaGuarda.kt | Serviço de acessibilidade só com mudanças de janela, sem ler o ecrã (canRetrieveWindowContent false); mostra o ecrã de limite e volta ao início ao toque da criança |
| FamiliaEcra.kt | Ecrã de limite em vista nativa, cores FDAIE |
| FamiliaFila.kt | Fila no armazenamento privado até o JavaScript cifrar e enviar |
| FamiliaArranque.kt | Depois de reiniciar: volta a ligar se havia partilha; sem "Permitir sempre" na localização, mostra uma notificação para retomar com um toque |

### Limites sem ser dono do dispositivo (o que o Android permite)

* Com o serviço de acessibilidade ligado pela criança (ou com ela), a app sabe que app está à frente e mostra o ecrã de limite por cima. Funciona sem modo de dono do dispositivo nem Family Link.
* Sem acessibilidade, com "Mostrar sobre outras apps", o serviço confirma a app à frente de 4 em 4 segundos com o ecrã ligado e mostra o mesmo ecrã.
* Quem desligar a acessibilidade nas Definições do Android desliga os limites. A Família não o impede (impedir exigiria o modo de dono do dispositivo, que apaga o telefone para instalar, ou esconder-se, o que contraria os princípios). A app diz isto nas definições.
* Desinstalar a app também desliga tudo; só um dono do dispositivo o impede.
* A posição e os avisos são guardados pelo serviço nativo e cifrados pelo JavaScript: chegam quando o JavaScript corre (com o NOTHING como ecrã inicial é quase sempre; o serviço avisa o JavaScript a cada posição). Por confirmar no telefone: se o JavaScript responde a esses avisos com a app em segundo plano.

### Filtro de conteúdo (filtro.ts)

Usa a VPN local de bloqueio por DNS do NOTHING com uma lista própria (StevenBlack, só conteúdo para adultos, MIT), descarregada no telefone. Só com a função "filtro" aceite; o ícone da chave aparece na barra.

## 6. Sincronização (packages/services/familia/familia.ts)

Ao abrir, ao voltar à frente, de 2 em 2 minutos com a app à frente e quando o serviço junta uma posição: membros e consentimentos; chave publicada; chaves fixadas; envelopes novos decifrados, validados (carga.ts, validar) e juntos à cópia local com as regras de quem pode enviar o quê (uma política vinda de uma criança é ignorada); retenção; o que este telefone tem de fazer (regras da criança, funções retiradas, pedidos de localização respondidos só com a localização aceite, tempo de ecrã de 30 em 30 minutos); fila do serviço; serviço ligado só com funções aceites. Quem entra só lê o que é enviado depois de entrar; o organizador volta a enviar o nome e os lugares quando vê uma pessoa nova.

No launcher, com a app autónoma Família instalada, o launcher não sincroniza nem liga o serviço (é a autónoma que trata), para não haver dois serviços.

## 7. FDAIE (apps/familia/tools.ts)

| Ferramenta | Risco | O que faz |
| --- | --- | --- |
| familia.localizacao.ver | leitura | Onde está alguém, só se partilha |
| familia.tempo.ver | leitura | Tempo de ecrã de hoje de uma criança, só se partilha |
| familia.resumo.ver | leitura | Quem está, o que partilho, pedidos à espera |
| familia.checkin.enviar | externo, com confirmação | "Cheguei bem" à família |
| familia.pedido.enviar | externo, com confirmação | Pedir a localização actual a alguém que a partilha |

## 8. Ficheiros

* apps/familia: index.tsx (módulo family, cartão do início), inicio.tsx, conta.tsx, convites.tsx, membro.tsx, partilha.tsx, regras.tsx, lugares.tsx, pedidos.tsx, mapa.tsx, definicoes.tsx, comum.tsx, tools.ts, package.json.
* packages/services/familia: tipos.ts, consentimento.ts, convite.ts, cripto.ts, carga.ts, geo.ts, tempo.ts, qr.ts (lógica pura); identidade.ts, servidor.ts, nativo.ts, filtro.ts, avisos.ts, familia.ts.
* modules/ponto/familia.ts e packages/native/familia.ts (ponte); Kotlin em modules/ponto/android/.../familia; recursos res/drawable/ic_familia.xml, res/xml/familia_guarda.xml, res/values/familia_strings.xml.
* db/neon/012_familia.sql (não aplicada); fastlane/textos/familia.json.
* Testes: __tests__/familia-consentimento, -convite, -cripto, -carga, -geo, -tempo, -qr, -sincronizar.

## 9. Linhas em ficheiros partilhados (aplicadas)

Estado a 31/12/2026: tudo o que esta secção lista está aplicado. Na versão para a Play Store, além de retirar a guarda, o plugin substitui o tipo do serviço por `location` (sem `specialUse`). A lista 'familia' fica registada nos dados do bloqueio (setListaFamilia em packages/services/adblock/store.ts), para applyLists a manter. O servidor DNS "Cloudflare para famílias" (1.1.1.3 e 1.0.0.3) é uma opção do bloqueio. Testes: __tests__/familia-manifesto.test.ts.


package.json da raiz, em dependencies: `"@nothing/app-familia": "1.0.0",` (o `npm install` cria a ligação em node_modules).

launcher/apps.ts, depois de `import '@nothing/app-ficheiros';`: `import '@nothing/app-familia';`

modules/ponto/expo-module.config.json, em android.modules: `"expo.modules.ponto.familia.FamiliaModule"`.

modules/ponto/android/src/main/AndroidManifest.xml:

```xml
<!-- Família: partilha com consentimento (docs/FAMILIA.md). -->
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />
<uses-permission android:name="android.permission.PACKAGE_USAGE_STATS" tools:ignore="ProtectedPermissions" />
<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
<!-- dentro de <application> -->
<service android:name="expo.modules.ponto.familia.FamiliaServico" android:exported="false"
    android:label="@string/familia_servico_label" android:foregroundServiceType="location|specialUse">
    <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Limites de tempo e bateria partilhados com a família, com consentimento" />
</service>
<service android:name="expo.modules.ponto.familia.FamiliaGuarda" android:exported="true"
    android:label="@string/familia_guarda_label" android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
    <intent-filter><action android:name="android.accessibilityservice.AccessibilityService" /></intent-filter>
    <meta-data android:name="android.accessibilityservice" android:resource="@xml/familia_guarda" />
</service>
<receiver android:name="expo.modules.ponto.familia.FamiliaArranque" android:exported="false">
    <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
    </intent-filter>
</receiver>
```

plugins/withSolo.js: retirar das outras apps autónomas os componentes `['service', 'familia.FamiliaServico']`, `['service', 'familia.FamiliaGuarda']`, `['receiver', 'familia.FamiliaArranque']` e as permissões FOREGROUND_SERVICE_LOCATION, ACCESS_BACKGROUND_LOCATION e PACKAGE_USAGE_STATS, excepto com `NOTHING_APP=familia`; na Família, manter SYSTEM_ALERT_WINDOW (hoje em PERMS_LAUNCHER) e o bloqueio por DNS (`adBlock` verdadeiro também para 'familia', para o filtro).

plugins/withPlayPolicy.js (versão Play): retirar FamiliaGuarda (a Play só aceita a acessibilidade para ajudar pessoas com deficiência; fica a reserva por "Mostrar sobre outras apps") e confirmar na política da Play os requisitos das apps de acompanhamento de crianças (declaração isMonitoringTool, divulgação da localização em segundo plano) antes de publicar. Sem FOREGROUND_SERVICE_SPECIAL_USE (retirada na Play), o serviço só arranca com a localização.

app.json, plugin expo-location: `"locationAlwaysPermission": "A Família usa a localização em segundo plano só se aceitar partilhá-la, com uma notificação sempre visível."` e `"isAndroidBackgroundLocationEnabled": true`.

Avisos com a app à frente: o tratador global de expo-notifications é o das Conversas (apps/chat/notificacoes.ts) e só mostra `app === 'chat' || app === 'fasting'`; juntar `app === 'family'` (ou passar o tratador para packages/services). Na app autónoma a Família define o seu.

AdBlock (packages/services/adblock/store.ts, applyLists): juntar a lista 'familia' quando existir (por exemplo `...(meta.familia?.domains ? ['familia'] : [])`); hoje uma mudança nas listas de anúncios tira a lista da família até a Família voltar a aplicá-la. AdBlockVpnService.kt e AdBlockModule.kt: um servidor DNS de família ("familia": 1.1.1.3 e 1.0.0.3, Cloudflare for Families) como camada extra.

Ícones (assets/module-icons/family*.png, modules.json, assets/icones/family*.png): o teste icones.test.ts pede a app "family" na lista do plugin.

## 10. Migração (escrita, NÃO aplicada)

db/neon/012_familia.sql, depois de 001 e 006 (o número 012 porque 010 e 011 estão reservados por outros trabalhos). Cria families, family_members (com public_key), familia_private.invites, family_consents, family_items, as funções family_create, family_invite_create, family_join, family_leave, family_remove_member, family_publish_key, family_set_consent, family_set_retention, family_purge_expired, os gatilhos que conferem papel, consentimento, limite de envios (400 por hora) e expiração, e alarga profiles_select a quem partilha uma família. Depois de aplicar: Consola, Data API, Refresh schema cache. Para apagar à hora certa, agendar `select public.family_purge_expired()` (pg_cron, se existir); sem isso, cada envio apaga até 50 linhas expiradas.

## 11. O que precisa do telefone

* Partilha com o ecrã desligado e o JavaScript em segundo plano (Samsung, Huawei, Xiaomi com poupança de bateria).
* Fornecedor combinado num Huawei sem serviços Google (deve cair na rede pelo HMS Core).
* Ecrã de limite por cima de jogos em ecrã completo e ao voltar ao início.
* Reinício: notificação para retomar sem "Permitir sempre".
* Filtro por DNS ao mesmo tempo que o bloqueio de anúncios.

## 12. Limites conhecidos

* Um telefone por conta (como nas Conversas); outro telefone ou reinstalar muda a chave e a família confirma de novo.
* Quem entra não vê o histórico anterior; as políticas e os lugares enviados por um responsável ficam no telefone dele e de quem os recebeu (reinstalar perde a cópia local).
* O mapa é um radar; o mapa completo abre nos Mapas do NOTHING (ou no OpenStreetMap). Proposta: mover apps/mapas/MapView.tsx para packages/services/geo para o usar aqui.
* Sem remetente selado: o servidor sabe quem envia e de que tipo.

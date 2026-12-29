# Bloqueio de anúncios

O NOTHING bloqueia anúncios e rastreadores de duas formas:

1. **Em todo o telefone**, por DNS, com uma VPN local (só no APK do GitHub, das lojas alternativas e da NOTHING Store).
2. **Dentro das páginas abertas no NOTHING** (Navegador, páginas abertas pelas apps, leitor de vídeo), em todas as versões.

O ecrã fica em Definições, Bloqueio de anúncios (também em `nothingapp://m/adblock`, no mosaico das Definições rápidas e nas definições do Navegador).

## Limites

Nenhum bloqueador consegue retirar 100% dos anúncios. O ecrã diz isto à pessoa, com os motivos:

- **Anúncios servidos pelos mesmos servidores do conteúdo** não podem ser separados pelo nome: anúncios dentro dos vídeos do YouTube, publicações patrocinadas do Instagram e do Facebook, anúncios de alguns jogos.
- **DNS cifrado próprio**: apps que fazem as suas consultas por DNS sobre HTTPS (alguns navegadores, por exemplo) passam ao lado do bloqueio.
- **DNS privado do Android**: tem de estar em Automático ou Desligado. Com um nome de servidor (modo estrito), o Android envia as consultas directamente para esse servidor. O ecrã detecta este caso e mostra um aviso.
- **Uma VPN de cada vez**: o Android só permite uma. Se a pessoa ligar outra VPN, o bloqueio desliga-se (onRevoke) e o ecrã explica porquê.
- **Consultas DNS por TCP** (respostas muito grandes) não são tratadas: o túnel só lê UDP. É raro em consultas normais.
- Alguns sites e apps deixam de funcionar quando os seus servidores de anúncios ou de medição são bloqueados. A pessoa junta o domínio aos permitidos.

## Como funciona o bloqueio em todo o telefone

Ficheiros: `modules/ponto/android/src/main/java/expo/modules/ponto/AdBlockDns.kt`, `AdBlockVpnService.kt`, `AdBlockModule.kt`, `AdBlockTile.kt`.

- `AdBlockVpnService` é um `VpnService` (sem root), no modelo do DNS66 e do personalDNSfilter. A interface virtual tem o endereço `10.111.222.1/24` e o servidor DNS virtual `10.111.222.2` (em IPv6, `fd00:a11:b10c::1/64` e `fd00:a11:b10c::2`). A **única rota** da VPN é o endereço do servidor virtual (`/32` e `/128`): o resto do tráfego segue pela rede normal, sem passar pelo NOTHING.
- O Android envia as consultas DNS para o servidor virtual. O serviço lê os pacotes do descritor do túnel (`Os.poll` e `Os.read`, com um pipe para parar), e `DnsRelay` (`AdBlockDns.kt`) trata cada um:
  - pacotes IPv4 e IPv6 com UDP para a porta 53; fragmentos, TCP e cabeçalhos de extensão IPv6 são ignorados;
  - lê a primeira pergunta (nome e tipo);
  - **bloqueado**: responde logo com `0.0.0.0` (tipo A) ou `::` (AAAA), TTL de 60 segundos, ou sem dados para os outros tipos (HTTPS, SVCB). Há também o modo NXDOMAIN (`setMode`);
  - **permitido**: reencaminha para o servidor DNS escolhido por um `DatagramSocket` protegido com `VpnService.protect()` (o pedido não volta a entrar no túnel), com tempo limite de 4 segundos e até três servidores. Sem resposta, devolve SERVFAIL para a app não ficar à espera;
  - a resposta volta ao túnel num pacote com origem e destino trocados e somas de controlo IP e UDP calculadas (a soma UDP é obrigatória em IPv6).
- **Procura**: `DomainSet` guarda as listas como hashes FNV-1a de 64 bits ordenados, cerca de 8 bytes por domínio, com procura binária. Um nome fica bloqueado se ele ou um dos pais estiver na lista (`ads.exemplo.com` cai com `exemplo.com`); o domínio de topo sozinho nunca conta. A lista de permitidos ganha sempre e também cobre subdomínios.
- **Servidor DNS**: Do sistema (servidores das redes reais, nunca os da própria VPN), Cloudflare (1.1.1.1), Quad9 (9.9.9.9) ou AdGuard DNS (94.140.14.14).
- **Serviço em primeiro plano** com aviso permanente ("Bloqueio de anúncios ligado", bloqueados hoje e botão Desligar). No Android 14 ou superior usa o tipo `specialUse` com o subtipo "Bloqueio de anúncios por DNS". A VPN é marcada como não paga (`setMetered(false)`), para o Android continuar a ver o Wi-Fi como Wi-Fi.
- **Autorização**: `VpnService.prepare` e o diálogo do Android, aberto a partir da actividade actual (`prepare()` no JavaScript resolve `true` quando a pessoa aceita).
- **Ligar ao arrancar o telefone**: pela opção VPN sempre activa do Android (o ecrã abre essas definições). O serviço aceita o arranque pelo sistema.
- **Mosaico** "Bloquear anúncios" nas Definições rápidas: liga e desliga; se a VPN ainda não foi autorizada, abre o ecrã do bloqueio.

## Listas

Descarregadas no telefone (não vêm dentro da app), lidas em `packages/services/adblock/lists.ts` e guardadas pelo módulo nativo em `files/adblock/<id>.txt`, um domínio por linha.

| Lista | Licença | Por defeito | Fonte |
| --- | --- | --- | --- |
| StevenBlack hosts, unificada | MIT | ligada | https://github.com/StevenBlack/hosts |
| HaGeZi Multi PRO (domínios para procura com pais) | GPL 3.0 | desligada | https://github.com/hagezi/dns-blocklists |
| 1Hosts Lite | MPL 2.0 | desligada | https://github.com/badmojr/1Hosts |

As licenças foram confirmadas nos repositórios (ficheiros LICENSE e cabeçalhos das listas). As listas são dados descarregados pelo telefone da pessoa, não redistribuídos pelo NOTHING; os créditos aparecem no ecrã do bloqueio e em Fontes e licenças.

- **Lista mínima** incluída na app (`BUILTIN`, cerca de 120 servidores de anúncios e rastreio muito comuns), escrita como lista `base` antes da primeira transferência. Funciona logo que a pessoa liga o bloqueio.
- **Formatos aceites**: hosts (`0.0.0.0 nome`, `127.0.0.1 nome`), um domínio por linha, `*.domínio` e `||domínio^`. Comentários (`#`, `!`), localhost e endereços IP são ignorados.
- **Validação**: o ficheiro tem de ter mais de 1 KB e menos de 40 MB, não pode ser uma página HTML e tem de ter um número mínimo de domínios (20 000 na StevenBlack, 50 000 nas outras). Uma lista inválida fica registada com o erro e a anterior continua em uso.
- **Compactação**: subdomínios cujo pai já está na lista são retirados (a procura com pais já os cobre). A StevenBlack passa de cerca de 85 000 para 47 000 linhas.
- **Actualização**: automática uma vez por semana, ao abrir o NOTHING, por defeito só em Wi-Fi (rede sem custo, sem contar a VPN). "Actualizar agora" usa qualquer rede. Depois de uma falha, nova tentativa automática só seis horas depois.

## Bloqueio dentro das páginas do NOTHING

Ficheiro: `packages/services/adblock/web.ts`. Usado em `apps/navegador/index.tsx`, `page.tsx` e `video.tsx`.

- Navegações da página e janelas novas (`onShouldStartLoadWithRequest`, `onOpenWindow`) para domínios da lista mínima, das listas descarregadas (`isBlocked` no módulo nativo) e não permitidos são recusadas.
- Filtro visual injectado antes do conteúdo (`injectedJavaScriptBeforeContentLoaded`): esconde contentores de anúncios comuns (AdSense, GPT, Taboola, Outbrain, barras fixas de anúncio), esconde iframes de domínios de anúncios, retira elementos fixos marcados como anúncio e recusa `window.open` sem toque da pessoa. Sem ligações a servidores.
- Os pedidos de imagens e scripts dentro da página só são travados pelo bloqueio em todo o telefone.
- A pessoa pode desligar esta parte no ecrã do bloqueio.

## Versão da Play Store e apps autónomas

A política Device and Network Abuse da Google proíbe apps que bloqueiam ou interferem com anúncios de outras apps. Por isso:

- `plugins/withPlayPolicy.js` retira do manifesto final o `AdBlockVpnService`, o `AdBlockTile` e a permissão `FOREGROUND_SERVICE_SPECIAL_USE`.
- No JavaScript, `systemWideAvailable()` devolve falso quando `CANAL === 'play'` (e quando o serviço não está no manifesto). O ecrã mostra só o bloqueio dentro das páginas do NOTHING, que continua activo.
- `plugins/withSolo.js` retira o serviço e o mosaico das apps autónomas, excepto da app Navegador (`NOTHING_APP=navegador`, ou `adBlock` nas opções do plugin).

## Privacidade

- As consultas DNS são tratadas no telefone. Nenhum registo de navegação sai do aparelho e o NOTHING não tem servidor para isto.
- Ficam guardados só contadores (consultas, bloqueados hoje e no total) e os 200 domínios mais bloqueados, nas preferências da app, neste aparelho. "Repor os contadores" apaga-os.
- As consultas permitidas seguem para o servidor DNS escolhido, como aconteceria sem o bloqueio.

## Testes

- `__tests__/adblock.test.ts`: leitura das listas, validação, compactação, procura com pais, permitidos, actualização com o módulo nativo simulado, bloqueio nas WebViews e regras do manifesto.
- `AdBlockDns.kt` é Kotlin sem Android e foi testado na JVM com `kotlinc`: leitura de pacotes IPv4 e IPv6, respostas A, AAAA, HTTPS, NXDOMAIN e SERVFAIL, somas de controlo (incluindo o exemplo da RFC 1071), conjunto de domínios com a lista StevenBlack real (85 523 domínios, 200 000 procuras em menos de 100 ms) e reencaminhamento para um servidor DNS local.
- O serviço VPN, o diálogo de autorização, o aviso, o mosaico e o DNS privado só se verificam num telefone.

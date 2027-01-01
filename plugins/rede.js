// Tráfego sem cifra (http://): só onde é mesmo preciso, pela configuração de segurança de rede do Android
// (res/xml/network_security_config.xml), em vez de o permitir a toda a app (usesCleartextTraffic).
//
// Regra: nenhuma app aceita http, excepto
//   DESENVOLVIMENTO  o servidor do Metro no próprio telefone ou no emulador (compilações de teste);
//   QUALQUER         módulos que abrem endereços http escolhidos pela pessoa ou por terceiros, que não se podem
//                    listar de antemão. Uma app com um destes módulos aceita http em qualquer endereço; o launcher
//                    tem todos os módulos e fica nesse caso.
// As outras apps (Bíblia, Notas, Saúde, ...) só falam https: uma página http aberta no visualizador mostra a opção de
// tentar por https ou abrir no navegador do telefone (packages/services/web/page.tsx).

const DESENVOLVIMENTO = {
  dominios: ['localhost', '127.0.0.1', '10.0.2.2', '10.0.3.2'],
  motivo: 'Servidor de desenvolvimento do Metro (adb reverse e emuladores). Só o próprio aparelho.',
};

/** Módulo para a razão de precisar de http em endereços que não se podem listar. */
const QUALQUER = {
  music: 'Rádio: muitas estações do Radio Browser só emitem por http (url_resolved), em milhares de servidores diferentes.',
  audio: 'Música: episódios de podcast cujo ficheiro só existe em http, em servidores de cada podcast.',
  browser: 'Navegador: a pessoa pode abrir qualquer sítio http e o router ou aparelhos da rede de casa (http://192.168.x.x).',
  news: 'Notícias: fontes RSS juntadas pela pessoa que só existem em http.',
};

/** Plano de rede de uma app autónoma (modulos) ou do launcher (modulos null: tem todos os módulos). */
function planoRede(modulos) {
  const lista = modulos == null ? Object.keys(QUALQUER) : modulos.filter((m) => QUALQUER[m]);
  return { qualquer: lista.length > 0, motivos: lista.map((m) => `${m}: ${QUALQUER[m]}`), dominios: DESENVOLVIMENTO.dominios };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/--/g, '- -');

function xmlRede(plano) {
  const motivos = plano.qualquer ? plano.motivos.map((m) => `    ${esc(m)}`).join('\n') : '    Nenhum módulo desta app precisa de http: só https.';
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Gerado por plugins/withRedeSegura.js a partir de plugins/rede.js. Não editar à mão.
  http em qualquer endereço: ${plano.qualquer ? 'sim' : 'não'}
${motivos}
  http nos endereços de desenvolvimento: ${esc(DESENVOLVIMENTO.motivo)}
-->
<network-security-config>
  <base-config cleartextTrafficPermitted="${plano.qualquer ? 'true' : 'false'}">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <domain-config cleartextTrafficPermitted="true">
${plano.dominios.map((d) => `    <domain includeSubdomains="false">${d}</domain>`).join('\n')}
  </domain-config>
</network-security-config>
`;
}

module.exports = { DESENVOLVIMENTO, QUALQUER, planoRede, xmlRede };

# Dados do NOTHING

Camada de ciência de dados do NOTHING: modelos analíticos e preditivos sobre as métricas das apps, leituras em português que aprendem com a pessoa, e auto-análise da própria app com correcção segura. Tudo o que diz respeito à pessoa é calculado no telefone.

## Peças

| Ficheiro | O que faz |
|---|---|
| `packages/services/dados/metrics.ts` | Registo de métricas: cada app regista as suas séries (`registerMetric`). |
| `packages/services/dados/models.ts` | Modelos em TypeScript puro (sem dependências). |
| `packages/services/dados/insights.ts` | Motor de leituras: corre os modelos, ordena, escreve o texto, guarda o dia, aprende com a pessoa. |
| `packages/services/dados/saude-app.ts` | Auto-análise da app: estabilidade, ecrãs lentos, versões, modo seguro, correcções com Desfazer. |
| `packages/services/dados/fontes.ts` | Métricas do próprio NOTHING: apps abertas, falhas da app, tempo de arranque. |
| `packages/services/dados/format.ts`, `exportar.ts` | Números e datas em português; exportação em CSV. |
| `launcher/dados/` | App Dados no launcher: ecrã principal, detalhe de cada métrica, Estado do sistema, Como funciona. |
| `db/neon/007_diag_analise.sql` | Vistas de análise sobre `diag.events` e papel de leitura. Escrito, não aplicado. |
| `scripts/diagnostico.mjs`, `.github/workflows/diagnostico.yml` | Relatório diário do diagnóstico no GitHub. |

## Como uma app regista uma métrica

```ts
import { registerMetric } from '@nothing/services/dados/metrics';

registerMetric({
  id: 'saude.agua.ml', label: 'Água', unit: 'ml', app: 'saude', daily: 'sum', higherIsBetter: true,
  read: async (days) => pontosDosUltimosDias(days), // [{ t, v }], mais antigos primeiro, nunca lança erro
});
```

`daily` diz como juntar vários pontos do mesmo dia: `sum` (água, passos), `mean` (humor), `max`, `last` (peso). Uma app pode juntar um campo opcional `goal` (número ou função) com o objectivo diário; o objectivo que a pessoa escreve no ecrã Dados tem prioridade.

## Modelos

Todos devolvem `{ ok: false, reason: 'dados insuficientes', have, need }` quando há poucos dados. Nenhum modelo inventa valores.

| Modelo | Método | Mínimo |
|---|---|---|
| Agregação diária | Por dia local, conforme `Metric.daily`. Dias sem dados ficam de fora (não contam como zero). | 1 ponto |
| Tendência | Nível por média exponencial (EWMA); direcção por regressão linear. Só diz "sobe" ou "desce" quando o intervalo de 95% do declive não inclui zero. | 7 dias |
| Mudança de nível | Ponto que melhor separa a série em dois blocos (estatística t de Welch), com limiar 3,5 e blocos de 5 dias. | 10 dias |
| Fora do habitual | z robusto: 0,6745 (x menos mediana) / MAD, limiar 3,5. Não se deixa enganar pelo próprio valor extremo. | 10 dias |
| Dia da semana | Efeito de cada dia em relação à média; força = parte da variância explicada. | 3 de cada dia, em 5 dias da semana |
| Previsão a 7 dias | Regressão linear com efeito do dia da semana (quando a força passa 0,2) e intervalo de previsão de 95%. Sem tendência significativa usa a média. Valores sempre positivos nunca dão previsões negativas. | 7 dias |
| Qualidade do modelo | Erro absoluto médio (MAE) da previsão do dia seguinte nos últimos 14 dias, comparado com repetir o dia anterior. | 21 dias |
| Correlação | Pearson e Spearman, alinhadas por dia, no mesmo dia e com um dia de desfasamento; p pela transformação de Fisher. Com várias métricas, o limiar de p divide 0,05 pelo número de comparações. Mostra sempre o aviso de que correlação não quer dizer causa. | 14 dias em comum |
| Regressão logística | Variáveis normalizadas, descida do gradiente em lote com penalização L2. | 20 exemplos e as duas classes |
| Objectivo de hoje | Com 21 ou mais dias: logística (ontem atingiu, taxa da semana anterior, fim-de-semana, ontem em relação ao objectivo). Com 7 a 20: frequência alisada. Intervalo de Wilson. Para métricas somadas no dia: o que a pessoa costuma juntar depois desta hora. | 7 dias |

## Leituras e aprendizagem com a pessoa

1. `getInsights()` lê todas as métricas, corre os modelos e cria leituras de sete tipos: tendência, mudança, fora do habitual, previsão, dia da semana, relação e objectivo.
2. Cada leitura tem tamanho do efeito e confiança (0 a 1). A ordem é tamanho x (0,25 + 0,75 x confiança) x peso do tipo. No máximo duas leituras por métrica e doze no total.
3. O resultado fica guardado por dia; volta a ser calculado quando muda o dia, as métricas ou um objectivo.
4. Tocar numa leitura regista "aberto"; Dispensar regista "dispensado". O peso de cada tipo é (1 + abertas) / (1 + dispensadas), entre 0,3 e 2, com esquecimento de metade a cada 30 dias. Uma leitura dispensada não volta durante 7 dias. Em Como funciona pode apagar-se o que foi aprendido.
5. Com o modelo local do FDAIE pronto, as três primeiras leituras podem ser reescritas de forma mais natural. A frase do modelo só é aceite se não trouxer números novos, não tiver travessões e mantiver o aviso das correlações (`safeRewrite`). Sem modelo fica o texto feito por regras.

## Privacidade

- Valores, modelos e leituras ficam no SQLite e no armazenamento do telefone (tabelas `dados_*`, chaves `dados:*`).
- Só sai do telefone o CSV que a pessoa escolher partilhar pela folha de partilha do sistema.
- A auto-análise local não envia nada. O envio de relatórios de erros continua a ser o de `packages/core/telemetry.ts`, só com autorização em Definições, Sobre, Registo de erros.

## Ciclo de auto-análise, de ponta a ponta

1. **Recolha no telefone.** `startAppHealth()` (chamado pela app Dados no arranque) ouve o registo de erros (fronteiras de erro de cada app e erros globais, atribuídos ao ecrã aberto quando são fatais), as medições de desempenho (ecrãs lentos acima de 1,5 s, bloqueios do JavaScript, arranque) e copia da fila local da telemetria as falhas nativas, os ANR, as saídas por falta de memória e os erros de rede. Guarda em `dados_app` com a versão da app e uma assinatura do erro. Retenção: 30 dias.
2. **Análise no telefone.** `runSelfCheck()` corre 30 segundos depois do arranque, de 6 em 6 horas e ao abrir Estado do sistema. Calcula o índice de estabilidade de cada app (100 / (1 + penalização / máximo de 20 e das aberturas)), ecrãs lentos (mediana e percentil 90), falhas por versão, erros mais frequentes, memória livre e arranque típico.
3. **Correcção segura e reversível.** Uma app com 2 falhas em 24 horas passa a modo seguro (`getSafeMode`, `useSafeMode`, `setSafeMode`) e as suas caches são limpas, com cópia guardada. Cada correcção fica em `dados_remediacao` e tem Desfazer no ecrã Estado do sistema. Depois de desfazer, só contam falhas novas. O modo seguro automático desliga-se ao fim de 7 dias sem falhas. O modo ligado à mão nunca é mexido. Módulos do sistema (global, rede, nativo, ecrã inicial) nunca recebem modo seguro.
4. **Envio, só com autorização.** Os eventos vão para `diag.events` no Neon pela função `diag` (005), como antes.
5. **Análise no servidor.** As vistas de `007_diag_analise.sql` calculam falhas por versão (com a percentagem de instalações sem falhas), falhas por app e ecrã, erros principais por assinatura (a mesma regra do telefone), regressões entre as duas últimas versões, ecrãs lentos e arranque por versão.
6. **Relatório diário.** O workflow Diagnóstico (todos os dias às 06:30 UTC, ou à mão) lê as vistas com um utilizador só de leitura, escreve o relatório no resumo da execução e actualiza a issue aberta com a etiqueta "diagnóstico" (cria-a se não houver). O relatório propõe correcções por regras (valores em falta, rede, memória, ANR, falhas nativas, ecrãs lentos, arranque mais lento, regressões).
7. **Correcção do código, sempre com revisão.** Nada altera o código sozinho. Cada proposta passa a pull request, verificação (`Verificar contribuição`) e revisão.

### Para as apps usarem o modo seguro

```ts
import { useSafeMode, moduleCacheKey, registerCacheCleaner } from '@nothing/services/dados/saude-app';

const seguro = useSafeMode('musica'); // true: desligar animações pesadas, pré-carregamentos, modelo local
save(moduleCacheKey('musica', 'capas'), dados); // caches que a auto-análise pode limpar sem perder dados
registerCacheCleaner('musica', async () => { /* apagar ficheiros de cache próprios */ });
```

Só as chaves criadas com `moduleCacheKey` e os limpadores registados são apagados. Dados da pessoa nunca.

## O que o Rui tem de fazer

1. **Aprovar e aplicar `db/neon/007_diag_analise.sql`** no projecto Neon "FDAIE" (sweet-mouse-89340748), como `neondb_owner`, no SQL Editor. Não altera nem apaga dados: cria três funções de texto, seis vistas e o papel `diag_leitor` sem login. Foi validado numa base PostgreSQL local de teste; nada foi corrido na base real.
2. **Criar o utilizador de leitura** (no SQL Editor, com uma palavra-passe forte escolhida por si):
   ```sql
   create role diag_relatorio login password '<palavra-passe forte>' in role diag_leitor;
   alter role diag_relatorio set default_transaction_read_only = on;
   alter role diag_relatorio set statement_timeout = '30s';
   ```
3. **Criar o segredo `NEON_DIAG_URL`** no GitHub (Settings, Secrets and variables, Actions) com a cadeia de ligação desse utilizador: `postgresql://diag_relatorio:<palavra-passe>@<endpoint>/neondb?sslmode=require`.
4. Correr o workflow Diagnóstico à mão uma vez (Actions, Diagnóstico, Run workflow) e confirmar a issue "Diagnóstico diário do NOTHING".

Sem o segredo, o workflow termina sem erro e diz no resumo que não correu.

## Limites

- As previsões são estimativas com incerteza, para a pessoa e para a app; não são conselhos médicos.
- Correlações não provam causa; com poucas semanas de dados aparecem poucas ou nenhumas.
- A logística e a regressão linear são modelos simples, escolhidos por serem estáveis com poucos dados e explicáveis. Modelos maiores precisariam de muito mais histórico.
- O índice de estabilidade depende das aberturas registadas pela aprendizagem no aparelho; com a aprendizagem desligada, as falhas pesam mais.
- O modo seguro só tem efeito nas apps que o lêem (`useSafeMode`). Até lá, a correcção automática limita-se a limpar as caches dessa app.
- Eventos enviados antes desta versão não têm `data.screen` em todas as falhas; a vista por ecrã fica mais completa com o tempo.
- A auto-correcção nunca muda código, permissões nem definições do Android.

-- 007: análise do diagnóstico (só leitura), projecto Neon "FDAIE" (sweet-mouse-89340748).
--
-- ESTADO: escrito, NÃO aplicado. Aplicar só com a aprovação do Rui, como neondb_owner, no SQL Editor do Neon
-- (ou psql). Não altera nem apaga dados: cria uma função de assinatura de erros, seis vistas agregadas
-- sobre diag.events e um papel de leitura sem login.
--
-- Para que serve: o workflow .github/workflows/diagnostico.yml (scripts/diagnostico.mjs) lê estas vistas
-- uma vez por dia e escreve um relatório no GitHub (resumo da execução e uma issue "diagnóstico").
-- As vistas não mostram install_id, aparelho nem pilhas completas: só contagens, taxas e assinaturas.
--
-- Depois de aplicar, o Rui cria o utilizador de leitura e o segredo (passos em docs/DADOS.md):
--   create role diag_relatorio login password '<palavra-passe forte>' in role diag_leitor;
--   alter role diag_relatorio set default_transaction_read_only = on;
--   alter role diag_relatorio set statement_timeout = '30s';
-- e guarda a cadeia de ligação desse utilizador no segredo NEON_DIAG_URL do repositório.

-- Assinatura de um erro, igual à de packages/services/dados/saude-app.ts (errorSignature): primeira linha da
-- mensagem e as duas primeiras linhas úteis da pilha, sem endereços, números de linha e coluna nem números soltos.
create or replace function diag.limpar_linha(s text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(s, ''),
    'https?://\S+', '', 'g'), '0x[0-9a-fA-F]+', '#', 'g'), ':\d+(:\d+)?', '', 'g'), '\d+', '#', 'g'), '\s+', ' ', 'g'))
$$;

create or replace function diag.assinatura(message text, stack text) returns text
language sql immutable parallel safe set search_path = pg_catalog, diag as $$
  with msg as (select btrim(split_part(coalesce(message, ''), E'\n', 1)) as first),
  linhas as (
    select diag.limpar_linha(l) as l, n
    from msg, unnest(string_to_array(coalesce(stack, ''), E'\n')) with ordinality as t(l, n)
    where btrim(l) <> '' and btrim(l) <> msg.first
    order by n
    limit 2
  )
  select left(array_to_string(array_remove(array[left(diag.limpar_linha((select first from msg)), 120)] ||
    coalesce((select array_agg(l order by n) from linhas), '{}'::text[]), ''), ' | '), 300)
$$;

-- Versões ordenadas como números (1.0.30 depois de 1.0.9); versões sem formato x.y.z ficam no fim.
create or replace function diag.ordem_versao(v text) returns int[]
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case when v ~ '^\d+(\.\d+){0,3}$' then string_to_array(v, '.')::int[] else array[-1] end
$$;

-- 1. Falhas por versão (30 dias): instalações, falhas (fecho da app ou de um ecrã), percentagem de instalações
--    sem falhas, ANR e erros globais (apanhados sem fechar nada).
create or replace view diag.falhas_versao as
  select coalesce(app_version, 'desconhecida') as versao,
         count(distinct install_id) as instalacoes,
         count(*) filter (where kind in ('js_fatal', 'native_crash')
                          or (kind = 'js_error' and coalesce(module, '') not in ('global', 'promessa', 'inicio'))) as falhas,
         count(*) filter (where kind = 'anr') as anr,
         count(*) filter (where kind = 'js_error' and coalesce(module, '') in ('global', 'promessa', 'inicio')) as erros_globais,
         count(distinct install_id) filter (where kind in ('js_fatal', 'native_crash')
                          or (kind = 'js_error' and coalesce(module, '') not in ('global', 'promessa', 'inicio'))) as instalacoes_com_falhas,
         round(100.0 * (1 - count(distinct install_id) filter (where kind in ('js_fatal', 'native_crash')
                          or (kind = 'js_error' and coalesce(module, '') not in ('global', 'promessa', 'inicio')))::numeric
                / nullif(count(distinct install_id), 0)), 1) as pct_sem_falhas,
         min(received_at) as primeiro, max(received_at) as ultimo
  from diag.events
  where received_at > now() - interval '30 days'
  group by 1
  order by diag.ordem_versao(coalesce(app_version, 'desconhecida')) desc;

-- 2. Falhas por app e ecrã (7 dias). O ecrã vem de data.screen (falhas nativas e ANR) ou do módulo.
create or replace view diag.falhas_ecra as
  select coalesce(module, '') as modulo,
         coalesce(data ->> 'screen', '') as ecra,
         coalesce(app_version, 'desconhecida') as versao,
         count(*) as falhas,
         count(distinct install_id) as instalacoes,
         max(received_at) as ultimo
  from diag.events
  where received_at > now() - interval '7 days'
    and (kind in ('js_fatal', 'native_crash', 'anr') or (kind = 'js_error' and coalesce(module, '') not in ('global', 'promessa', 'inicio')))
  group by 1, 2, 3
  order by falhas desc;

-- 3. Erros mais frequentes por assinatura (7 dias), com um exemplo de mensagem (já limpa pela app).
create or replace view diag.erros_principais as
  select diag.assinatura(message, stack) as assinatura,
         kind as tipo,
         coalesce(module, '') as modulo,
         count(*) as ocorrencias,
         count(distinct install_id) as instalacoes,
         array_agg(distinct coalesce(app_version, 'desconhecida')) as versoes,
         left(min(message), 300) as exemplo,
         min(received_at) as primeiro, max(received_at) as ultimo
  from diag.events
  where received_at > now() - interval '7 days'
    and kind in ('js_error', 'js_fatal', 'native_crash', 'anr')
  group by 1, 2, 3
  order by ocorrencias desc
  limit 50;

-- 4. Regressões: por app, compara a taxa de falhas por instalação da versão mais recente com a anterior
--    (30 dias). regressao = true quando a nova tem pelo menos 3 falhas e mais 50% de taxa, ou falhas numa
--    app que não falhava na anterior.
create or replace view diag.regressoes as
  with versoes as (
    select app_version as versao, diag.ordem_versao(app_version) as ordem, count(distinct install_id) as instalacoes
    from diag.events
    where received_at > now() - interval '30 days' and app_version is not null
    group by 1
  ),
  duas as (
    select versao, instalacoes, row_number() over (order by ordem desc) as pos from versoes
  ),
  falhas as (
    select coalesce(e.module, '') as modulo, d.pos, count(*) as n
    from diag.events e join duas d on d.versao = e.app_version and d.pos <= 2
    where e.received_at > now() - interval '30 days'
      and (e.kind in ('js_fatal', 'native_crash') or (e.kind = 'js_error' and coalesce(e.module, '') not in ('global', 'promessa', 'inicio')))
    group by 1, 2
  )
  select f.modulo,
         (select versao from duas where pos = 1) as versao_nova,
         (select versao from duas where pos = 2) as versao_anterior,
         coalesce(sum(f.n) filter (where f.pos = 1), 0) as falhas_nova,
         coalesce(sum(f.n) filter (where f.pos = 2), 0) as falhas_anterior,
         round(coalesce(sum(f.n) filter (where f.pos = 1), 0)::numeric / nullif((select instalacoes from duas where pos = 1), 0), 3) as taxa_nova,
         round(coalesce(sum(f.n) filter (where f.pos = 2), 0)::numeric / nullif((select instalacoes from duas where pos = 2), 0), 3) as taxa_anterior,
         (coalesce(sum(f.n) filter (where f.pos = 1), 0) >= 3 and (
            coalesce(sum(f.n) filter (where f.pos = 2), 0) = 0
            or coalesce(sum(f.n) filter (where f.pos = 1), 0)::numeric / nullif((select instalacoes from duas where pos = 1), 0)
               > 1.5 * coalesce(sum(f.n) filter (where f.pos = 2), 0)::numeric / nullif((select instalacoes from duas where pos = 2), 0)
         )) as regressao
  from falhas f
  group by f.modulo
  order by regressao desc, falhas_nova desc;

-- 5. Ecrãs lentos (7 dias): aberturas acima de 1,5 s, mediana e percentil 90 do tempo.
create or replace view diag.ecras_lentos as
  select coalesce(data ->> 'screen', coalesce(module, '')) as ecra,
         coalesce(app_version, 'desconhecida') as versao,
         count(*) as lentos,
         count(distinct install_id) as instalacoes,
         round((percentile_cont(0.5) within group (order by (data ->> 'ms')::numeric))::numeric) as mediana_ms,
         round((percentile_cont(0.9) within group (order by (data ->> 'ms')::numeric))::numeric) as p90_ms
  from diag.events
  where received_at > now() - interval '7 days'
    and kind = 'screen_slow' and (data ->> 'ms') ~ '^\d+(\.\d+)?$'
  group by 1, 2
  order by lentos desc;

-- 6. Arranque por versão (30 dias): mediana e percentil 90.
create or replace view diag.arranque_versao as
  select coalesce(app_version, 'desconhecida') as versao,
         count(*) as arranques,
         round((percentile_cont(0.5) within group (order by (data ->> 'ms')::numeric))::numeric) as mediana_ms,
         round((percentile_cont(0.9) within group (order by (data ->> 'ms')::numeric))::numeric) as p90_ms
  from diag.events
  where received_at > now() - interval '30 days'
    and kind = 'startup' and (data ->> 'ms') ~ '^\d+(\.\d+)?$'
  group by 1
  order by diag.ordem_versao(coalesce(app_version, 'desconhecida')) desc;

-- Papel de leitura sugerido: sem login próprio, só lê as seis vistas (nunca diag.events, diag.recent nem diag.summary).
-- As vistas correm com os privilégios do dono, por isso o papel não precisa de acesso à tabela.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'diag_leitor') then
    create role diag_leitor nologin;
  end if;
end $$;
revoke all on all tables in schema diag from diag_leitor;
grant usage on schema diag to diag_leitor;
grant select on diag.falhas_versao, diag.falhas_ecra, diag.erros_principais, diag.regressoes, diag.ecras_lentos, diag.arranque_versao to diag_leitor;
revoke all on function diag.limpar_linha(text), diag.assinatura(text, text), diag.ordem_versao(text) from public;
-- As funções chamadas dentro de uma vista são verificadas com o papel de quem lê: o leitor precisa de EXECUTE.
-- São funções puras de texto, sem acesso a tabelas.
grant execute on function diag.limpar_linha(text), diag.assinatura(text, text), diag.ordem_versao(text) to diag_leitor;
revoke all on diag.falhas_versao, diag.falhas_ecra, diag.erros_principais, diag.regressoes, diag.ecras_lentos, diag.arranque_versao from public;

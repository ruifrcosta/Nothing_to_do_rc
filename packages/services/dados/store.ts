import { defineMigrations } from '@nothing/core/db';

/*
 * Tabelas da camada de dados (SQLite no telefone, área 'dados'). Nada destas tabelas sai do telefone.
 * - dados_feedback: leituras que a pessoa abriu ou dispensou, para dar mais peso aos tipos úteis.
 * - dados_app: eventos de saúde da app (falhas por ecrã e versão, ecrãs lentos, bloqueios, arranque, memória).
 * - dados_remediacao: cada correcção automática feita pela app, com o que é preciso para a desfazer.
 */

defineMigrations('dados', [
  `create table if not exists dados_feedback (
     id integer primary key autoincrement, at integer not null, insight text not null, type text not null, action text not null);
   create index if not exists dados_feedback_at on dados_feedback(at);
   create table if not exists dados_app (
     id integer primary key autoincrement, at integer not null, kind text not null, module text not null,
     screen text, version text, ms real, sig text);
   create unique index if not exists dados_app_unico on dados_app(kind, at, module);
   create index if not exists dados_app_at on dados_app(at);
   create table if not exists dados_remediacao (
     id text primary key, at integer not null, module text not null, action text not null, reason text not null,
     undo text, undone_at integer);
   create index if not exists dados_remediacao_at on dados_remediacao(at);`,
]);

export const AREA = 'dados';

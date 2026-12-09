-- dindin · Hoje (#26/#27): revisão de Lançamentos a revisar
--
-- reviewed_at marca quando o usuário revisou um lançamento vindo do Open Finance
-- (deu categoria ou apelido, ignorou ou manteve em Outros). Null = ainda não revisado.
-- A tabela já tem RLS por household (same_household); nenhuma política muda.

alter table public.entries
  add column if not exists reviewed_at timestamptz;

-- Backfill: tudo o que já existe conta como revisado, para que só os lançamentos
-- que chegarem depois desta migration entrem em "Para revisar".
update public.entries
   set reviewed_at = coalesce(updated_at, created_at, now())
 where reviewed_at is null;

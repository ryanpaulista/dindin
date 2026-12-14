-- dindin · Teto opcional por categoria
--
-- monthly_limit_cents define um teto mensal opcional em centavos inteiros positivos
-- para uma categoria de gasto (null = sem teto).
-- A tabela public.categories já possui RLS por household (same_household) e grants
-- configurados; nenhuma tabela nova é criada nem grants de anon são alterados.

alter table public.categories
  add column if not exists monthly_limit_cents integer;

alter table public.categories
  drop constraint if exists categories_monthly_limit_cents_check;

alter table public.categories
  add constraint categories_monthly_limit_cents_check
  check (monthly_limit_cents is null or monthly_limit_cents > 0);

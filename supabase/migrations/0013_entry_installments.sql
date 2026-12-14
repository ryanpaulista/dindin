-- dindin · Parcelas de cartão em lançamentos (Open Finance / Meu Pluggy)
--
-- installment_number e total_installments registram a posição da parcela atual
-- (ex.: 2 de 6) em compras parceladas no cartão vindas da sincronização Open Finance.
-- A tabela public.entries já possui RLS por household (same_household) e grants
-- configurados; nenhuma tabela nova é criada nem grants de anon são alterados.

alter table public.entries
  add column if not exists installment_number smallint,
  add column if not exists total_installments smallint;

alter table public.entries
  drop constraint if exists entries_installment_pair_check;

alter table public.entries
  add constraint entries_installment_pair_check
  check (
    (installment_number is null and total_installments is null)
    or (
      installment_number is not null
      and total_installments is not null
      and installment_number >= 1
      and total_installments >= 2
      and installment_number <= total_installments
    )
  );

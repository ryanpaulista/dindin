-- dindin · Divisão de lançamento entre categorias (entry_splits)

-- ---------------------------------------------------------------------------
-- 1. Tabela public.entry_splits + índices + trigger de updated_at
-- ---------------------------------------------------------------------------
create table if not exists public.entry_splits (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entry_id, category_id)
);

create index if not exists entry_splits_entry_id_idx
  on public.entry_splits (entry_id);

create index if not exists entry_splits_user_category_idx
  on public.entry_splits (user_id, category_id);

drop trigger if exists entry_splits_set_updated_at on public.entry_splits;
create trigger entry_splits_set_updated_at
  before update on public.entry_splits
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. RLS compartilhado por Espaço do Casal (same_household) + grants explícitos
-- ---------------------------------------------------------------------------
alter table public.entry_splits enable row level security;

drop policy if exists "entry_splits_select_household" on public.entry_splits;
create policy "entry_splits_select_household"
  on public.entry_splits for select
  using (public.same_household(user_id));

drop policy if exists "entry_splits_insert_household" on public.entry_splits;
create policy "entry_splits_insert_household"
  on public.entry_splits for insert
  with check (public.same_household(user_id));

drop policy if exists "entry_splits_update_household" on public.entry_splits;
create policy "entry_splits_update_household"
  on public.entry_splits for update
  using (public.same_household(user_id))
  with check (public.same_household(user_id));

drop policy if exists "entry_splits_delete_household" on public.entry_splits;
create policy "entry_splits_delete_household"
  on public.entry_splits for delete
  using (public.same_household(user_id));

revoke all on table public.entry_splits from anon;
grant select, insert, update, delete on table public.entry_splits to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Reatribuição e exclusão atômica de categoria contemplando entry_splits
-- ---------------------------------------------------------------------------
create or replace function public.reassign_and_delete_category(
  p_category_id uuid,
  p_target_category_id uuid default null
)
returns table (
  deleted boolean,
  moved_entries_count integer
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_affected_split_entry_ids uuid[] := '{}';
  v_entries_moved integer := 0;
  v_split_only_entries_moved integer := 0;
  v_recurrences_moved integer := 0;
  v_deleted_count integer := 0;
begin
  if v_user_id is null then
    return query select false, 0;
    return;
  end if;

  if not exists (
    select 1
      from public.categories
     where id = p_category_id
       and user_id = v_user_id
  ) then
    return query select false, 0;
    return;
  end if;

  if p_target_category_id is not null then
    select coalesce(array_agg(distinct es.entry_id), '{}')
      into v_affected_split_entry_ids
      from public.entry_splits es
     where es.user_id = v_user_id
       and es.category_id = p_category_id;

    if coalesce(array_length(v_affected_split_entry_ids, 1), 0) > 0 then
      select count(*)
        into v_split_only_entries_moved
        from public.entries e
       where e.user_id = v_user_id
         and e.id = any(v_affected_split_entry_ids)
         and e.category_id is distinct from p_category_id;

      -- 1) Se o lançamento já tem split na categoria de destino, soma os centavos
      update public.entry_splits dst
         set amount_cents = dst.amount_cents + src.amount_cents
        from public.entry_splits src
       where dst.entry_id = src.entry_id
         and dst.user_id = v_user_id
         and src.user_id = v_user_id
         and dst.category_id = p_target_category_id
         and src.category_id = p_category_id;

      delete from public.entry_splits src
       where src.user_id = v_user_id
         and src.category_id = p_category_id
         and exists (
           select 1
             from public.entry_splits dst
            where dst.entry_id = src.entry_id
              and dst.user_id = v_user_id
              and dst.category_id = p_target_category_id
         );

      -- 2) Demais splits da categoria excluída passam diretamente para o destino
      update public.entry_splits
         set category_id = p_target_category_id
       where user_id = v_user_id
         and category_id = p_category_id;
    end if;

    update public.entries
       set category_id = p_target_category_id
     where user_id = v_user_id
       and category_id = p_category_id;
    get diagnostics v_entries_moved = row_count;

    if coalesce(array_length(v_affected_split_entry_ids, 1), 0) > 0 then
      -- 3) Lançamento que ficou com apenas 1 split volta a ser simples
      with single_split as (
        select es.entry_id, min(es.category_id::text)::uuid as sole_category_id
          from public.entry_splits es
         where es.user_id = v_user_id
           and es.entry_id = any(v_affected_split_entry_ids)
         group by es.entry_id
        having count(*) = 1
      )
      update public.entries e
         set category_id = s.sole_category_id
        from single_split s
       where e.id = s.entry_id
         and e.user_id = v_user_id;

      delete from public.entry_splits es
       where es.user_id = v_user_id
         and es.entry_id in (
           select es2.entry_id
             from public.entry_splits es2
            where es2.user_id = v_user_id
              and es2.entry_id = any(v_affected_split_entry_ids)
            group by es2.entry_id
           having count(*) = 1
         );

      -- 4) Lançamentos que seguem divididos mantêm entries.category_id na maior parte
      with primary_split as (
        select distinct on (es.entry_id)
               es.entry_id,
               es.category_id as primary_category_id
          from public.entry_splits es
         where es.user_id = v_user_id
           and es.entry_id = any(v_affected_split_entry_ids)
         order by es.entry_id, es.amount_cents desc, es.created_at asc
      )
      update public.entries e
         set category_id = p.primary_category_id
        from primary_split p
       where e.id = p.entry_id
         and e.user_id = v_user_id;
    end if;

    update public.recurrences
       set category_id = p_target_category_id
     where user_id = v_user_id
       and category_id = p_category_id;
    get diagnostics v_recurrences_moved = row_count;
  end if;

  delete from public.categories
   where id = p_category_id
     and user_id = v_user_id;
  get diagnostics v_deleted_count = row_count;

  return query
    select
      (v_deleted_count > 0),
      (v_entries_moved + v_split_only_entries_moved + v_recurrences_moved);
end;
$$;

revoke execute on function public.reassign_and_delete_category(uuid, uuid) from public, anon;
grant execute on function public.reassign_and_delete_category(uuid, uuid) to authenticated, service_role;

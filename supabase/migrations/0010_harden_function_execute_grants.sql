-- 0010: higiene de permissões das funções (avisos do Supabase Security Advisor).
-- Não altera dados nem políticas RLS.
--
-- 1) Funções usadas pelo RLS: só quem está logado (e o service_role) executa.
--    O anon nunca precisa delas: sem login as políticas já não liberam nada.
revoke execute on function public.current_household_id() from public, anon;
revoke execute on function public.same_household(uuid) from public, anon;

-- 2) Funções de gatilho: o Postgres não confere EXECUTE quando o gatilho
--    dispara, então ninguém precisa chamá-las pela API (/rest/v1/rpc).
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.cleanup_empty_household_after_member_delete() from public, anon, authenticated;
revoke execute on function public.enforce_household_max_two_members() from public, anon, authenticated;
revoke execute on function public.clear_entries_recurrence_before_delete() from public, anon, authenticated;
-- Função de event trigger do Supabase (liga RLS em tabelas novas).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 3) search_path fixo: a função só usa NEW e now() (pg_catalog).
alter function public.set_updated_at() set search_path = '';

-- 4) Funções criadas no futuro não nascem executáveis por anon/public;
--    cada RPC nova concede execute a authenticated explicitamente (como na 0005).
alter default privileges in schema public revoke execute on functions from public, anon;

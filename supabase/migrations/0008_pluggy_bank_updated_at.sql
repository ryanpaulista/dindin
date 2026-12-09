-- dindin · Última atualização do item no Meu Pluggy (quando o banco entregou dados novos)
--
-- O Meu Pluggy não permite atualização manual do item (MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED);
-- os dados só mudam pela agenda automática. Guardamos o lastUpdatedAt do item para
-- a interface mostrar "Banco atualizado em …" e explicar por que uma transação
-- recente ainda não apareceu. A tabela já tem RLS (0004); nenhuma política muda.

alter table public.pluggy_connections
  add column if not exists bank_updated_at timestamptz;

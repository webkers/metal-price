-- Categories schema and RLS diagnostics
-- Run in Supabase SQL Editor or via MCP Supabase

-- 1. Table exists?
select to_regclass('public.categories') as categories_table;

-- 2. Columns
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema='public' and table_name='categories'
order by ordinal_position;

-- 3. RLS enabled?
select schemaname, tablename, rowsecurity as rls_enabled
from pg_tables
where schemaname='public' and tablename in ('categories','items');

-- 4. Policies on categories
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname='public' and tablename='categories';

-- 5. Admin helper present?
select routine_name from information_schema.routines
where routine_schema='public' and routine_name='is_admin';

-- 6. Try insert (as current auth)
begin;
  insert into public.categories(name, slug, description, sort_order)
  values ('MCP_TEST_CAT', 'mcp_test_cat', 'diagnostic insert', 999);
  delete from public.categories where slug='mcp_test_cat';
commit;

-- 7. Check items.category_id column
select column_name from information_schema.columns
where table_schema='public' and table_name='items' and column_name='category_id';

-- 8. Recent categories
select id, name, slug, is_active, sort_order, created_at
from public.categories
order by created_at desc
limit 10;

select '✅ categories diagnostics complete' as done;


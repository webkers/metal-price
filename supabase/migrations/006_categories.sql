-- =============================================
-- Categories schema for Metal Price
-- Idempotent: safe to run multiple times
-- =============================================

-- 1) Table
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text,
  description text,
  is_active boolean default true,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  constraint categories_name_len check (char_length(name) between 1 and 100)
);

-- 2) Indexes / constraints
create unique index if not exists categories_name_unique_idx on public.categories (lower(name));
create unique index if not exists categories_slug_unique_idx on public.categories (lower(slug)) where slug is not null;
create index if not exists idx_categories_is_active on public.categories (is_active);
create index if not exists idx_categories_sort_order on public.categories (sort_order);

-- 3) RLS
alter table public.categories enable row level security;

drop policy if exists "Everyone can view active categories" on public.categories;
drop policy if exists "Admins can view all categories" on public.categories;
drop policy if exists "Admins can manage categories" on public.categories;

create policy "Everyone can view active categories"
  on public.categories
  for select
  using (is_active = true);

create policy "Admins can view all categories"
  on public.categories
  for select
  using (public.is_admin());

create policy "Admins can manage categories"
  on public.categories
  for all
  using (public.is_admin());

-- 4) updated_at trigger (reuse public.handle_updated_at)
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists categories_updated_at on public.categories;
create trigger categories_updated_at
  before update on public.categories
  for each row
  execute function public.handle_updated_at();

-- 5) Items.category_id column (if missing)
alter table public.items
  add column if not exists category_id uuid references public.categories(id) on delete set null;

create index if not exists idx_items_category_id on public.items (category_id);

-- 6) Seed examples (optional)
insert into public.categories (name, slug, description, sort_order)
select '전선류', 'cables', '각종 폐전선/동케이블 등', 10
where not exists (select 1 from public.categories where lower(name) = lower('전선류'));

insert into public.categories (name, slug, description, sort_order)
select '철/철강', 'steel', '철 파이프, H빔 등', 20
where not exists (select 1 from public.categories where lower(name) = lower('철/철강'));

insert into public.categories (name, slug, description, sort_order)
select '알루미늄', 'aluminum', '알루미늄 캔/압출/스크랩', 30
where not exists (select 1 from public.categories where lower(name) = lower('알루미늄'));

insert into public.categories (name, slug, description, sort_order)
select '전자폐기물', 'ewaste', 'PCB/전자부품 등', 40
where not exists (select 1 from public.categories where lower(name) = lower('전자폐기물'));

-- Done message
do $$
begin
  raise notice '✅ categories schema ensured';
end $$;


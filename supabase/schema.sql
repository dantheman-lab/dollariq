-- DollarIQ database schema
-- Run once in Supabase: SQL Editor → New query → paste → Run.
-- Safe to re-run: it only creates what is missing and recreates the policies.

create extension if not exists "pgcrypto";

-- ---------- Tables ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  zip_code text,
  emergency_months_target numeric(4,1) not null default 3 check (emergency_months_target >= 0),
  grocery_trip_budget numeric(12,2) check (grocery_trip_budget is null or grocery_trip_budget >= 0),
  kroger_location_id text,
  kroger_location_name text,
  updated_at timestamptz not null default now()
);

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  type text not null check (type in ('checking','savings','cash','credit','investment')),
  starting_balance numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income','expense','transfer')),
  amount numeric(12,2) not null check (amount > 0),
  category text not null default 'Other' check (char_length(category) between 1 and 40),
  description text not null default '' check (char_length(description) <= 120),
  date date not null default current_date,
  account_id uuid references public.accounts (id) on delete set null,
  to_account_id uuid references public.accounts (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists transactions_user_date_idx on public.transactions (user_id, date desc);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null check (char_length(category) between 1 and 40),
  monthly_limit numeric(12,2) not null check (monthly_limit > 0),
  created_at timestamptz not null default now(),
  unique (user_id, category)
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  target_amount numeric(12,2) not null check (target_amount > 0),
  current_amount numeric(12,2) not null default 0 check (current_amount >= 0),
  target_date date,
  monthly_contribution numeric(12,2) check (monthly_contribution is null or monthly_contribution >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  quantity integer not null default 1 check (quantity between 1 and 99),
  unit_price numeric(10,2) check (unit_price is null or unit_price >= 0),
  price_source text not null default 'manual',
  product_name text,
  product_url text,
  checked boolean not null default false,
  created_at timestamptz not null default now()
);

-- Per-store grocery prices (also in migrations/002_store_prices.sql for existing databases)
alter table public.grocery_items add column if not exists store_prices jsonb not null default '{}'::jsonb;
alter table public.grocery_items drop constraint if exists grocery_items_price_source_check;
alter table public.grocery_items add constraint grocery_items_price_source_check
  check (price_source in ('manual','kroger','walmart','safeway','winco'));

-- ---------- Row Level Security: each user can only touch their own rows ----------

alter table public.profiles      enable row level security;
alter table public.accounts      enable row level security;
alter table public.transactions  enable row level security;
alter table public.budgets       enable row level security;
alter table public.goals         enable row level security;
alter table public.grocery_items enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);

do $$
declare t text;
begin
  foreach t in array array['accounts','transactions','budgets','goals','grocery_items'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;

-- A transaction may only reference the user's own accounts.
create or replace function public.check_transaction_accounts() returns trigger
language plpgsql security invoker as $$
begin
  if new.account_id is not null and not exists
     (select 1 from public.accounts a where a.id = new.account_id and a.user_id = new.user_id) then
    raise exception 'account does not belong to user';
  end if;
  if new.to_account_id is not null and not exists
     (select 1 from public.accounts a where a.id = new.to_account_id and a.user_id = new.user_id) then
    raise exception 'destination account does not belong to user';
  end if;
  return new;
end $$;

drop trigger if exists transactions_account_owner on public.transactions;
create trigger transactions_account_owner
  before insert or update on public.transactions
  for each row execute function public.check_transaction_accounts();

-- ---------- recurring bills (rent, phone, subscriptions, yearly costs).
-- (also available as supabase/migrations/003_recurring_bills.sql)

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  amount numeric(12,2) not null check (amount > 0),
  category text not null check (char_length(category) between 1 and 40),
  frequency text not null default 'monthly' check (frequency in ('weekly','biweekly','monthly','quarterly','yearly')),
  next_due date not null,
  account_id uuid references public.accounts (id) on delete set null,
  autopay boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists bills_user_due_idx on public.bills (user_id, next_due);

-- Each user can only see and change their own bills.
alter table public.bills enable row level security;
drop policy if exists "own rows" on public.bills;
create policy "own rows" on public.bills
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A bill may only be linked to the user's own account.
create or replace function public.check_bill_account() returns trigger
language plpgsql security invoker as $$
begin
  if new.account_id is not null and not exists
     (select 1 from public.accounts a where a.id = new.account_id and a.user_id = new.user_id) then
    raise exception 'account does not belong to user';
  end if;
  return new;
end $$;

drop trigger if exists bills_account_owner on public.bills;
create trigger bills_account_owner
  before insert or update on public.bills
  for each row execute function public.check_bill_account();

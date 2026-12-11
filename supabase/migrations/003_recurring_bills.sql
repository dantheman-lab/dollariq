-- DollarIQ migration 003: recurring bills (rent, phone, subscriptions, yearly costs).
-- Run once in the Supabase SQL Editor. Safe to run again.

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

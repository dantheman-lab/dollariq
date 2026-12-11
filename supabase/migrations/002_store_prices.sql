-- DollarIQ migration 002: compare grocery prices across stores (Kroger, Walmart, Safeway, WinCo).
-- Run once: Supabase → SQL Editor → New query → paste → Run. Safe to run more than once.

alter table public.grocery_items
  add column if not exists store_prices jsonb not null default '{}'::jsonb;

alter table public.grocery_items drop constraint if exists grocery_items_price_source_check;
alter table public.grocery_items
  add constraint grocery_items_price_source_check
  check (price_source in ('manual','kroger','walmart','safeway','winco'));

-- Darpan Color Lab ERP Phase 2: Add-ons, Pre-Pack QC Proof Photo, GST Invoice & Abandoned Checkout Leads
alter table public.orders
  add column if not exists gift_wrap boolean not null default false,
  add column if not exists extra_strips boolean not null default false,
  add column if not exists proof_photo_path text,
  add column if not exists invoice_number text;

create table if not exists public.checkout_leads (
  id bigint generated always as identity primary key,
  lead_ref text not null unique,
  customer_name text not null,
  customer_phone text not null,
  customer_pincode text,
  customer_city text,
  customer_state text,
  items_summary text not null default '',
  amount numeric(10,2) not null default 0,
  attribution_channel text not null default 'DIRECT',
  status text not null default 'ABANDONED'
    check (status in ('ABANDONED', 'CONTACTED', 'CONVERTED', 'DISMISSED')),
  contacted_at timestamptz,
  converted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists checkout_leads_status_created_idx
  on public.checkout_leads (status, created_at desc);

create index if not exists checkout_leads_phone_idx
  on public.checkout_leads (customer_phone);

create or replace trigger set_checkout_leads_updated_at
before update on public.checkout_leads
for each row
execute function private.set_updated_at();

alter table public.checkout_leads enable row level security;
grant select, insert, update on table public.checkout_leads to service_role;
grant usage, select on all sequences in schema public to service_role;

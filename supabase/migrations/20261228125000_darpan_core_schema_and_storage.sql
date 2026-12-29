-- Darpan Color Lab: Core Postgres Schema, RLS & Private Print Bucket
create schema if not exists private;
grant usage on schema private to service_role;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

grant execute on function private.set_updated_at() to service_role;

create table if not exists private.backend_tokens (
  id bigint generated always as identity primary key,
  label text not null unique,
  token_sha256 text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table private.backend_tokens enable row level security;
grant select, insert, update on table private.backend_tokens to service_role;

create table if not exists public.creator_codes (
  id bigint generated always as identity primary key,
  code text not null unique,
  creator_name text not null,
  instagram_handle text,
  discount_pct numeric(5,2) not null default 15.00 check (discount_pct >= 0 and discount_pct <= 100),
  commission_pct numeric(5,2) not null default 15.00 check (commission_pct >= 0 and commission_pct <= 100),
  is_active boolean not null default true,
  uses_count integer not null default 0 check (uses_count >= 0),
  created_at timestamptz not null default now()
);

alter table public.creator_codes enable row level security;
grant select, insert, update on table public.creator_codes to service_role;

create table if not exists public.orders (
  id bigint generated always as identity primary key,
  order_id text not null unique,
  payment_id text not null,
  razorpay_order_id text,
  payment_status text not null default 'VERIFIED' check (payment_status in ('PENDING', 'VERIFIED', 'CAPTURED', 'REFUNDED', 'FAILED')),
  payment_mode text not null default 'prepaid' check (payment_mode in ('prepaid', 'cod')),
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  customer_address text not null,
  customer_city text not null,
  customer_state text not null,
  customer_pincode text not null,
  items jsonb not null default '[]'::jsonb,
  items_summary text not null default '',
  photo_paths text[] not null default '{}',
  avg_dpi integer,
  box_dimension text,
  chargeable_kg numeric(6,2),
  recommended_courier text,
  subtotal numeric(10,2) not null default 0,
  shipping_fee numeric(10,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  grand_total numeric(10,2) not null check (grand_total >= 0),
  pay_now numeric(10,2) not null default 0,
  pay_on_delivery numeric(10,2) not null default 0,
  creator_code text,
  attribution_channel text not null default 'DIRECT' check (attribution_channel in ('PAID', 'CREATOR', 'SEO_UTILITY', 'QR_REPEAT', 'DIRECT')),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  fulfillment_status text not null default 'NEW' check (fulfillment_status in ('NEW', 'PROOF_SENT', 'APPROVED', 'PRINTED', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
  awb_number text,
  delivered_at timestamptz,
  prints_purged_at timestamptz,
  order_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_attribution_channel_idx on public.orders (attribution_channel, created_at desc);
create index if not exists orders_customer_phone_idx on public.orders (customer_phone);
create index if not exists orders_creator_code_idx on public.orders (creator_code) where creator_code is not null;

create or replace trigger set_orders_updated_at
before update on public.orders
for each row
execute function private.set_updated_at();

alter table public.orders enable row level security;
grant select, insert, update on table public.orders to service_role;

grant usage, select on all sequences in schema public to service_role;
grant usage, select on all sequences in schema private to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-prints',
  'customer-prints',
  false,
  47185920,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

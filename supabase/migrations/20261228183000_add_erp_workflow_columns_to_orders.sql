-- Darpan Color Lab ERP Shopfloor & Dispatch Workflow Upgrade
alter table public.orders
  add column if not exists erp_stage text not null default 'NEW_ORDER'
    check (erp_stage in (
      'NEW_ORDER',
      'IN_LAB',
      'PROOF_PENDING',
      'READY_TO_PACK',
      'PACKED_READY',
      'IN_TRANSIT',
      'DELIVERED',
      'ISSUE_HOLD',
      'CANCELLED'
    )),
  add column if not exists checklist jsonb not null default '{}'::jsonb,
  add column if not exists courier_partner text,
  add column if not exists tracking_url text,
  add column if not exists actual_weight_kg numeric(6,2),
  add column if not exists lab_completed_at timestamptz,
  add column if not exists packed_at timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists issue_type text
    check (issue_type is null or issue_type in ('NONE', 'TRANSIT_BREAKAGE_P3', 'LAB_DEFECT_P2', 'COURIER_NDR_DELAY', 'PHOTO_HOLD')),
  add column if not exists issue_notes text,
  add column if not exists internal_notes text,
  add column if not exists wall_nudge_sent_at timestamptz,
  add column if not exists activity_log jsonb not null default '[]'::jsonb;

create index if not exists orders_erp_stage_created_idx on public.orders (erp_stage, created_at desc);
create index if not exists orders_awb_number_idx on public.orders (awb_number) where awb_number is not null;

-- Box builder tables (DRAFT, not applied). Run in the Wombi Supabase project
-- only once Yauri says yes. Only the box-design function (service role) can
-- read or write them; row level security stays on with no public policies.

create table if not exists public.box_designs (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,                 -- BOX-XXXXX, given on save, goes on the order
  status      text not null default 'draft'
              check (status in ('draft', 'saved', 'approved', 'printed', 'rejected')),
  prompt      text not null,
  changes     jsonb not null default '[]', -- each change request, in order
  title       text,
  art         jsonb not null,              -- { top, long, short } SVG strings
  body        text not null,               -- box filament id
  accent      text not null,               -- design filament id
  keep_logo   boolean not null default true,
  surfaces    jsonb not null default '{}', -- { top, lidSides, baseSides }
  name        text,                        -- name tile text
  tries       int not null default 1,
  model       text,
  ip_hash     text,
  review_note text,                        -- Yauri's note when approving or rejecting
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.box_design_events (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  ip_hash       text,
  design_id     uuid references public.box_designs(id) on delete set null,
  kind          text not null,             -- 'generate'
  ok            boolean not null,
  model         text,
  input_tokens  int,
  output_tokens int
);

create index if not exists box_design_events_ip_time on public.box_design_events (ip_hash, created_at);
create index if not exists box_design_events_time on public.box_design_events (created_at);
create index if not exists box_designs_status on public.box_designs (status, created_at);

alter table public.box_designs enable row level security;
alter table public.box_design_events enable row level security;

-- What the builder spends per day (Claude Opus 5.6 list prices: $4 in, $20 out per million tokens).
create or replace view public.box_design_spend as
select date_trunc('day', created_at) as day,
       count(*) as drawings,
       count(*) filter (where not ok) as declined,
       round(sum(input_tokens) * 4.0 / 1e6 + sum(output_tokens) * 20.0 / 1e6, 2) as approx_usd
from public.box_design_events
group by 1 order by 1 desc;
revoke all on public.box_design_spend from anon, authenticated;

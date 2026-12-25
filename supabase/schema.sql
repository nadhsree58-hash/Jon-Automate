-- JobPilot Supabase Schema (PostgreSQL)
-- Run this entire script inside: Supabase Dashboard -> SQL Editor -> New Query

-- 1. Master & JD-Tailored Resumes
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  label text not null default 'Master Resume',
  filename text not null,
  storage_path text,
  content_text text not null default '',
  ats_score integer default 70,
  is_master boolean default false,
  target_company text,
  target_role text,
  created_at timestamptz not null default now()
);

-- 2. Connected Portal Configurations (No plaintext passwords — session references only)
create table if not exists public.portal_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  portal_id text not null,
  account_hint text default '',
  auth_method text default 'Encrypted Browser Session',
  daily_limit integer not null default 15,
  connected boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, portal_id)
);

-- 3. Job Applications Tracker
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  job_key text not null,
  title text not null,
  company text not null,
  portal text not null,
  location text default '',
  match_score integer default 0,
  status text not null default 'Applied',
  resume_id uuid references public.resumes(id) on delete set null,
  resume_filename text,
  injected_keywords text[] default '{}',
  tracking_id text,
  applied_at timestamptz not null default now()
);

create index if not exists idx_applications_job_key on public.applications(job_key);
create index if not exists idx_applications_portal on public.applications(portal);
create index if not exists idx_applications_status on public.applications(status);

-- 4. Workflow Execution Logs
create table if not exists public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  role_query text,
  location_filter text,
  dry_run boolean default true,
  matched_count integer default 0,
  applied_count integer default 0,
  skipped_count integer default 0,
  status text default 'completed',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Enable Row Level Security (RLS)
alter table public.resumes enable row level security;
alter table public.portal_configs enable row level security;
alter table public.applications enable row level security;
alter table public.workflow_runs enable row level security;

-- Basic Owner Policies (Service Role key bypasses RLS for the backend worker)
create policy "Users manage own resumes" on public.resumes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own portals" on public.portal_configs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own applications" on public.applications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own runs" on public.workflow_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Storage note:
-- In Supabase Dashboard -> Storage -> Create a PRIVATE bucket named: resumes

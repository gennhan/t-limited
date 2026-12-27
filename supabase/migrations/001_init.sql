-- Bật extension tạo UUID
create extension if not exists "pgcrypto";

-- 1. Bảng hộ gia đình / thiết bị TV
create table public.households (
  id uuid primary key default gen_random_uuid(),
  pairing_code varchar(6) unique not null,
  family_name text not null default 'Nhà của bé',
  pin_code varchar(6) not null default '1234',
  daily_limit_minutes integer not null default 60,
  soft_warn_interval_minutes integer not null default 30,
  school_name text default '',
  class_name text default '',
  duty_note text default '',
  smartthings_device_id text default '',
  current_video_title text default '',
  last_active_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Bảng kênh YouTube Whitelist
create table public.whitelist_channels (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  channel_id text not null,
  channel_handle text,
  title text not null,
  avatar_url text,
  category text not null default 'Tổng hợp',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique(household_id, channel_id)
);

-- 3. Bảng theo dõi thời gian xem theo ngày (Múi giờ Việt Nam xử lý ở client/RPC)
create table public.daily_usage (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  usage_date date not null,
  watched_seconds integer not null default 0,
  bonus_minutes integer not null default 0,
  updated_at timestamptz not null default now(),
  unique(household_id, usage_date)
);

-- 4. Bảng Thời khóa biểu (day_of_week: 2 = Thứ Hai ... 7 = Thứ Bảy, 8 = Chủ Nhật)
create table public.timetables (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 2 and 8),
  morning_subjects text[] not null default '{}',
  afternoon_subjects text[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique(household_id, day_of_week)
);

-- 5. Bảng hàng đợi lệnh Realtime từ Phụ huynh -> TV
create table public.tv_commands (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  command_type text not null check (command_type in ('message', 'lock_now', 'unlock', 'add_bonus', 'power_off', 'refresh_feed')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);

-- Index tối ưu truy vấn
create index idx_whitelist_household on public.whitelist_channels(household_id, is_active);
create index idx_daily_usage_lookup on public.daily_usage(household_id, usage_date);
create index idx_tv_commands_household on public.tv_commands(household_id, created_at desc);

-- 6. Hàm RPC cộng dồn thời gian xem nguyên tử (tránh ghi đè sai số)
create or replace function public.increment_watch_time(
  p_household_id uuid,
  p_usage_date date,
  p_delta_seconds integer,
  p_video_title text default null
)
returns public.daily_usage
language plpgsql
security definer
as $$
declare
  v_result public.daily_usage;
begin
  insert into public.daily_usage (household_id, usage_date, watched_seconds, updated_at)
  values (p_household_id, p_usage_date, greatest(p_delta_seconds, 0), now())
  on conflict (household_id, usage_date)
  do update set
    watched_seconds = public.daily_usage.watched_seconds + greatest(p_delta_seconds, 0),
    updated_at = now()
  returning * into v_result;

  update public.households
  set
    last_active_at = now(),
    current_video_title = coalesce(p_video_title, current_video_title)
  where id = p_household_id;

  return v_result;
end;
$$;

-- 7. Hàm RPC cộng thêm phút thưởng từ Phụ huynh
create or replace function public.add_bonus_minutes(
  p_household_id uuid,
  p_usage_date date,
  p_minutes integer
)
returns public.daily_usage
language plpgsql
security definer
as $$
declare
  v_result public.daily_usage;
begin
  insert into public.daily_usage (household_id, usage_date, bonus_minutes, updated_at)
  values (p_household_id, p_usage_date, greatest(p_minutes, 0), now())
  on conflict (household_id, usage_date)
  do update set
    bonus_minutes = public.daily_usage.bonus_minutes + greatest(p_minutes, 0),
    updated_at = now()
  returning * into v_result;

  return v_result;
end;
$$;

-- 8. Bật Supabase Realtime cho các bảng cần đồng bộ tức thì
alter publication supabase_realtime add table public.households;
alter publication supabase_realtime add table public.whitelist_channels;
alter publication supabase_realtime add table public.daily_usage;
alter publication supabase_realtime add table public.timetables;
alter publication supabase_realtime add table public.tv_commands;

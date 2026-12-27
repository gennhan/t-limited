-- Phase 6: Khung giờ cấm xem tự động (Giờ học / Giờ đi ngủ)
alter table public.households
  add column if not exists quiet_hours_enabled boolean not null default false,
  add column if not exists quiet_start_time varchar(5) not null default '21:30',
  add column if not exists quiet_end_time varchar(5) not null default '06:30',
  add column if not exists quiet_label text not null default 'Đến giờ đi ngủ rồi!';

notify pgrst, 'reload schema';

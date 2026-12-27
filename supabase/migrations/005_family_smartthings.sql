-- Phase 7: Cho phép mỗi hộ gia đình cấu hình SmartThings Token riêng (dùng khi nhà không có Ubuntu Server)
alter table public.households
  add column if not exists smartthings_pat text not null default '';

notify pgrst, 'reload schema';

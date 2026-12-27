-- Phase 5: Bổ sung cấu hình Thư viện Video nội bộ (Little Fox) & Điều khiển tắt TV qua mạng LAN
alter table public.households
  add column if not exists media_server_url text not null default '',
  add column if not exists media_server_token text not null default '',
  add column if not exists library_only_mode boolean not null default false;

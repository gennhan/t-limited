-- Cấp quyền truy cập schema public cho vai trò anon / authenticated
-- (bắt buộc trên các dự án Supabase mới bật mặc định khóa quyền bảng public)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
notify pgrst, 'reload schema';

-- Người dùng tự ghi số lương mình đã được trả. Admin vẫn ghi, sửa, xoá được của mọi người.
-- Chạy MỘT lần trong Supabase > SQL Editor, sau 0008_payments.sql.

-- Người ghi do DB tự điền, client không gửi lên được. Người dùng chỉ sửa, xoá được lần do chính mình ghi.
alter table public.payments
  add column created_by uuid default auth.uid() references public.profiles (id) on delete set null;

drop policy "ghi lần trả lương" on public.payments;
drop policy "sửa lần trả lương" on public.payments;
drop policy "xoá lần trả lương" on public.payments;

create policy "ghi lần trả lương" on public.payments for insert to authenticated
  with check (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "sửa lần trả lương" on public.payments for update to authenticated
  using ((user_id = (select auth.uid()) and created_by = (select auth.uid())) or (select public.is_admin()))
  with check ((user_id = (select auth.uid()) and created_by = (select auth.uid())) or (select public.is_admin()));
create policy "xoá lần trả lương" on public.payments for delete to authenticated
  using ((user_id = (select auth.uid()) and created_by = (select auth.uid())) or (select public.is_admin()));

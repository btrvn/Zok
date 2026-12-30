-- Tab Lương: các lần đã trả lương và số còn nợ của từng người.
-- Chạy MỘT lần trong Supabase > SQL Editor, sau 0007_hourly_rate.sql.

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount bigint not null check (amount between 1 and 9999999999),
  paid_on date not null,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index payments_user_idx on public.payments (user_id, paid_on desc);

-- Người dùng xem được các lần mình được trả; chỉ admin ghi, sửa, xoá.
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select, delete, insert (user_id, amount, paid_on, note), update (amount, paid_on, note)
  on public.payments to authenticated;

create policy "xem lần trả lương" on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "ghi lần trả lương" on public.payments for insert to authenticated
  with check ((select public.is_admin()));
create policy "sửa lần trả lương" on public.payments for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "xoá lần trả lương" on public.payments for delete to authenticated
  using ((select public.is_admin()));

-- Tổng lương từ trước đến nay (chỉ ca đã xong) và tổng đã trả, mỗi người một dòng.
-- Chạy với quyền người gọi nên người dùng thường chỉ thấy dòng của mình. Làm tròn theo từng công việc như báo cáo.
create function public.payroll_summary()
returns table (user_id uuid, full_name text, email text, role text, earned bigint, paid bigint)
language sql stable set search_path = '' as $$
  select p.id, p.full_name, p.email, case when p.dual then 'both' else p.role end,
    coalesce((
      select sum(b.amount) from (
        select round(sum(e.total_minutes) * j.hourly_rate / 60.0) as amount
        from public.time_entries e join public.jobs j on j.id = e.job_id
        where e.user_id = p.id and e.check_out is not null
        group by j.id
      ) b
    ), 0)::bigint,
    coalesce((select sum(x.amount) from public.payments x where x.user_id = p.id), 0)::bigint
  from public.profiles p
  order by 2, 3
$$;
revoke execute on function public.payroll_summary() from public, anon, authenticated;
grant execute on function public.payroll_summary() to authenticated;

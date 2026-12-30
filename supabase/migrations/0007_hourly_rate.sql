-- Tiền công theo giờ của từng công việc (không bắt buộc) và tổng tiền trong báo cáo.
-- Chạy MỘT lần trong Supabase > SQL Editor, sau 0006_dual_role.sql.

-- Đồng mỗi giờ; null = không tính tiền. Đổi mức này thì tiền của các ca cũ cũng tính lại theo mức mới.
alter table public.jobs add column hourly_rate integer check (hourly_rate between 0 and 100000000);
grant insert (hourly_rate), update (hourly_rate) on public.jobs to authenticated;

-- Thêm cột nên phải tạo lại hàm. Tiền làm tròn đến đồng theo từng công việc; null nếu chưa đặt mức nào.
drop function public.report_by_job(date, date, uuid);
create function public.report_by_job(p_from date, p_to date, p_user uuid default null)
returns table (job_id uuid, job_name text, total_minutes bigint, entry_count bigint, total_amount bigint)
language sql stable set search_path = '' as $$
  select j.id, j.name, sum(e.total_minutes), count(*),
    round(sum(e.total_minutes) * j.hourly_rate / 60.0)::bigint
  from public.time_entries e join public.jobs j on j.id = e.job_id
  where e.check_out is not null
    and (p_user is null or e.user_id = p_user)
    and e.check_in >= p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'
    and e.check_in < (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh'
  group by j.id
  order by 3 desc, 2
$$;

drop function public.report_by_user(date, date);
create function public.report_by_user(p_from date, p_to date)
returns table (user_id uuid, full_name text, email text, role text, total_minutes bigint, entry_count bigint, working_on text, total_amount bigint)
language sql stable set search_path = '' as $$
  with by_job as (
    select e.user_id, sum(e.total_minutes) as minutes, count(*) as entries,
      round(sum(e.total_minutes) * j.hourly_rate / 60.0) as amount
    from public.time_entries e join public.jobs j on j.id = e.job_id
    where e.check_out is not null
      and e.check_in >= p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'
      and e.check_in < (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh'
    group by e.user_id, j.id
  )
  select p.id, p.full_name, p.email, case when p.dual then 'both' else p.role end,
    coalesce(sum(b.minutes), 0)::bigint, coalesce(sum(b.entries), 0)::bigint,
    (select j.name from public.time_entries o join public.jobs j on j.id = o.job_id
     where o.user_id = p.id and o.check_out is null),
    sum(b.amount)::bigint
  from public.profiles p left join by_job b on b.user_id = p.id
  group by p.id
  order by 5 desc, 3
$$;

revoke execute on function public.report_by_job(date, date, uuid), public.report_by_user(date, date)
  from public, anon, authenticated;
grant execute on function public.report_by_job(date, date, uuid), public.report_by_user(date, date) to authenticated;

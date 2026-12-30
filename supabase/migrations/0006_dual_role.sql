-- Một tài khoản có thể có cả hai vai trò và tự chuyển qua lại.
-- Chạy MỘT lần trong Supabase > SQL Editor, sau 0005_admin_manage_entries.sql.

-- role là vai trò đang dùng, mọi phân quyền vẫn dựa vào nó. dual = được tự chuyển giữa user và admin.
alter table public.profiles add column dual boolean not null default false;

create function public.switch_role(p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Không cần chấm công ra trước: ca đang mở vẫn chạy, chuyển lại vai trò user để chấm ra.
  update public.profiles set role = p_role where id = auth.uid() and dual;
  if not found then
    raise exception 'cannot switch role' using errcode = 'ZK011';
  end if;
end $$;

-- p_role: 'user', 'admin' hoặc 'both'.
create or replace function public.admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  -- Không tự hạ quyền, nhờ vậy hệ thống luôn còn ít nhất một người có quyền admin.
  if p_user = auth.uid() and p_role = 'user' then
    raise exception 'cannot demote yourself' using errcode = 'ZK004';
  end if;
  -- Người chỉ là admin không có nút chấm công ra nên phải kết thúc lượt đang mở trước.
  if p_role = 'admin' and exists (
    select 1 from public.time_entries where user_id = p_user and check_out is null
  ) then
    raise exception 'user has an open entry' using errcode = 'ZK005';
  end if;
  -- 'both' giữ nguyên vai trò đang dùng, người đó tự chuyển.
  update public.profiles
  set role = case when p_role = 'both' then role else p_role end, dual = (p_role = 'both')
  where id = p_user;
  if not found then
    raise exception 'user not found' using errcode = 'ZK006';
  end if;
end $$;

-- Như 0005, nhưng thêm ca được cho người có cả hai vai trò dù họ đang ở vai trò nào.
create or replace function public.admin_save_entry(p_id uuid, p_job uuid, p_in timestamptz, p_out timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_admin_only boolean;
  v_old public.time_entries;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select user_id into v_user from public.jobs where id = p_job;
  if not found then
    raise exception 'job not found' using errcode = 'ZK001';
  end if;
  -- Khoá theo người để hai thao tác cùng lúc không tạo ra ca trùng giờ.
  select role = 'admin' and not dual into v_admin_only from public.profiles where id = v_user for update;

  if p_id is null then
    if v_admin_only then
      raise exception 'admins do not track time' using errcode = 'ZK003';
    end if;
  else
    select * into v_old from public.time_entries where id = p_id for update;
    if not found then
      raise exception 'entry not found' using errcode = 'ZK010';
    end if;
    if v_old.user_id <> v_user then
      raise exception 'job belongs to someone else' using errcode = 'ZK001';
    end if;
  end if;

  if p_in is null or p_out <= p_in or (p_out is null and (p_id is null or v_old.check_out is not null)) then
    raise exception 'invalid times' using errcode = 'ZK007';
  end if;
  if p_in > now() or p_out > now() then
    raise exception 'times in the future' using errcode = 'ZK008';
  end if;
  -- Ca này kết thúc đúng lúc ca kia bắt đầu thì không tính là trùng.
  if exists (
    select 1 from public.time_entries e
    where e.user_id = v_user and e.id is distinct from p_id
      and e.check_in < coalesce(p_out, 'infinity') and coalesce(e.check_out, 'infinity') > p_in
  ) then
    raise exception 'overlapping entry' using errcode = 'ZK009';
  end if;

  if p_id is null then
    insert into public.time_entries (user_id, job_id, check_in, check_out) values (v_user, p_job, p_in, p_out);
  else
    update public.time_entries set job_id = p_job, check_in = p_in, check_out = p_out where id = p_id;
  end if;
end $$;

-- Như 0001, nhưng cột role trả về 'both' cho người có cả hai vai trò.
create or replace function public.report_by_user(p_from date, p_to date)
returns table (user_id uuid, full_name text, email text, role text, total_minutes bigint, entry_count bigint, working_on text)
language sql stable set search_path = '' as $$
  select p.id, p.full_name, p.email, case when p.dual then 'both' else p.role end,
    coalesce(sum(e.total_minutes), 0), count(e.id),
    (select j.name from public.time_entries o join public.jobs j on j.id = o.job_id
     where o.user_id = p.id and o.check_out is null)
  from public.profiles p
  left join public.time_entries e
    on e.user_id = p.id and e.check_out is not null
    and e.check_in >= p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'
    and e.check_in < (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh'
  group by p.id
  order by 5 desc, 3
$$;

revoke execute on function public.switch_role(text) from public, anon, authenticated;
grant execute on function public.switch_role(text) to authenticated;

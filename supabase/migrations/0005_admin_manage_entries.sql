-- Admin thêm, sửa, xoá ca làm (time_entries) của người dùng. Người dùng vẫn không tự sửa được log.
-- Chạy MỘT lần trong Supabase > SQL Editor, sau 0004_admin_role_only.sql.

-- p_id null = thêm ca mới cho chủ của công việc p_job.
-- p_out null = giữ ca ở trạng thái đang làm, chỉ dùng được khi sửa ca đang mở.
create function public.admin_save_entry(p_id uuid, p_job uuid, p_in timestamptz, p_out timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_role text;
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
  select role into v_role from public.profiles where id = v_user for update;

  if p_id is null then
    if v_role = 'admin' then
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

create function public.admin_delete_entry(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  delete from public.time_entries where id = p_id;
  if not found then
    raise exception 'entry not found' using errcode = 'ZK010';
  end if;
end $$;

revoke execute on function
  public.admin_save_entry(uuid, uuid, timestamptz, timestamptz), public.admin_delete_entry(uuid)
from public, anon, authenticated;
grant execute on function
  public.admin_save_entry(uuid, uuid, timestamptz, timestamptz), public.admin_delete_entry(uuid)
to authenticated;

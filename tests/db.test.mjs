// Kiểm tra migration trên Postgres thật (PGlite): làm tròn phút, chấm công, RLS, báo cáo.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const ADMIN = "00000000-0000-0000-0000-00000000000c";
const db = new PGlite();

/** Chạy SQL như một user đã đăng nhập. */
async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid]);
    await tx.exec("set local role authenticated");
    return (await tx.query(sql, params)).rows;
  });
}
const code = (c) => (e) => e.code === c;

before(async () => {
  // Giả lập phần Supabase có sẵn, kể cả việc mặc định cấp toàn quyền cho anon/authenticated.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  for (const file of ["0001_init.sql", "0002_admin_manage.sql", "0003_admin_no_create_job.sql", "0004_admin_role_only.sql", "0005_admin_manage_entries.sql", "0006_dual_role.sql", "0007_hourly_rate.sql", "0008_payments.sql", "0009_user_payments.sql"])
    await db.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  for (const [id, name] of [[A, "An"], [B, "Bình"], [ADMIN, "Sếp"]])
    await db.query("insert into auth.users values ($1, $2, $3)", [id, `${name}@x.vn`, { full_name: name, role: "admin" }]);
  await db.query("update profiles set role = 'admin' where id = $1", [ADMIN]);
});

test("đăng ký tự tạo profile, luôn là role user", async () => {
  const [p] = await as(A, "select * from profiles");
  assert.equal(p.full_name, "An");
  assert.equal(p.role, "user");
});

test("làm tròn: hơn 30 giây mới lên 1 phút", async () => {
  const [job] = await as(A, "insert into jobs (name) values ('Tròn') returning id");
  const cases = [[0, 0], [30, 0], [31, 1], [60, 1], [90, 1], [91, 2], [3600, 60], [3630, 60], [3631, 61], [90059, 1501]];
  for (const [secs, minutes] of cases) {
    const { rows } = await db.query(
      `insert into time_entries (user_id, job_id, check_in, check_out)
       values ($1, $2, '2020-01-01Z', '2020-01-01Z'::timestamptz + $3 * interval '1 second') returning total_minutes`,
      [A, job.id, secs]);
    assert.equal(rows[0].total_minutes, minutes, `${secs}s`);
  }
});

test("chấm công vào/ra, mỗi người chỉ một lượt mở", async () => {
  const [j1] = await as(A, "insert into jobs (name) values ('Việc 1') returning id");
  const [j2] = await as(A, "insert into jobs (name) values ('Việc 2') returning id");
  await assert.rejects(as(A, "select check_out()"), code("ZK002"));
  await as(A, "select check_in($1)", [j1.id]);
  await assert.rejects(as(A, "select check_in($1)", [j2.id]), code("23505"));
  const [out] = await as(A, "select * from check_out()");
  assert.equal(out.total_minutes, 0);
  await assert.rejects(as(A, "select check_out()"), code("ZK002"));
  await assert.rejects(as(B, "select check_in($1)", [j1.id]), code("ZK001"));
  await as(A, "update jobs set archived_at = now() where id = $1", [j2.id]);
  await assert.rejects(as(A, "select check_in($1)", [j2.id]), code("ZK001"));
  await assert.rejects(as(A, "delete from jobs where id = $1", [j1.id]), code("23503"));
  assert.equal((await as(A, "delete from jobs where id = $1 returning id", [j2.id])).length, 1);
});

test("user không xem/sửa được dữ liệu người khác, không tự lên admin, không sửa log", async () => {
  assert.equal((await as(B, "select * from jobs")).length, 0);
  assert.equal((await as(B, "select * from time_entries")).length, 0);
  assert.equal((await as(B, "select * from profiles")).length, 1);
  assert.equal((await as(B, "update jobs set name = 'hack' returning id")).length, 0);
  assert.equal((await as(B, "delete from jobs returning id")).length, 0);
  assert.equal((await as(B, "select * from report_by_job('2000-01-01', '2100-01-01', $1)", [A])).length, 0);
  const denied = code("42501");
  await assert.rejects(as(B, "update profiles set role = 'admin'"), denied);
  await assert.rejects(as(B, "insert into jobs (name, user_id) values ('x', $1)", [A]), denied);
  await assert.rejects(as(A, "update time_entries set check_in = now()"), denied);
  await assert.rejects(as(A, "delete from time_entries"), denied);
  await assert.rejects(db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    await tx.query("select * from profiles");
  }), denied);
});

test("báo cáo theo ngày giờ Việt Nam; admin xem được tất cả", async () => {
  const [job] = await as(B, "insert into jobs (name) values ('Đêm') returning id");
  // 23:30 ngày 10 và 00:30 ngày 11 giờ VN
  await db.query(`insert into time_entries (user_id, job_id, check_in, check_out) values
    ($1, $2, '2021-05-10T23:30+07', '2021-05-11T00:10+07'),
    ($1, $2, '2021-05-11T00:30+07', '2021-05-11T01:00+07')`, [B, job.id]);
  const daily = await as(B, "select day::text, total_minutes::int m from report_daily('2021-05-09', '2021-05-11', $1)", [B]);
  assert.deepEqual(daily.map((r) => [r.day, r.m]), [["2021-05-09", 0], ["2021-05-10", 40], ["2021-05-11", 30]]);
  const [byJob] = await as(ADMIN, "select * from report_by_job('2021-05-10', '2021-05-10', $1)", [B]);
  assert.equal(Number(byJob.total_minutes), 40);
  const users = await as(ADMIN, "select * from report_by_user('2021-05-01', '2021-05-31')");
  assert.equal(users.length, 3);
  assert.equal(Number(users[0].total_minutes), 70);
  assert.equal((await as(A, "select * from report_by_user('2021-05-01', '2021-05-31')")).length, 1);
});

test("admin sửa, xoá công việc của user nhưng không thêm và không chấm công", async () => {
  await assert.rejects(as(ADMIN, "insert into jobs (name, user_id) values ('Giao', $1)", [B]), code("42501"));
  const [job] = await as(B, "insert into jobs (name) values ('Của B') returning id");
  assert.equal((await as(ADMIN, "update jobs set name = 'Giao 2' where id = $1 returning id", [job.id])).length, 1);
  await assert.rejects(as(ADMIN, "select check_in($1)", [job.id]), code("ZK003"));
  assert.equal((await as(ADMIN, "delete from jobs where id = $1 returning id", [job.id])).length, 1);
});

test("admin chỉ đổi được vai trò; user thường thì không", async () => {
  const update = (by, id, role) => as(by, "select admin_set_role($1, $2)", [id, role]);
  await assert.rejects(update(B, B, "admin"), code("42501"));
  await assert.rejects(update(ADMIN, ADMIN, "user"), code("ZK004"));
  await assert.rejects(update(ADMIN, "00000000-0000-0000-0000-0000000000ff", "user"), code("ZK006"));
  await assert.rejects(update(ADMIN, B, "boss"), code("23514"));
  const [job] = await as(B, "insert into jobs (name) values ('Mở') returning id");
  await as(B, "select check_in($1)", [job.id]);
  await assert.rejects(update(ADMIN, B, "admin"), code("ZK005"));
  await as(B, "select check_out()");
  await update(ADMIN, B, "admin");
  await update(ADMIN, B, "user");
  await db.query("update auth.users set email = 'moi@x.vn' where id = $1", [B]);
  assert.equal((await as(ADMIN, "update profiles set full_name = 'Tên khác' where id = $1 returning id", [B])).length, 0);
  await assert.rejects(as(ADMIN, "update profiles set email = 'x@x.vn' where id = $1", [B]), code("42501"));
  const [p] = await as(B, "select * from profiles");
  assert.deepEqual([p.full_name, p.role, p.email], ["Bình", "user", "moi@x.vn"]);
});

test("chỉ admin thêm, sửa, xoá được ca làm", async () => {
  const save = (by, id, job, from, to) => as(by, "select admin_save_entry($1, $2, $3, $4)", [id, job, from, to]);
  const list = (job) => as(ADMIN, "select * from time_entries where job_id = $1 order by check_in", [job]);
  const [job] = await as(B, "insert into jobs (name) values ('Ca') returning id");
  const [other] = await as(A, "insert into jobs (name) values ('Ca của A') returning id");

  await assert.rejects(save(B, null, job.id, "2022-01-01T08:00+07", "2022-01-01T12:00+07"), code("42501"));
  await save(ADMIN, null, job.id, "2022-01-01T08:00+07", "2022-01-01T12:00+07");
  const [entry] = await list(job.id);
  assert.deepEqual([entry.user_id, entry.total_minutes], [B, 240]);

  // Trùng giờ, sai thứ tự, thiếu giờ ra, ở tương lai.
  await assert.rejects(save(ADMIN, null, job.id, "2022-01-01T11:59+07", "2022-01-01T13:00+07"), code("ZK009"));
  await assert.rejects(save(ADMIN, null, job.id, "2022-01-02T09:00+07", "2022-01-02T09:00+07"), code("ZK007"));
  await assert.rejects(save(ADMIN, null, job.id, "2022-01-02T09:00+07", null), code("ZK007"));
  await assert.rejects(save(ADMIN, entry.id, job.id, "2022-01-01T08:00+07", null), code("ZK007"));
  await assert.rejects(save(ADMIN, null, job.id, "2022-01-02T09:00+07", "2999-01-01T09:00+07"), code("ZK008"));
  // Ca liền nhau, và ca trùng giờ của người khác, thì được.
  await save(ADMIN, null, job.id, "2022-01-01T12:00+07", "2022-01-01T13:00+07");
  await save(ADMIN, null, other.id, "2022-01-01T08:00+07", "2022-01-01T12:00+07");

  await save(ADMIN, entry.id, job.id, "2022-01-01T09:00+07", "2022-01-01T12:00+07");
  assert.equal((await list(job.id))[0].total_minutes, 180);
  await assert.rejects(save(ADMIN, entry.id, other.id, "2022-01-01T09:00+07", "2022-01-01T10:00+07"), code("ZK001"));

  // Ca đang mở: không kéo lùi qua ca khác được; sửa giờ vào mà vẫn mở, rồi chấm ra giúp.
  await as(B, "select check_in($1)", [job.id]);
  const open = (await list(job.id)).at(-1);
  await assert.rejects(save(ADMIN, open.id, job.id, "2022-01-01T08:00+07", null), code("ZK009"));
  await db.query("delete from time_entries where user_id = $1 and check_in > '2022-02-01Z' and id <> $2", [B, open.id]);
  await save(ADMIN, open.id, job.id, "2022-02-01T08:00+07", null);
  await assert.rejects(save(ADMIN, null, job.id, "2022-02-02T08:00+07", "2022-02-02T09:00+07"), code("ZK009"));
  await save(ADMIN, open.id, job.id, "2022-02-01T08:00+07", "2022-02-01T09:00+07");
  await assert.rejects(as(B, "select check_out()"), code("ZK002"));

  await assert.rejects(as(B, "select admin_delete_entry($1)", [entry.id]), code("42501"));
  await as(ADMIN, "select admin_delete_entry($1)", [entry.id]);
  await assert.rejects(as(ADMIN, "select admin_delete_entry($1)", [entry.id]), code("ZK010"));
  assert.equal((await list(job.id)).length, 2);
});

test("tài khoản có cả hai vai trò tự chuyển qua lại; người khác thì không", async () => {
  const go = (role) => as(B, "select switch_role($1)", [role]);
  const me = async () => (await as(B, "select role, dual from profiles where id = $1", [B]))[0];
  await assert.rejects(go("admin"), code("ZK011"));
  await assert.rejects(as(B, "update profiles set dual = true"), code("42501"));
  await assert.rejects(as(B, "select admin_set_role($1, 'both')", [B]), code("42501"));

  await as(ADMIN, "select admin_set_role($1, 'both')", [B]);
  assert.deepEqual(await me(), { role: "user", dual: true });
  await assert.rejects(as(B, "select admin_delete_entry($1)", [B]), code("42501"));
  const [job] = await as(B, "insert into jobs (name) values ('Hai vai') returning id");
  await as(B, "select check_in($1)", [job.id]);

  // Đang có ca mở vẫn chuyển được; ở vai trò admin thì xem được mọi người nhưng không chấm công.
  await go("admin");
  assert.equal((await as(B, "select * from profiles")).length, 3);
  await assert.rejects(as(B, "select check_in($1)", [job.id]), code("ZK003"));
  const report = await as(ADMIN, "select role from report_by_user('2022-01-01', '2022-01-02') where user_id = $1", [B]);
  assert.equal(report[0].role, "both");
  await as(ADMIN, "select admin_save_entry(null, $1, '2023-01-01T08:00+07', '2023-01-01T09:00+07')", [job.id]);
  await assert.rejects(go("boss"), code("23514"));
  await assert.rejects(as(ADMIN, "select admin_set_role($1, 'admin')", [B]), code("ZK005"));
  await go("user");
  await as(B, "select check_out()");

  await as(ADMIN, "select admin_set_role($1, 'user')", [B]);
  assert.deepEqual(await me(), { role: "user", dual: false });
  await assert.rejects(go("admin"), code("ZK011"));
});

test("tiền công theo giờ: tính theo số phút, bỏ trống thì không có tiền", async () => {
  const add = (name, rate) => as(B, "insert into jobs (name, hourly_rate) values ($1, $2) returning id", [name, rate]);
  const [paid] = await add("Có tiền", 30000);
  const [odd] = await add("Tiền lẻ", 10001);
  const [free] = await add("Không tiền", null);
  await assert.rejects(add("Âm", -1), code("23514"));
  for (const [job, from, to] of [[paid, "08:00", "09:30"], [odd, "10:00", "10:50"], [free, "11:00", "12:00"]])
    await as(ADMIN, "select admin_save_entry(null, $1, $2, $3)", [job.id, `2024-03-01T${from}+07`, `2024-03-01T${to}+07`]);

  const amounts = async () => Object.fromEntries(
    (await as(B, "select * from report_by_job('2024-03-01', '2024-03-01', $1)", [B]))
      .map((r) => [r.job_name, r.total_amount === null ? null : Number(r.total_amount)]));
  // 90 phút × 30.000 = 45.000; 50 phút × 10.001 = 8.334,17
  assert.deepEqual(await amounts(), { "Có tiền": 45000, "Tiền lẻ": 8334, "Không tiền": null });
  const users = await as(ADMIN, "select * from report_by_user('2024-03-01', '2024-03-01')");
  const row = users.find((u) => u.user_id === B);
  assert.deepEqual([Number(row.total_minutes), Number(row.entry_count), Number(row.total_amount)], [200, 3, 53334]);
  assert.equal(users.find((u) => u.user_id === A).total_amount, null);

  await as(B, "update jobs set hourly_rate = 60000 where id = $1", [paid.id]);
  assert.equal((await amounts())["Có tiền"], 90000);
});

test("lương: người dùng ghi cho mình, admin ghi cho mọi người", async () => {
  const pay = (by, amount) =>
    as(by, "insert into payments (user_id, amount, paid_on) values ($1, $2, '2024-03-05') returning id", [B, amount]);
  const row = async (by) => (await as(by, "select * from payroll_summary()")).find((r) => r.user_id === B);
  const before = await row(ADMIN);
  // Khớp với báo cáo theo công việc của cả khoảng thời gian.
  const jobs = await as(B, "select * from report_by_job('2000-01-01', '2100-01-01', $1)", [B]);
  assert.equal(Number(before.earned), jobs.reduce((sum, job) => sum + Number(job.total_amount ?? 0), 0));
  assert.ok(Number(before.earned) > 0);
  assert.equal(Number(before.paid), 0);

  await assert.rejects(pay(A, 1000), code("42501"));
  await assert.rejects(pay(ADMIN, 0), code("23514"));
  const [payment] = await pay(ADMIN, 50000);
  await pay(ADMIN, 20000);
  assert.equal(Number((await row(B)).paid), 70000);
  assert.equal((await as(B, "select * from payroll_summary()")).length, 1);
  assert.equal((await as(B, "select * from payments")).length, 2);
  assert.equal((await as(A, "select * from payments")).length, 0);

  assert.equal((await as(B, "update payments set amount = 1 returning id")).length, 0);
  assert.equal((await as(B, "delete from payments returning id")).length, 0);
  await as(ADMIN, "update payments set amount = 40000 where id = $1", [payment.id]);
  assert.equal(Number((await row(B)).paid), 60000);
  await as(ADMIN, "delete from payments where id = $1", [payment.id]);
  assert.equal(Number((await row(B)).paid), 20000);

  // Người dùng ghi cho mình, chỉ sửa và xoá được lần do mình ghi; không giả được người ghi.
  await pay(B, 5000);
  assert.equal(Number((await row(B)).paid), 25000);
  assert.equal((await as(B, "update payments set amount = 6000 returning id")).length, 1);
  assert.equal(Number((await row(B)).paid), 26000);
  await assert.rejects(as(B, "update payments set created_by = user_id"), code("42501"));
  assert.equal((await as(A, "delete from payments returning id")).length, 0);
  assert.equal((await as(B, "delete from payments returning id")).length, 1);
  assert.equal(Number((await row(ADMIN)).paid), 20000);
});

test("xoá tài khoản xoá luôn dữ liệu", async () => {
  await db.query("delete from auth.users where id = $1", [A]);
  const { rows } = await db.query("select count(*)::int n from time_entries where user_id = $1", [A]);
  assert.equal(rows[0].n, 0);
});

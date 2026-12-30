"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireProfile } from "@/lib/auth";
import { formatMinutes, today } from "@/lib/format";
import { dayParam, isUuid } from "@/lib/params";
import { createAuthAdmin, createClient } from "@/lib/supabase";
import type { FormState, RoleChoice, TimeEntry } from "@/lib/types";

// Các câu lệnh chạy bằng phiên của người dùng và bị RLS giới hạn nên không kiểm tra quyền lại.
// Riêng createAuthAdmin() bỏ qua phân quyền: luôn gọi requireAdmin() trước, hoặc chỉ dùng trên chính tài khoản
// đang đăng nhập sau khi đã kiểm tra mật khẩu (changeEmail).

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
/** "30.000" -> 30000; để trống -> null; không phải số -> NaN. */
function moneyField(form: FormData, key: string) {
  const digits = text(form, key).replace(/[.\s]/g, "");
  if (!digits) return null;
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}
const refresh = () => revalidatePath("/", "layout");

function fail(error: { code?: string; message: string }): FormState {
  switch (error.code) {
    case "ZK001":
      return { error: "Công việc không tồn tại hoặc đã được lưu trữ." };
    case "ZK002":
      return { error: "Bạn chưa chấm công vào, hoặc đã chấm công ra rồi." };
    case "ZK003":
      return { error: "Quản trị viên không chấm công." };
    case "ZK004":
      return { error: "Bạn không thể tự bỏ quyền quản trị của mình." };
    case "ZK005":
      return { error: "Người này đang chấm công. Hãy chờ họ chấm công ra rồi mới đổi thành quản trị viên." };
    case "ZK006":
    case "user_not_found":
      return { error: "Người dùng không tồn tại." };
    case "ZK007":
      return { error: "Giờ ra phải sau giờ vào." };
    case "ZK008":
      return { error: "Giờ vào và giờ ra không được ở tương lai." };
    case "ZK009":
      return { error: "Ca này trùng giờ với một ca khác của người này." };
    case "ZK010":
      return { error: "Ca làm không tồn tại hoặc đã bị xoá." };
    case "same_password":
      return { error: "Mật khẩu mới phải khác mật khẩu hiện tại." };
    case "23505":
      return { error: "Bạn đang có một lượt chấm công chưa kết thúc." };
    case "23503":
      return { error: "Công việc đã có log chấm công nên không xoá được. Hãy dùng “Lưu trữ”." };
    case "invalid_credentials":
      return { error: "Email hoặc mật khẩu không đúng." };
    case "email_not_confirmed":
      return { error: "Email chưa được xác nhận. Hãy kiểm tra hộp thư." };
    case "user_already_exists":
    case "email_exists":
      return { error: "Email này đã được đăng ký." };
    case "weak_password":
      return { error: "Mật khẩu quá ngắn, cần ít nhất 6 ký tự." };
    case "email_address_invalid":
    case "validation_failed":
      return { error: "Email không hợp lệ." };
    case "signup_disabled":
      return { error: "Hệ thống đang tắt đăng ký tài khoản mới." };
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return { error: "Thao tác quá nhiều lần, hãy thử lại sau." };
  }
  console.error(error);
  return { error: "Có lỗi xảy ra, hãy thử lại." };
}

const NO_SECRET: FormState = { error: "Server chưa cấu hình SUPABASE_SECRET_KEY nên chưa làm được việc này." };

// ---------------------------------------------------------------- Tài khoản

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get("password") ?? "") });
  if (error) return { ...fail(error), email };
  refresh();
  redirect("/");
}

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email");
  const fullName = text(form, "full_name").slice(0, 100);
  const password = String(form.get("password") ?? "");
  const values = { email, fullName };
  if (!fullName) return { error: "Hãy nhập họ tên.", ...values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
  if (error) return { ...fail(error), ...values };
  if (!data.session) return { ok: "Đã đăng ký. Hãy mở email để xác nhận rồi đăng nhập." };
  refresh();
  redirect("/");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  refresh();
  redirect("/login");
}

/** Chỉ tài khoản có cả hai vai trò chuyển được; hàm trong DB kiểm tra. */
export async function switchRole(form: FormData) {
  const role = form.get("role") === "admin" ? "admin" : "user";
  const supabase = await createClient();
  const { error } = await supabase.rpc("switch_role", { p_role: role });
  if (error) throw new Error(error.message);
  refresh();
  redirect(role === "admin" ? "/admin" : "/");
}

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const fullName = text(form, "full_name").slice(0, 100);
  if (!fullName) return { error: "Hãy nhập họ tên." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect("/login");
  const { error } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", data.claims.sub);
  if (error) return fail(error);
  refresh();
  return { ok: "Đã lưu." };
}

async function checkPassword(supabase: Awaited<ReturnType<typeof createClient>>, email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "invalid_credentials") return { error: "Mật khẩu hiện tại không đúng." };
  return error && fail(error);
}

/** Email cũng là tên đăng nhập. Trigger trong DB tự cập nhật profiles.email theo. */
export async function changeEmail(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  if (!email) return { error: "Hãy nhập email mới." };
  const profile = await requireProfile();
  if (email === profile.email.toLowerCase()) return { error: "Đây đang là email của bạn.", email };

  const supabase = await createClient();
  const wrong = await checkPassword(supabase, profile.email, String(form.get("current_password") ?? ""));
  if (wrong) return { ...wrong, email };
  // Không dùng auth.updateUser(): nó luôn gửi thư xác nhận, mà dịch vụ thư miễn phí của Supabase không gửi được cho mọi người.
  const admin = createAuthAdmin();
  if (!admin) return { ...NO_SECRET, email };
  const { error } = await admin.updateUserById(profile.id, { email, email_confirm: true });
  // Email trùng bị Supabase báo thành lỗi 500 không có mã.
  if (error?.status === 500) return { error: "Không đổi được. Có thể email này đã được đăng ký.", email };
  if (error) return { ...fail(error), email };
  refresh();
  return { ok: `Đã đổi email. Lần sau hãy đăng nhập bằng ${email}.` };
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const current = String(form.get("current_password") ?? "");
  const password = String(form.get("new_password") ?? "");
  if (!password) return { error: "Hãy nhập mật khẩu mới." };
  if (password !== form.get("confirm_password")) return { error: "Mật khẩu nhập lại không khớp." };

  const { email } = await requireProfile();
  const supabase = await createClient();
  const wrong = await checkPassword(supabase, email, current);
  if (wrong) return wrong;
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return fail(error);
  // Đăng xuất các thiết bị khác, giữ lại phiên này.
  await supabase.auth.signOut({ scope: "others" });
  return { ok: "Đã đổi mật khẩu." };
}

// ---------------------------------------------------------------- Admin quản lý người dùng

function roleField(form: FormData): RoleChoice {
  const role = form.get("role");
  return role === "admin" || role === "both" ? role : "user";
}

export async function adminCreateUser(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const email = text(form, "email").toLowerCase();
  const fullName = text(form, "full_name").slice(0, 100);
  const password = String(form.get("password") ?? "");
  const values = { email, fullName };
  if (!fullName || !email || !password) return { error: "Hãy nhập họ tên, email và mật khẩu.", ...values };
  const admin = createAuthAdmin();
  if (!admin) return { ...NO_SECRET, ...values };

  const { data, error } = await admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) return { ...fail(error), ...values };
  refresh();
  const role = roleField(form);
  if (role !== "user") {
    const supabase = await createClient();
    const { error: roleError } = await supabase.rpc("admin_set_role", {
      p_user: data.user.id,
      p_role: role,
    });
    if (roleError) {
      console.error(roleError);
      return { error: `Đã tạo ${email} nhưng chưa đặt được quyền quản trị. Hãy mở người dùng này để đặt lại.` };
    }
  }
  return { ok: `Đã tạo ${email}.` };
}

export async function adminSetRole(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, "id");
  if (!isUuid(id)) return { error: "Người dùng không tồn tại." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_role", { p_user: id, p_role: roleField(form) });
  if (error) return fail(error);
  refresh();
  return { ok: "Đã lưu." };
}

export async function adminDeleteUser(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const id = text(form, "id");
  if (!isUuid(id)) return { error: "Người dùng không tồn tại." };
  if (id.toLowerCase() === me.id) return { error: "Bạn không thể xoá tài khoản của chính mình." };
  const admin = createAuthAdmin();
  if (!admin) return NO_SECRET;
  const { error } = await admin.deleteUser(id);
  if (error) return fail(error);
  refresh();
  redirect("/admin/users");
}

// ---------------------------------------------------------------- Admin quản lý ca làm

/** Ghép ô ngày và ô giờ (giờ Việt Nam) thành thời điểm; null nếu nhập sai. */
function momentField(form: FormData, name: string) {
  const day = dayParam(text(form, `${name}_day`));
  const time = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text(form, `${name}_time`));
  if (!day || !time) return null;
  const [, hour, minute, second = "00"] = time;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  return `${day}T${hour.padStart(2, "0")}:${minute}:${second}+07:00`;
}

/** Không có id = thêm ca mới. Quyền admin do hàm trong DB kiểm tra. */
export async function adminSaveEntry(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, "id");
  const jobId = text(form, "job_id");
  if (id && !isUuid(id)) return { error: "Ca làm không tồn tại hoặc đã bị xoá." };
  if (!isUuid(jobId)) return { error: "Hãy chọn công việc." };
  const checkIn = momentField(form, "in");
  const running = form.get("running") === "on";
  const checkOut = running ? null : momentField(form, "out");
  if (!checkIn || (!running && !checkOut)) return { error: "Ngày hoặc giờ không hợp lệ." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_entry", {
    p_id: id || null,
    p_job: jobId,
    p_in: checkIn,
    p_out: checkOut,
  });
  if (error) return fail(error);
  refresh();
  return { ok: id ? "Đã lưu." : "Đã thêm ca." };
}

export async function adminDeleteEntry(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, "id");
  if (!isUuid(id)) return { error: "Ca làm không tồn tại hoặc đã bị xoá." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_entry", { p_id: id });
  if (error) return fail(error);
  refresh();
  return {};
}

// ---------------------------------------------------------------- Ghi nhận trả lương

// Người dùng ghi cho mình và sửa, xoá lần do mình ghi; admin làm được với mọi người. RLS kiểm tra quyền.
// Sửa, xoá sai quyền thì RLS không báo lỗi mà trả về 0 dòng.
const NO_PAYMENT: FormState = { error: "Lần trả này không còn, hoặc do quản trị viên ghi nên bạn không sửa được." };

/** Không có id = ghi lần trả mới. */
export async function savePayment(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, "id");
  const userId = text(form, "user_id");
  if ((id && !isUuid(id)) || !isUuid(userId)) return { error: "Người dùng hoặc lần trả lương không tồn tại." };
  const amount = moneyField(form, "amount");
  if (!amount || amount > 9_999_999_999) return { error: "Hãy nhập số tiền đã trả." };
  const paidOn = dayParam(text(form, "paid_on"));
  if (!paidOn) return { error: "Ngày trả không hợp lệ." };
  if (paidOn > today()) return { error: "Ngày trả không được ở tương lai." };
  const fields = { amount, paid_on: paidOn, note: text(form, "note").slice(0, 500) };
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from("payments").update(fields).eq("id", id).select("id")
    : await supabase.from("payments").insert({ ...fields, user_id: userId }).select("id");
  if (error) return fail(error);
  if (data.length === 0) return NO_PAYMENT;
  refresh();
  return { ok: "Đã lưu." };
}

export async function deletePayment(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("payments").delete().eq("id", text(form, "id")).select("id");
  if (error) return fail(error);
  if (data.length === 0) return NO_PAYMENT;
  refresh();
  return {};
}

// ---------------------------------------------------------------- Công việc

const MAX_RATE = 100_000_000;

function jobFields(form: FormData) {
  const rate = moneyField(form, "hourly_rate");
  const fields = {
    name: text(form, "name").slice(0, 100),
    description: text(form, "description").slice(0, 1000),
    hourly_rate: rate,
  };
  let error: string | null = null;
  if (!fields.name) error = "Hãy nhập tên công việc.";
  // So sánh kiểu này để NaN (không phải số) cũng bị loại.
  else if (rate !== null && !(rate <= MAX_RATE)) error = "Tiền công phải là số từ 0 đến 100.000.000 đồng.";
  return { fields, error };
}

export async function createJob(_: FormState, form: FormData): Promise<FormState> {
  const { fields, error: invalid } = jobFields(form);
  if (invalid) return { error: invalid };
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").insert(fields);
  if (error) return fail(error);
  refresh();
  return { ok: `Đã thêm “${fields.name}”.` };
}

export async function updateJob(_: FormState, form: FormData): Promise<FormState> {
  const { fields, error: invalid } = jobFields(form);
  if (invalid) return { error: invalid };
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").update(fields).eq("id", text(form, "id"));
  if (error) return fail(error);
  refresh();
  return {};
}

export async function setJobArchived(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const archived_at = form.get("archived") === "true" ? new Date().toISOString() : null;
  const { error } = await supabase.from("jobs").update({ archived_at }).eq("id", text(form, "id"));
  if (error) return fail(error);
  refresh();
  return {};
}

export async function deleteJob(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").delete().eq("id", text(form, "id"));
  if (error) return fail(error);
  refresh();
  return {};
}

// ---------------------------------------------------------------- Chấm công

export async function checkIn(_: FormState, form: FormData): Promise<FormState> {
  const jobId = text(form, "job_id");
  if (!isUuid(jobId)) return { error: "Hãy chọn công việc." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("check_in", { p_job_id: jobId });
  refresh();
  return error ? fail(error) : {};
}

export async function checkOut(): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_out");
  refresh();
  if (error) return fail(error);
  return { ok: `Đã chấm công ra. Tổng thời gian: ${formatMinutes((data as TimeEntry).total_minutes ?? 0)}.` };
}

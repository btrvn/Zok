import type { Profile, RoleChoice } from "./types";

export const ROLE_LABELS: Record<RoleChoice, string> = {
  user: "Người dùng",
  admin: "Quản trị viên",
  both: "Cả hai vai trò",
};
export const roleChoice = (profile: Profile): RoleChoice => (profile.dual ? "both" : profile.role);

const TIME_ZONE = "Asia/Ho_Chi_Minh";
const DAY_MS = 86_400_000;

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const dateOnly = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));

/** 125 -> "2 giờ 5 phút" */
export function formatMinutes(total: number) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} phút`;
  return minutes === 0 ? `${hours} giờ` : `${hours} giờ ${minutes} phút`;
}

const money = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
/** 1250000 -> "1.250.000" */
export const formatNumber = (value: number) => money.format(value);
export const formatMoney = (value: number) => `${formatNumber(value)} đ`;
/** Tiền làm tròn đến đồng, giống báo cáo trong DB; null nếu công việc chưa đặt tiền công. */
export const earnings = (minutes: number, rate: number | null | undefined) =>
  rate == null ? null : Math.round((minutes * rate) / 60);

// Ngày dạng "YYYY-MM-DD" theo giờ Việt Nam.
export const today = () => dayKey.format(new Date());
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
/** Thời điểm 00:00 giờ Việt Nam của ngày đó. */
export const startOfDay = (day: string) => `${day}T00:00:00+07:00`;
export const startOfMonth = (day: string) => `${day.slice(0, 8)}01`;

const longDay = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const timeOnly = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Ngày "YYYY-MM-DD" theo giờ Việt Nam của một thời điểm. */
export const dayOf = (iso: string) => dayKey.format(new Date(iso));
/** "2026-12-03" -> "03/12/2026" */
export const formatDay = (day: string) => day.split("-").reverse().join("/");
/** "2026-12-03" -> "Thứ Năm, 3 tháng 12" */
export const formatDayLong = (day: string) => longDay.format(new Date(day));
export const formatTime = (iso: string) => timeOnly.format(new Date(iso));

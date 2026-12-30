export type Profile = {
  id: string;
  email: string;
  full_name: string;
  /** Vai trò đang dùng. */
  role: "user" | "admin";
  /** Có cả hai vai trò, tự chuyển qua lại được. */
  dual: boolean;
  created_at: string;
};

/** Vai trò admin gán cho một người. */
export type RoleChoice = Profile["role"] | "both";

export type Job = {
  id: string;
  user_id: string;
  name: string;
  description: string;
  archived_at: string | null;
  /** Đồng mỗi giờ; null = không tính tiền. */
  hourly_rate: number | null;
  created_at: string;
};

export type TimeEntry = {
  id: string;
  user_id: string;
  job_id: string;
  check_in: string;
  check_out: string | null;
  total_minutes: number | null;
};

export type EntryWithJob = TimeEntry & { jobs: { name: string } };
export type JobTotal = { job_id: string; job_name: string; total_minutes: number; entry_count: number; total_amount: number | null };
export type DayTotal = { day: string; total_minutes: number };
export type UserTotal = {
  user_id: string;
  full_name: string;
  email: string;
  role: RoleChoice;
  total_minutes: number;
  entry_count: number;
  working_on: string | null;
  total_amount: number | null;
};

export type Payment = { id: string; user_id: string; amount: number; paid_on: string; note: string; created_by: string | null; created_at: string };
export type Payroll = { user_id: string; full_name: string; email: string; role: RoleChoice; earned: number; paid: number };

/** all: từ lượt chấm công đầu tiên đến hôm nay. */
export type Range = { from: string; to: string; all?: boolean };

export type FormState = { error?: string; ok?: string; email?: string; fullName?: string };
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

import { switchRole } from "@/app/actions";
import type { Profile } from "@/lib/types";

const ROLES = [
  ["user", "User"],
  ["admin", "Admin"],
] as const;

/** Nút gạt vai trò trên nền lá, chỉ hiện cho tài khoản có cả hai vai trò. */
export function RoleSwitch({ role }: { role: Profile["role"] }) {
  return (
    <form action={switchRole} role="group" aria-label="Chuyển vai trò" className="flex rounded-xl bg-white/10 p-1 lg:mt-5">
      {ROLES.map(([value, label]) => (
        <button
          key={value}
          name="role"
          value={value}
          aria-pressed={role === value}
          className={`h-8 flex-1 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-white lg:text-sm ${
            role === value ? "bg-bacha text-dem" : "text-white/85 hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </form>
  );
}

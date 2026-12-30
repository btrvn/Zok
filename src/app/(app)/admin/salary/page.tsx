import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PayButton } from "@/components/payment-forms";
import { PaymentList } from "@/components/payment-list";
import { Stats } from "@/components/stats";
import { requireAdmin } from "@/lib/auth";
import { getPayments, getPayroll } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { parseUser } from "@/lib/params";
import type { SearchParams } from "@/lib/types";

export const metadata: Metadata = { title: "Lương" };

export default async function AdminSalaryPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const userId = parseUser(await searchParams);
  const [payroll, payments] = await Promise.all([getPayroll(), getPayments(userId)]);
  const names = Object.fromEntries(payroll.map((row) => [row.user_id, row.full_name || row.email]));
  // Người chỉ là admin không chấm công, chỉ hiện nếu còn số liệu cũ.
  const rows = payroll.filter((row) => row.role !== "admin" || row.earned > 0 || row.paid > 0);
  const sum = (value: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + value(row), 0);
  return (
    <>
      <PageHeader title="Lương" />
      <Stats
        wide
        items={[
          ["Tổng lương", formatMoney(sum((row) => row.earned))],
          ["Đã trả", formatMoney(sum((row) => row.paid))],
          // Không lấy phần trả dư của người này bù cho số nợ của người khác.
          ["Còn nợ", formatMoney(sum((row) => Math.max(0, row.earned - row.paid)))],
        ]}
      />
      <p className="text-sm text-muted">
        Tính từ trước đến nay, gồm các ca đã chấm ra của những công việc có đặt tiền công mỗi giờ.
      </p>
      <section className="card space-y-5">
        <h2>Lương theo người dùng</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">Chưa có người dùng nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th className="num">Tổng lương</th>
                  <th className="num">Đã trả</th>
                  <th className="num">Còn nợ</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const owed = row.earned - row.paid;
                  return (
                    <tr key={row.user_id}>
                      <td>
                        <Link href={`/admin/salary?user=${row.user_id}`} className="link">
                          {names[row.user_id]}
                        </Link>
                      </td>
                      <td data-label="Tổng lương" className="num">{formatMoney(row.earned)}</td>
                      <td data-label="Đã trả" className="num">{formatMoney(row.paid)}</td>
                      <td data-label="Còn nợ" className="num font-bold">
                        {owed < 0 ? `Trả dư ${formatMoney(-owed)}` : formatMoney(owed)}
                      </td>
                      <td className="text-right max-md:mt-3">
                        <PayButton userId={row.user_id} title={`Đã trả lương cho ${names[row.user_id]}`} owed={owed} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>{userId && names[userId] ? `Các lần đã trả cho ${names[userId]}` : "Các lần đã trả"}</h2>
          {userId && (
            <Link href="/admin/salary" className="link text-sm">
              Xem tất cả
            </Link>
          )}
        </div>
        <PaymentList payments={payments} names={names} />
      </section>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { chartUnit } from "@/lib/chart-data";
import { DailyChart } from "@/components/daily-chart";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { Stats } from "@/components/stats";
import { requireAdmin } from "@/lib/auth";
import { getDayTotals, getRange, getUserTotals, sumAmount, sumMinutes } from "@/lib/data";
import { formatMinutes, formatMoney, ROLE_LABELS } from "@/lib/format";
import { rangeQuery } from "@/lib/params";
import type { SearchParams } from "@/lib/types";

export const metadata: Metadata = { title: "Tổng quan" };

export default async function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const range = await getRange(await searchParams, null, null);
  const [users, days] = await Promise.all([getUserTotals(range), getDayTotals(range, null, null)]);
  const amount = sumAmount(users);
  return (
    <>
      <PageHeader title="Tổng quan" />
      <RangeFilter path="/admin" range={range} />
      <Stats
        items={[
          ["Tổng thời gian", formatMinutes(sumMinutes(users))],
          ...(amount === null ? [] : [["Tổng tiền", formatMoney(amount)] as [string, string]]),
          ["Đang làm việc", users.filter((user) => user.working_on !== null).length],
          ["Người dùng", users.filter((user) => user.role !== "admin").length],
        ]}
      />
      <section className="card space-y-5">
        <h2>Thời gian của mọi người theo {chartUnit(days)}</h2>
        <DailyChart data={days} />
      </section>
      <section className="card space-y-5">
        <h2>Thời gian theo người dùng</h2>
        <div className="overflow-x-auto">
          <table className="table table-stack">
            <thead>
              <tr>
                <th>Họ tên</th>
                <th>Email</th>
                <th>Đang làm</th>
                <th className="num">Số lượt</th>
                <th className="num">Tổng thời gian</th>
                {amount !== null && <th className="num">Tổng tiền</th>}
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.user_id}>
                  <td>
                    <Link href={`/admin/users/${user.user_id}?${new URLSearchParams(rangeQuery(range))}`} className="link">
                      {user.full_name || "(chưa đặt tên)"}
                    </Link>
                    {user.role !== "user" && <span className="badge ml-2">{ROLE_LABELS[user.role]}</span>}
                  </td>
                  <td data-label="Email">{user.email}</td>
                  <td data-label="Đang làm">{user.working_on === null ? "–" : <span className="badge badge-on">{user.working_on}</span>}</td>
                  <td data-label="Số lượt" className="num">{user.entry_count}</td>
                  <td data-label="Tổng thời gian" className="num font-bold">{formatMinutes(user.total_minutes)}</td>
                  {amount !== null && (
                    <td data-label="Tổng tiền" className="num font-bold">
                      {user.total_amount == null ? "–" : formatMoney(user.total_amount)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PayButton } from "@/components/payment-forms";
import { PaymentList } from "@/components/payment-list";
import { Stats } from "@/components/stats";
import { requireUser } from "@/lib/auth";
import { getPayments, getPayroll } from "@/lib/data";
import { formatMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Lương" };

export default async function SalaryPage() {
  const { id } = await requireUser();
  const [payroll, payments] = await Promise.all([getPayroll(), getPayments(id)]);
  const { earned, paid } = payroll.find((row) => row.user_id === id) ?? { earned: 0, paid: 0 };
  return (
    <>
      <PageHeader title="Lương">
        <PayButton userId={id} title="Bạn đã được trả lương" owed={earned - paid} primary />
      </PageHeader>
      <Stats
        wide
        items={[
          ["Tổng lương", formatMoney(earned)],
          ["Đã được trả", formatMoney(paid)],
          paid > earned ? ["Được trả dư", formatMoney(paid - earned)] : ["Còn nợ bạn", formatMoney(earned - paid)],
        ]}
      />
      <p className="text-sm text-muted">
        Tính từ trước đến nay, gồm các ca đã chấm ra của những công việc có đặt tiền công mỗi giờ.
      </p>
      <section className="card space-y-5">
        <h2>Các lần được trả</h2>
        <PaymentList payments={payments} viewerId={id} />
      </section>
    </>
  );
}

import { PAYMENT_LIMIT } from "@/lib/data";
import { formatDay, formatMoney } from "@/lib/format";
import type { Payment } from "@/lib/types";
import { PaymentActions } from "./payment-forms";

/** names: chỉ truyền ở trang admin, hiện tên người nhận và nút sửa, xoá. */
export function PaymentList({ payments, names }: { payments: Payment[]; names?: Record<string, string> }) {
  if (payments.length === 0) return <p className="text-sm text-muted">Chưa có lần trả lương nào.</p>;
  return (
    <>
      <ul className="divide-y divide-line border-t border-line text-sm">
        {payments.map((payment) => (
          <li key={payment.id} className="flex items-center gap-3 py-3.5">
            <div className="min-w-0 flex-1 break-words">
              <p className="font-bold">{formatMoney(payment.amount)}</p>
              <p className="text-muted">
                {formatDay(payment.paid_on)}
                {names && `, ${names[payment.user_id] ?? ""}`}
              </p>
              {payment.note && <p className="text-muted">{payment.note}</p>}
            </div>
            {names && <PaymentActions payment={payment} />}
          </li>
        ))}
      </ul>
      {payments.length === PAYMENT_LIMIT && (
        <p className="text-sm text-muted">Chỉ hiện {PAYMENT_LIMIT} lần gần nhất. Tổng số ở trên vẫn tính đủ.</p>
      )}
    </>
  );
}

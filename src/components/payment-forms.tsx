"use client";

import { startTransition, useActionState, useState } from "react";
import { adminDeletePayment, adminSavePayment } from "@/app/actions";
import { formatDay, formatMoney, today } from "@/lib/format";
import type { FormState, Payment } from "@/lib/types";
import { DateInput } from "./date-input";
import { FormMessage } from "./form-message";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { MoneyInput } from "./money-input";

type FormProps = { userId: string; payment?: Payment; owed?: number; onSaved: () => void };

function PaymentForm({ userId, payment, owed = 0, onSaved }: FormProps) {
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await adminSavePayment(prev, form);
    if (!result.error) onSaved();
    return result;
  }, {});
  return (
    // Dùng onSubmit vì với action={}, React xoá các ô đã nhập sau khi gửi, kể cả khi có lỗi.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => action(form));
      }}
      className="space-y-4"
    >
      {payment && <input type="hidden" name="id" value={payment.id} />}
      <input type="hidden" name="user_id" value={userId} />
      <MoneyInput
        name="amount"
        label="Số tiền đã trả"
        unit="đ"
        maxDigits={10}
        required
        defaultValue={payment?.amount ?? (owed > 0 ? owed : null)}
      />
      <DateInput name="paid_on" label="Ngày trả" defaultValue={payment?.paid_on ?? today()} />
      <label className="field">
        <span>Ghi chú (không bắt buộc)</span>
        <input className="input" name="note" maxLength={500} autoComplete="off" defaultValue={payment?.note} />
      </label>
      {state.error && <FormMessage state={state} />}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Đang lưu…" : "Lưu"}
      </button>
    </form>
  );
}

export function PayButton({ userId, name, owed }: { userId: string; name: string; owed: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        Ghi nhận trả lương
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Đã trả lương cho ${name}`}>
        <PaymentForm userId={userId} owed={owed} onSaved={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function PaymentActions({ payment }: { payment: Payment }) {
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = () => setDialog(null);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await adminDeletePayment(prev, form);
    if (!result.error) close();
    return result;
  }, {});
  return (
    <div className="-mr-2 flex">
      <button className="btn-icon" aria-label="Sửa lần trả" title="Sửa" onClick={() => setDialog("edit")}>
        <Icon name="edit" />
      </button>
      <button className="btn-icon hover:text-danger" aria-label="Xoá lần trả" title="Xoá" onClick={() => setDialog("delete")}>
        <Icon name="trash" />
      </button>
      <Modal open={dialog === "edit"} onClose={close} title="Sửa lần trả lương">
        <PaymentForm userId={payment.user_id} payment={payment} onSaved={close} />
      </Modal>
      <Modal open={dialog === "delete"} onClose={close} title="Xoá lần trả lương này?">
        <form action={action} className="space-y-6">
          <input type="hidden" name="id" value={payment.id} />
          <p className="text-sm text-muted">
            {formatMoney(payment.amount)}, ngày {formatDay(payment.paid_on)}. Số còn nợ sẽ tăng lại tương ứng.
          </p>
          <FormMessage state={state} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={close}>
              Giữ lại
            </button>
            <button className="btn-danger" disabled={pending}>
              {pending ? "Đang xoá…" : "Xoá"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

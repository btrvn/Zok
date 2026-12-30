"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/format";

type Props = {
  name: string;
  label: string;
  unit: string;
  defaultValue?: number | null;
  placeholder?: string;
  maxDigits: number;
  required?: boolean;
  onValue?: (value: number) => void;
};

/** Ô nhập tiền, tự thêm dấu chấm ngăn hàng nghìn khi gõ. Server đọc lại bằng moneyField(). */
export function MoneyInput({ name, label, unit, defaultValue, placeholder, maxDigits, required, onValue }: Props) {
  const [value, setValue] = useState(defaultValue == null ? "" : formatNumber(defaultValue));
  return (
    <label className="field">
      <span>{label}</span>
      <span className="relative">
        <input
          className="input pr-16 tabular-nums"
          name={name}
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder}
          required={required}
          value={value}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "").slice(0, maxDigits);
            setValue(digits && formatNumber(Number(digits)));
            onValue?.(Number(digits));
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-muted">{unit}</span>
      </span>
    </label>
  );
}

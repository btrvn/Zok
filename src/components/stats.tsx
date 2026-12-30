type Props = {
  items: [label: string, value: string | number][];
  /** Các số đều dài như nhau (tiền): chia cột đều, màn hình hẹp thì xếp dọc. */
  wide?: boolean;
};

/** Dải 3 hoặc 4 số liệu chính, số đầu tiên nổi bật nhất. Có 4 số thì số thứ hai (tiền) cũng cần chỗ rộng. */
export function Stats({ items, wide }: Props) {
  const four = items.length === 4;
  return (
    <dl
      className={`grid gap-4 ${
        wide
          ? "lg:grid-cols-3"
          : `grid-cols-2 ${four ? "lg:grid-cols-[1.4fr_1.4fr_1fr_1fr]" : "sm:grid-cols-[2fr_1fr_1fr]"}`
      }`}
    >
      {items.map(([label, value], i) => (
        <div
          key={label}
          className={`flex min-w-0 flex-col justify-between gap-3 rounded-3xl p-5 sm:p-6 ${i === 0 ? "bg-la text-white" : "bg-surface"} ${!wide && (i === 0 || (four && i === 1)) ? "max-sm:col-span-2" : ""}`}
        >
          <dt className={`text-sm font-semibold ${i === 0 ? "text-bacha" : "text-muted"}`}>{label}</dt>
          <dd className={`text-3xl font-bold tracking-tight ${four || wide ? "xl:text-4xl" : "sm:text-4xl"}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

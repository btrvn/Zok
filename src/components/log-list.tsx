import Link from "next/link";
import { getEntries } from "@/lib/data";
import { rangeQuery } from "@/lib/params";
import type { Range } from "@/lib/types";
import type { Person } from "./entry-forms";
import { LogEntries } from "./log-entries";

type Props = {
  path: string;
  /** null = tất cả mọi người (chỉ admin xem được). */
  userId: string | null;
  range: Range;
  jobId: string | null;
  page: number;
  colors: Record<string, string>;
  /** Chỉ truyền ở trang admin: hiện nút sửa, xoá ca. */
  people?: Person[];
};

export async function LogList({ path, userId, range, jobId, page: requested, colors, people }: Props) {
  const { entries, count, page, pageCount } = await getEntries(userId, range, jobId, requested);
  const href = (n: number) =>
    `${path}?${new URLSearchParams({
      ...rangeQuery(range),
      ...(jobId ? { job: jobId } : {}),
      // Trang chi tiết người dùng đã có id trong đường dẫn, tham số này thừa nhưng vô hại.
      ...(people && userId ? { user: userId } : {}),
      page: String(n),
    })}`;
  return (
    <section className="card space-y-5">
      <h2>{count} {people ? "ca làm" : "lượt chấm công"}</h2>
      <LogEntries entries={entries} colors={colors} people={people} showPerson={userId === null} />
      {pageCount > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn" href={href(page - 1)}>Trang trước</Link> : <span />}
          <span className="font-semibold text-muted">
            Trang {page}/{pageCount}
          </span>
          {page < pageCount ? <Link className="btn" href={href(page + 1)}>Trang sau</Link> : <span />}
        </div>
      )}
    </section>
  );
}

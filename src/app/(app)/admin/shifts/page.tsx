import type { Metadata } from "next";
import { CreateEntryForm, type Person } from "@/components/entry-forms";
import { LogList } from "@/components/log-list";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { requireAdmin } from "@/lib/auth";
import { getAllJobs, getProfiles, getRange } from "@/lib/data";
import { roleChoice } from "@/lib/format";
import { jobColors } from "@/lib/job-colors";
import { parsePage, parseUser } from "@/lib/params";
import type { SearchParams } from "@/lib/types";

export const metadata: Metadata = { title: "Ca làm" };

export default async function AdminShiftsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const params = await searchParams;
  const userId = parseUser(params);
  const [profiles, jobs, range] = await Promise.all([getProfiles(), getAllJobs(), getRange(params, userId, null)]);
  const people: Person[] = profiles.map((profile) => ({
    id: profile.id,
    name: profile.full_name || profile.email,
    jobs: jobs
      .filter((job) => job.user_id === profile.id)
      .map(({ id, name, archived_at }) => ({ id, name, archived_at })),
  }));
  // Màu tính riêng theo từng người, giống trang chi tiết của họ.
  const colors = Object.assign({}, ...people.map(({ id }) => jobColors(jobs.filter((job) => job.user_id === id))));
  const workers = new Set(profiles.filter((profile) => roleChoice(profile) !== "admin").map((profile) => profile.id));
  // Đang lọc theo ai thì "Thêm ca" chọn sẵn người đó.
  const addable = people
    .filter((person) => workers.has(person.id))
    .sort((a, b) => Number(b.id === userId) - Number(a.id === userId));
  return (
    <>
      <PageHeader title="Ca làm">
        <CreateEntryForm key={userId} people={addable} />
      </PageHeader>
      <RangeFilter path="/admin/shifts" range={range} users={people} userId={userId} />
      <LogList
        path="/admin/shifts"
        userId={userId}
        range={range}
        jobId={null}
        page={parsePage(params)}
        colors={colors}
        people={people}
      />
    </>
  );
}

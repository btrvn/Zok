"use client";

import { startTransition, useActionState, useState } from "react";
import { adminDeleteEntry, adminSaveEntry } from "@/app/actions";
import { dayOf, formatDateTime, formatTime, today } from "@/lib/format";
import type { EntryWithJob, FormState } from "@/lib/types";
import { DateInput } from "./date-input";
import { FormMessage } from "./form-message";
import { Icon } from "./icon";
import { Modal } from "./modal";

export type JobOption = { id: string; name: string; archived_at: string | null };
export type Person = { id: string; name: string; jobs: JobOption[] };

function TimeInput({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  return (
    <label className="field">
      <span className="text-muted">{label}</span>
      {/* Không dùng type="time" vì trình duyệt có thể hiện AM/PM theo ngôn ngữ của máy. */}
      <input
        className="input tabular-nums"
        name={name}
        required
        autoComplete="off"
        placeholder="08:00"
        pattern="([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?"
        title="Giờ dạng 24 giờ, ví dụ 08:00 hoặc 17:30:15"
        defaultValue={defaultValue}
      />
    </label>
  );
}

function JobSelect({ jobs, defaultValue }: { jobs: JobOption[]; defaultValue?: string }) {
  if (jobs.length === 0) return <p className="text-sm text-muted">Người này chưa có công việc nào nên chưa thêm ca được.</p>;
  return (
    <label className="field">
      <span>Công việc</span>
      <select className="input" name="job_id" defaultValue={defaultValue}>
        {jobs.map((job) => (
          <option key={job.id} value={job.id}>
            {job.name}
            {job.archived_at && " (đã lưu trữ)"}
          </option>
        ))}
      </select>
    </label>
  );
}

type FormProps = { people: Person[]; entry?: EntryWithJob; onSaved: (state: FormState) => void };

function EntryForm({ people, entry, onSaved }: FormProps) {
  const [personId, setPersonId] = useState(people[0]?.id);
  const [running, setRunning] = useState(entry?.check_out === null);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await adminSaveEntry(prev, form);
    if (!result.error) onSaved(result);
    return result;
  }, {});
  const jobs = people.find((person) => person.id === personId)?.jobs ?? [];
  const day = entry ? dayOf(entry.check_in) : today();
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
      {entry && <input type="hidden" name="id" value={entry.id} />}
      {people.length > 1 && (
        <label className="field">
          <span>Người dùng</span>
          <select className="input" value={personId} onChange={(event) => setPersonId(event.target.value)}>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <JobSelect key={personId} jobs={jobs} defaultValue={entry?.job_id} />
      <div className="grid grid-cols-2 gap-3">
        <DateInput name="in_day" label="Ngày vào" defaultValue={day} />
        <TimeInput name="in_time" label="Giờ vào" defaultValue={entry && formatTime(entry.check_in)} />
      </div>
      {entry?.check_out === null && (
        <label className="flex items-center gap-2.5 text-sm font-semibold">
          <input
            type="checkbox"
            name="running"
            className="size-5 accent-accent"
            checked={running}
            onChange={(event) => setRunning(event.target.checked)}
          />
          Vẫn đang làm, chưa có giờ ra
        </label>
      )}
      {!running && (
        <div className="grid grid-cols-2 gap-3">
          <DateInput name="out_day" label="Ngày ra" defaultValue={entry?.check_out ? dayOf(entry.check_out) : day} />
          <TimeInput
            name="out_time"
            label="Giờ ra"
            defaultValue={entry?.check_out ? formatTime(entry.check_out) : undefined}
          />
        </div>
      )}
      {state.error && <FormMessage state={state} />}
      <button className="btn-primary w-full" disabled={pending || jobs.length === 0}>
        {pending ? "Đang lưu…" : entry ? "Lưu" : "Thêm"}
      </button>
    </form>
  );
}

/** Nhiều người thì có ô chọn người; một người thì thêm thẳng cho người đó. */
export function CreateEntryForm({ people }: { people: Person[] }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<FormState>({});
  return (
    <div className="flex flex-wrap items-center gap-4">
      {!open && <FormMessage state={saved} />}
      <button className="btn-primary" disabled={people.length === 0} onClick={() => setOpen(true)}>
        <Icon name="plus" />
        Thêm ca
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Thêm ca làm">
        <EntryForm
          people={people}
          onSaved={(state) => {
            setSaved(state);
            setOpen(false);
          }}
        />
      </Modal>
    </div>
  );
}

export function EntryActions({ entry, person }: { entry: EntryWithJob; person: Person }) {
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = () => setDialog(null);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await adminDeleteEntry(prev, form);
    if (!result.error) close();
    return result;
  }, {});
  return (
    <div className="-mr-2 flex">
      <button className="btn-icon" aria-label="Sửa ca" title="Sửa ca" onClick={() => setDialog("edit")}>
        <Icon name="edit" />
      </button>
      <button className="btn-icon hover:text-danger" aria-label="Xoá ca" title="Xoá ca" onClick={() => setDialog("delete")}>
        <Icon name="trash" />
      </button>
      <Modal open={dialog === "edit"} onClose={close} title={`Sửa ca của ${person.name}`}>
        <EntryForm people={[person]} entry={entry} onSaved={close} />
      </Modal>
      <Modal open={dialog === "delete"} onClose={close} title={`Xoá ca của ${person.name}?`}>
        <form action={action} className="space-y-6">
          <input type="hidden" name="id" value={entry.id} />
          <p className="text-sm text-muted">
            {entry.jobs.name}, vào lúc {formatDateTime(entry.check_in)}. Không khôi phục được.
          </p>
          <FormMessage state={state} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={close}>
              Giữ lại
            </button>
            <button className="btn-danger" disabled={pending}>
              {pending ? "Đang xoá…" : "Xoá ca"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

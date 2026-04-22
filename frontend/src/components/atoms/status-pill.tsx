import { classNames } from "@/lib/utils";
import { getAppointmentStatusLabel } from "@/lib/presentation";

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const map: Record<string, string> = {
    scheduled: "bg-amber-100 text-amber-900",
    confirmed: "bg-emerald-100 text-emerald-900",
    canceled: "bg-rose-100 text-rose-900",
    completed: "bg-slate-200 text-slate-800",
    no_show: "bg-orange-100 text-orange-900",
  };

  return (
    <span
      className={classNames(
        "inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em]",
        map[status] ?? "bg-slate-100 text-slate-700",
      )}
    >
      {getAppointmentStatusLabel(status, label)}
    </span>
  );
}

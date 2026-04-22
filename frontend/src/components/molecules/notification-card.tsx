import { Notification } from "@/lib/api";

export function NotificationCard({
  notification,
}: {
  notification: Notification;
}) {
  return (
    <article className="rounded-[24px] border border-[var(--line)] bg-white/70 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
        {notification.type}
      </p>
      <h3 className="mt-3 text-lg font-semibold">{notification.title}</h3>
      <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{notification.body}</p>
    </article>
  );
}

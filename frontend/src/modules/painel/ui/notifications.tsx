"use client";

import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Section,
  SkeletonText,
} from "@/design-system";
import { ActionForm } from "@/shared/forms";
import { dateTime } from "@/shared/lib";
import { useNotifications } from "../api/notifications";
import { notificationLabel } from "../model/overview";

export function Notifications({ zone }: { zone: string }) {
  const notifications = useNotifications();
  return (
    <Section title="Notificações">
      {notifications.pending ? <SkeletonText lines={3} /> : null}
      {notifications.error ? (
        <Alert
          tone="danger"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={notifications.reload}
            >
              Tentar novamente
            </Button>
          }
        >
          {notifications.error.message}
        </Alert>
      ) : null}
      {notifications.data?.length === 0 ? (
        <EmptyState title="Nenhuma notificação." />
      ) : null}
      {notifications.data?.length ? (
        <ul className="records">
          {notifications.data.map((notice) => (
            <li key={notice.id}>
              <span>
                {notificationLabel(notice.kind)} ·{" "}
                {dateTime(notice.createdAt, zone)}
              </span>
              {notice.readAt ? (
                <Badge tone="neutral">Lida</Badge>
              ) : (
                <ActionForm
                  fields={[]}
                  label="Marcar como lida"
                  onSubmit={() => notifications.markRead(notice.id)}
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

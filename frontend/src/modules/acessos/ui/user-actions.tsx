"use client";

import { Section } from "@/design-system";
import { ActionForm } from "@/shared/forms";
import {
  reissueInvitation,
  setNotesAccess,
  setUserActive,
} from "../api/access";
import type { User } from "../model/users";

export function UserActions({
  user,
  reload,
}: {
  user: User;
  reload: () => void;
}) {
  return (
    <Section title={user.displayName} level={3}>
      <ActionForm
        fields={[]}
        label={user.active ? "Desativar acesso" : "Reativar acesso"}
        onSubmit={async () => {
          await setUserActive(user.id, !user.active);
          reload();
        }}
      />
      {user.active && user.pendingInvite ? (
        <ActionForm
          fields={[]}
          label="Reenviar convite"
          onSubmit={async () => {
            await reissueInvitation(user.id);
          }}
        />
      ) : null}
      {user.role === "reception" ? (
        <ActionForm
          fields={[]}
          label={
            user.notesAccess
              ? "Revogar acesso a notas"
              : "Conceder acesso a notas"
          }
          onSubmit={async () => {
            await setNotesAccess(user.id, !user.notesAccess);
            reload();
          }}
        />
      ) : null}
    </Section>
  );
}

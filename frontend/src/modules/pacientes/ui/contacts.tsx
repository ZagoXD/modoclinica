"use client";

import { useState } from "react";
import {
  Button,
  Fault,
  FormDialog,
  Icon,
  Items,
  Section,
  SkeletonText,
  Toast,
} from "@/design-system";
import { ActionForm, checked, field, nullable, text } from "@/shared/forms";
import { saveResponsible, useResponsibles } from "../api/patients";

export function Contacts({
  path,
  editable,
}: {
  path: string;
  editable: boolean;
}) {
  const resource = useResponsibles(path);
  const [id, setId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  const row = resource.data?.find((entry) => entry.id === id);
  const fields = (entry?: typeof row) => [
    field("name", "Nome do responsável", {
      required: true,
      initial: entry?.name,
    }),
    field("relation", "Vínculo", {
      required: true,
      initial: entry?.relation,
    }),
    field("phone", "Telefone do responsável", {
      type: "tel",
      initial: entry?.phone,
    }),
    field("email", "E-mail do responsável", {
      type: "email",
      initial: entry?.email,
    }),
    field("legal", "Responsável legal", {
      type: "checkbox",
      initial: entry?.legal,
    }),
    field("primaryContact", "Contato principal", {
      type: "checkbox",
      initial: entry?.primaryContact,
    }),
    field("active", "Vínculo ativo", {
      type: "checkbox",
      initial: entry?.active ?? true,
    }),
  ];
  async function save(data: FormData, entryId?: string) {
    await saveResponsible(path, entryId, {
      name: text(data, "name"),
      relation: text(data, "relation"),
      phone: nullable(data, "phone"),
      email: nullable(data, "email"),
      legal: checked(data, "legal"),
      primaryContact: checked(data, "primaryContact"),
      active: checked(data, "active"),
    });
    resource.reload();
  }
  return (
    <Section
      title="Responsáveis"
      level={3}
      actions={
        editable ? (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Icon name="mais" />
            Novo responsável
          </Button>
        ) : undefined
      }
    >
      {resource.pending ? <SkeletonText /> : null}
      <Fault error={resource.error} />
      <Items items={resource.data}>
        {(rows) => (
          <ul>
            {rows.map((entry) => (
              <li key={entry.id}>
                {editable ? (
                  <Button variant="ghost" onClick={() => setId(entry.id)}>
                    {entry.name}
                  </Button>
                ) : (
                  entry.name
                )}{" "}
                · {entry.relation}
                {entry.primaryContact ? " · contato principal" : ""}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {editable && row ? (
        <ActionForm
          key={row.id}
          label="Salvar responsável"
          fields={fields(row)}
          onSubmit={(data) => save(data, row.id)}
        />
      ) : null}
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Novo responsável"
      >
        <ActionForm
          label="Adicionar responsável"
          fields={fields()}
          onSubmit={async (data) => {
            await save(data);
            setAdding(false);
            setAdded((count) => count + 1);
          }}
        />
      </FormDialog>
      {added ? (
        <Toast key={added} onDone={() => setAdded(0)}>
          Responsável adicionado.
        </Toast>
      ) : null}
    </Section>
  );
}

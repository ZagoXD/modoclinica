"use client";

import { useState } from "react";
import { Button, Fault, Items, Section, Wait } from "@/design-system";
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
  const row = resource.data?.find((entry) => entry.id === id);
  return (
    <Section title="Responsáveis" level={3}>
      {resource.pending ? <Wait /> : null}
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
      {editable ? (
        <>
          {row ? (
            <Button variant="secondary" onClick={() => setId(undefined)}>
              Novo responsável
            </Button>
          ) : null}
          <ActionForm
            key={row?.id ?? "new"}
            label={row ? "Salvar responsável" : "Adicionar responsável"}
            reset={!row}
            fields={[
              field("name", "Nome do responsável", {
                required: true,
                initial: row?.name,
              }),
              field("relation", "Vínculo", {
                required: true,
                initial: row?.relation,
              }),
              field("phone", "Telefone do responsável", {
                type: "tel",
                initial: row?.phone,
              }),
              field("email", "E-mail do responsável", {
                type: "email",
                initial: row?.email,
              }),
              field("legal", "Responsável legal", {
                type: "checkbox",
                initial: row?.legal,
              }),
              field("primaryContact", "Contato principal", {
                type: "checkbox",
                initial: row?.primaryContact,
              }),
              field("active", "Vínculo ativo", {
                type: "checkbox",
                initial: row?.active ?? true,
              }),
            ]}
            onSubmit={async (data) => {
              await saveResponsible(path, row?.id, {
                name: text(data, "name"),
                relation: text(data, "relation"),
                phone: nullable(data, "phone"),
                email: nullable(data, "email"),
                legal: checked(data, "legal"),
                primaryContact: checked(data, "primaryContact"),
                active: checked(data, "active"),
              });
              resource.reload();
            }}
          />
        </>
      ) : null}
    </Section>
  );
}

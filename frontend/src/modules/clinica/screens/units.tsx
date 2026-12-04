"use client";

import type { Unit } from "@/shared/api";
import { checked, Editor, field, text } from "@/shared/forms";
import { contactFields, contactPayload } from "../model/contact";
import { UnitHours } from "../ui/unit-hours";

export function Units({ editable }: { editable: boolean }) {
  return (
    <Editor<Unit>
      title="Unidades"
      singular="unidade"
      path="/units"
      editable={editable}
      fields={(row) => [
        field("code", "Código da unidade", {
          initial: row?.code,
          required: true,
        }),
        field("name", "Nome da unidade", {
          initial: row?.name,
          required: true,
        }),
        ...contactFields(row, true),
        field("active", "Unidade ativa", {
          type: "checkbox",
          initial: row?.active ?? true,
        }),
      ]}
      payload={(data) => ({
        code: text(data, "code"),
        name: text(data, "name"),
        ...contactPayload(data),
        active: checked(data, "active"),
      })}
      renderDetail={(row) => <UnitHours unit={row} editable={editable} />}
    />
  );
}

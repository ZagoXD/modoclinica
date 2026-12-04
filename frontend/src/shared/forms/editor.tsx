"use client";

import { type ReactNode, useState } from "react";
import { Card, Fault, Items, Wait } from "@/design-system";
import { api, type Entity, useResource } from "@/shared/api";
import { statuses } from "@/shared/lib";
import { ActionForm } from "./action-form";
import type { Field } from "./fields";

export function Editor<T extends Entity>({
  title,
  singular,
  path,
  editable,
  customEdit,
  fields,
  payload,
  renderDetail,
  onChanged,
}: {
  title: string;
  singular: string;
  path: string;
  editable: boolean;
  customEdit?: boolean;
  fields: (row?: T) => Field[];
  payload: (data: FormData) => unknown;
  renderDetail?: (row: T, reload: () => void) => ReactNode;
  onChanged?: () => void;
}) {
  const list = useResource<T[]>(path);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const row = list.data?.find((item) => item.id === selected);
  return (
    <Card title={title}>
      {editable && !creating ? (
        <button
          onClick={() => {
            setSelected(null);
            setCreating(true);
          }}
        >
          Adicionar {singular}
        </button>
      ) : null}
      {list.pending ? <Wait /> : null}
      <Fault error={list.error} />
      <Items items={list.data}>
        {(rows) => (
          <ul className="records">
            {rows.map((item) => (
              <li key={item.id}>
                <button
                  className="link-button"
                  aria-pressed={selected === item.id}
                  onClick={() => {
                    setCreating(false);
                    setSelected(item.id);
                  }}
                >
                  {item.name}
                </button>
                {item.state ? (
                  <small>{statuses[item.state] ?? item.state}</small>
                ) : item.active === false ? (
                  <small>Inativo</small>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {editable && (creating || (row && !customEdit)) ? (
        <div className="detail">
          <h3>{creating ? "Adicionar " + singular : row?.name}</h3>
          <ActionForm
            key={row?.id ?? "new"}
            fields={fields(row)}
            onSubmit={async (data) => {
              if (row) await api(path + "/" + row.id, "PUT", payload(data));
              else {
                const result = await api<{ id: string }>(
                  path,
                  "POST",
                  payload(data),
                );
                setCreating(false);
                setSelected(result.id);
              }
              list.reload();
              onChanged?.();
            }}
          />
        </div>
      ) : null}
      {row && renderDetail ? (
        <div className="detail" key={row.id}>
          {renderDetail(row, list.reload)}
        </div>
      ) : null}
    </Card>
  );
}

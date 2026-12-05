"use client";

import { type ReactNode, useState } from "react";
import {
  Button,
  Card,
  Fault,
  FormDialog,
  Icon,
  Items,
  SkeletonText,
  StatusBadge,
  Toast,
} from "@/design-system";
import { api, type Entity, useResource } from "@/shared/api";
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
  const [saved, setSaved] = useState(0);
  const row = list.data?.find((item) => item.id === selected);
  return (
    <Card
      title={title}
      actions={
        editable ? (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Icon name="mais" />
            Adicionar {singular}
          </Button>
        ) : undefined
      }
    >
      {list.pending ? <SkeletonText /> : null}
      <Fault error={list.error} />
      <Items items={list.data}>
        {(rows) => (
          <ul className="records">
            {rows.map((item) => (
              <li key={item.id}>
                <Button
                  variant="ghost"
                  aria-pressed={selected === item.id}
                  onClick={() => setSelected(item.id)}
                >
                  {item.name}
                </Button>
                {item.state ? (
                  <StatusBadge status={item.state} />
                ) : item.active === false ? (
                  <StatusBadge status="inactive" />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {editable && row && !customEdit ? (
        <div className="detail">
          <h3>{row.name}</h3>
          <ActionForm
            key={row.id}
            fields={fields(row)}
            onSubmit={async (data) => {
              await api(path + "/" + row.id, "PUT", payload(data));
              list.reload();
              onChanged?.();
            }}
          />
        </div>
      ) : null}
      <FormDialog
        open={creating}
        onClose={() => setCreating(false)}
        title={"Adicionar " + singular}
      >
        <ActionForm
          fields={fields()}
          label={"Adicionar " + singular}
          onSubmit={async (data) => {
            const result = await api<{ id: string }>(
              path,
              "POST",
              payload(data),
            );
            setCreating(false);
            setSelected(result.id);
            setSaved((count) => count + 1);
            list.reload();
            onChanged?.();
          }}
        />
      </FormDialog>
      {saved ? (
        <Toast key={saved} onDone={() => setSaved(0)}>
          Cadastro adicionado.
        </Toast>
      ) : null}
      {row && renderDetail ? (
        <div className="detail" key={row.id}>
          {renderDetail(row, list.reload)}
        </div>
      ) : null}
    </Card>
  );
}

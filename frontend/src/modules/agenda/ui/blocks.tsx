"use client";

import { useState } from "react";
import {
  Button,
  Card,
  Fault,
  FormDialog,
  Icon,
  Items,
  Select,
  SkeletonText,
  Toast,
} from "@/design-system";
import type { Actor, Entity } from "@/shared/api";
import { ActionForm, field, nullable, options, text } from "@/shared/forms";
import { dateTime, instantAt } from "@/shared/lib";
import { addBlock, removeBlock, useScheduleBlocks } from "../api/schedule";

export function Blocks({
  actor,
  dentists,
  units,
  day,
  zone,
  writable,
}: {
  actor: Actor;
  dentists?: Entity[];
  units?: Entity[];
  day: string;
  zone: string;
  writable: boolean;
}) {
  const [selectedId, setSelectedId] = useState(actor.dentistId ?? "");
  const blocks = useScheduleBlocks(selectedId, day, zone);
  const canManage = writable && actor.role !== "reception";
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  return (
    <Card
      title="Bloqueios de agenda"
      actions={
        canManage && selectedId ? (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Icon name="mais" />
            Novo bloqueio
          </Button>
        ) : undefined
      }
    >
      {actor.role === "dentist" ? null : (
        <label>
          Dentista do bloqueio
          <Select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            <option value="">Selecione</option>
            {dentists?.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {blocks.pending ? <SkeletonText /> : null}
      <Fault error={blocks.error} />
      <Items items={blocks.data} empty="Sem bloqueios neste dia.">
        {(rows) => (
          <ul>
            {rows.map((block) => (
              <li key={block.id}>
                {dateTime(block.start, zone)} – {dateTime(block.end, zone)} ·{" "}
                {block.reason}
              </li>
            ))}
          </ul>
        )}
      </Items>
      {canManage && selectedId ? (
        <>
          <FormDialog
            open={adding}
            onClose={() => setAdding(false)}
            title="Novo bloqueio"
            description="O horário bloqueado deixa de aparecer como livre na agenda do dentista."
          >
            <ActionForm
              label="Adicionar bloqueio"
              fields={[
                field("unitId", "Unidade (vazio para todas)", {
                  options: options(units),
                }),
                field("start", "Início do bloqueio", {
                  type: "datetime-local",
                  required: true,
                }),
                field("end", "Fim do bloqueio", {
                  type: "datetime-local",
                  required: true,
                }),
                field("reason", "Motivo do bloqueio", { required: true }),
              ]}
              onSubmit={async (data) => {
                await addBlock({
                  dentistId: selectedId,
                  unitId: nullable(data, "unitId"),
                  start: instantAt(text(data, "start"), zone),
                  end: instantAt(text(data, "end"), zone),
                  reason: text(data, "reason"),
                });
                blocks.reload();
                setAdding(false);
                setAdded((count) => count + 1);
              }}
            />
          </FormDialog>
          {added ? (
            <Toast key={added} onDone={() => setAdded(0)}>
              Bloqueio adicionado.
            </Toast>
          ) : null}
          {blocks.data?.length ? (
            <ActionForm
              label="Remover bloqueio"
              fields={[
                field("id", "Bloqueio", {
                  required: true,
                  options: blocks.data.map((block) => ({
                    value: block.id,
                    label: block.reason + " · " + dateTime(block.start, zone),
                  })),
                }),
              ]}
              onSubmit={async (data) => {
                await removeBlock(text(data, "id"));
                blocks.reload();
              }}
            />
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

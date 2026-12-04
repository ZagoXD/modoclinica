"use client";

import { useState } from "react";
import { Section } from "@/design-system";
import { ActionForm, checked, field, text } from "@/shared/forms";
import {
  downloadExport,
  prepareExport,
  resolveProtocol,
  verifyIdentity,
} from "../api/governance";
import { canExport, type Protocol } from "../model/protocols";

export function ProtocolActions({
  request,
  reload,
}: {
  request: Protocol;
  reload: () => void;
}) {
  const path = "/privacy/requests/" + request.id;
  const [prepared, setPrepared] = useState(false);
  return (
    <Section title={"Protocolo " + request.id} level={3} className="detail">
      {request.resolution ? <p>{request.resolution}</p> : null}
      {request.status === "open" ? (
        <ActionForm
          label="Verificar identidade"
          fields={[
            field("verified", "Identidade ou representação conferida", {
              type: "checkbox",
              required: true,
            }),
          ]}
          onSubmit={async (data) => {
            await verifyIdentity(path, checked(data, "verified"));
            reload();
          }}
        />
      ) : null}
      {request.status === "verified" ? (
        <>
          {canExport(request) ? (
            <div className="actions">
              <ActionForm
                label="Preparar exportação"
                fields={[]}
                onSubmit={async () => {
                  await prepareExport(path);
                  setPrepared(true);
                }}
              />
              {prepared ? (
                <ActionForm
                  label="Baixar exportação"
                  fields={[]}
                  onSubmit={async () => {
                    const result = await downloadExport(path);
                    const url = URL.createObjectURL(
                      new Blob([JSON.stringify(result, null, 2)], {
                        type: "application/json",
                      }),
                    );
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = "exportacao-" + request.id + ".json";
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setPrepared(false);
                  }}
                />
              ) : null}
            </div>
          ) : null}
          <ActionForm
            label="Encerrar protocolo"
            fields={[
              field("resolution", "Desfecho", {
                type: "textarea",
                required: true,
              }),
            ]}
            onSubmit={async (data) => {
              await resolveProtocol(path, text(data, "resolution"));
              reload();
            }}
          />
        </>
      ) : null}
    </Section>
  );
}

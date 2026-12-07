"use client";

import { type FormEvent, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Fault,
  Field,
  Select,
  SkeletonText,
} from "@/design-system";
import { api, type ApiSchema, useResource } from "@/shared/api";

const root = "/clinic/site/exits";
const kinds = { transfer: "Transferência", closure: "Encerramento" } as const;
type ExitKind = keyof typeof kinds;

export function DomainExits({
  hostname,
  onRequested,
}: {
  hostname: string | null;
  onRequested: () => void;
}) {
  const history = useResource<ApiSchema<"DomainExitView">[]>(root);
  const [kind, setKind] = useState<ExitKind>("transfer");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<Error>();
  const [notice, setNotice] = useState(false);
  const requestIds = useRef<Partial<Record<ExitKind, string>>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = (requestIds.current[kind] ??= crypto.randomUUID());
    setError(undefined);
    setNotice(false);
    setSubmitting(true);
    try {
      await api(root, "POST", { id, kind });
      delete requestIds.current[kind];
      setNotice(true);
      onRequested();
      history.reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setSubmitting(false);
    }
  }

  const open = history.data?.some((entry) => !entry.completedAt);
  return (
    <Card title="Transferência e encerramento do domínio">
      {history.pending ? <SkeletonText /> : null}
      <Fault error={error ?? history.error} />
      {history.error ? (
        <Button variant="secondary" onClick={history.reload}>
          Recarregar pedidos
        </Button>
      ) : null}
      {notice ? <Alert tone="success">Pedido enviado à operação.</Alert> : null}
      {history.data && history.data.length > 0 ? (
        <ul aria-label="Histórico de saída de domínio">
          {history.data.map((entry) => (
            <li key={entry.id}>
              {kinds[entry.kind as ExitKind]} de {entry.hostname} ·{" "}
              {entry.completedAt ? "Concluído" : "Aguardando operação"}
            </li>
          ))}
        </ul>
      ) : null}
      {hostname && history.data && !open ? (
        <form aria-label="Solicitar saída de domínio" onSubmit={submit}>
          <p>
            Ao enviar o pedido, o site deixa de responder em {hostname}. A
            operação acompanha a solicitação com o registrador.
          </p>
          <Field label="Tipo de pedido">
            {(control) => (
              <Select
                {...control}
                value={kind}
                disabled={submitting}
                onChange={(event) => setKind(event.target.value as ExitKind)}
              >
                <option value="transfer">Transferência</option>
                <option value="closure">Encerramento</option>
              </Select>
            )}
          </Field>
          <Button type="submit" loading={submitting} disabled={submitting}>
            Pausar site e solicitar saída
          </Button>
        </form>
      ) : null}
    </Card>
  );
}

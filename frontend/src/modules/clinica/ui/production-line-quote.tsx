"use client";

import { type FormEvent, useState } from "react";
import { Button, Card, Fault, Field, Input } from "@/design-system";
import { api, type ApiSchema } from "@/shared/api";

export function ProductionLineQuote({ editable }: { editable: boolean }) {
  const [quote, setQuote] = useState<ApiSchema<"TwilioLineQuote">>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const area = String(new FormData(event.currentTarget).get("area"));
    setQuote(undefined);
    setError(undefined);
    setLoading(true);
    try {
      setQuote(
        await api(
          `/clinic/whatsapp/production-lines/quote?area=${encodeURIComponent(area)}`,
        ),
      );
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card title="Linha dedicada">
      <form onSubmit={request}>
        <Field label="DDD da linha" required>
          {(control) => (
            <Input
              {...control}
              name="area"
              inputMode="numeric"
              pattern="[1-9][0-9]"
              maxLength={2}
              disabled={!editable}
              required
            />
          )}
        </Field>
        <Button type="submit" disabled={!editable} loading={loading}>
          Consultar cotação na Twilio
        </Button>
      </form>
      <Fault error={error} />
      {quote ? (
        <div role="status">
          <p>
            Linha {quote.number} ·{" "}
            {new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: quote.currency,
            }).format(Number(quote.monthly))}{" "}
            por mês na Twilio.
          </p>
          <p>
            A contratação depende da revisão da documentação da clínica. A
            ativação no WhatsApp é feita após a contratação da linha.
          </p>
        </div>
      ) : null}
    </Card>
  );
}

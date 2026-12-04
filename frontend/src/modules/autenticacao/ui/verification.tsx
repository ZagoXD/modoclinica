"use client";

import { Alert, Button, Card } from "@/design-system";
import type { ApiSchema } from "@/shared/api";
import { ActionForm, field, text } from "@/shared/forms";
import { verifySession } from "../api/account";

export function Verification({
  challenge,
  onBack,
  onVerified,
}: {
  challenge: ApiSchema<"MfaChallenge">;
  onBack: () => void;
  onVerified: (codes: string[]) => void;
}) {
  return (
    <Card title="Verificação em duas etapas">
      {challenge.enrollment ? (
        <Alert live={false} tone="info">
          Adicione a chave <code>{challenge.secret}</code> ao seu aplicativo
          autenticador TOTP e informe o código exibido.
          {challenge.uri ? (
            <>
              {" "}
              <a href={challenge.uri}>Abrir aplicativo autenticador</a>
            </>
          ) : null}
        </Alert>
      ) : (
        <p>Informe o código do aplicativo ou um código de recuperação.</p>
      )}
      <ActionForm
        fields={[field("code", "Código de verificação", { required: true })]}
        label="Verificar"
        onSubmit={async (data) => {
          const result = await verifySession({
            challenge: challenge.challenge,
            code: text(data, "code"),
          });
          onVerified(result.recoveryCodes);
        }}
      />
      <Button variant="secondary" onClick={onBack}>
        Voltar ao login
      </Button>
    </Card>
  );
}

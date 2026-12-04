"use client";

import { Button, Fault } from "@/design-system";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <>
      <Fault error={error} />
      <Button variant="secondary" onClick={reset}>
        Tentar novamente
      </Button>
    </>
  );
}

"use client";

import { Alert, Button, Card, EmptyState, SkeletonText } from "@/design-system";
import { money } from "@/shared/lib";
import { usePlans } from "../api/commercial";

export function PlanList() {
  const plans = usePlans();
  if (plans.pending) return <SkeletonText lines={3} />;
  if (plans.error)
    return (
      <Alert
        tone="danger"
        actions={
          <Button variant="secondary" onClick={plans.reload}>
            Tentar novamente
          </Button>
        }
      >
        {plans.error.message}
      </Alert>
    );
  if (!plans.data?.length)
    return <EmptyState title="Nenhum plano disponível no momento." />;
  return (
    <div className="grid">
      {plans.data.map((plan) => (
        <Card key={plan.code} title={plan.name}>
          <p>
            <strong className="site-price">{money(plan.monthlyBrl)}</strong> por
            mês
          </p>
          <p>
            {plan.dentists} dentistas · {plan.units} unidades · {plan.logins}{" "}
            acessos
          </p>
        </Card>
      ))}
    </div>
  );
}

"use client";

import { Card, Fault, Wait } from "@/design-system";
import { type Billing, type Plan, useResource } from "@/shared/api";
import { money, statuses } from "@/shared/lib";

export function Subscription({ allowed }: { allowed: boolean }) {
  const subscription = useResource<{
    plan: Plan;
    state: Billing;
    overdueSince: string | null;
  }>(allowed ? "/clinic/subscription" : null);
  return (
    <Card title="Plano e assinatura simulada">
      {subscription.pending ? <Wait /> : null}
      <Fault error={subscription.error} />
      {subscription.data ? (
        <>
          <p>
            {subscription.data.plan.name} ·{" "}
            {money(subscription.data.plan.monthlyBrl)} por mês ·{" "}
            {statuses[subscription.data.state.code]}
          </p>
          <p>
            {subscription.data.plan.dentists} dentistas ·{" "}
            {subscription.data.plan.units} unidades ·{" "}
            {subscription.data.plan.logins} acessos
          </p>
          {subscription.data.state.daysOverdue > 0 ? (
            <p>
              Dias em atraso na simulação: {subscription.data.state.daysOverdue}
              .
            </p>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

"use client";

import { Badge, Card, Fault, SkeletonText } from "@/design-system";
import { useSubscription } from "../api/access";
import { money, statuses } from "@/shared/lib";

export function Subscription({ allowed }: { allowed: boolean }) {
  const subscription = useSubscription(allowed);
  return (
    <Card title="Plano e assinatura simulada">
      {subscription.pending ? <SkeletonText /> : null}
      <Fault error={subscription.error} />
      {subscription.data ? (
        <>
          <p>
            {subscription.data.plan.name} ·{" "}
            {money(subscription.data.plan.monthlyBrl)} por mês ·{" "}
            <Badge
              tone={subscription.data.state.canOperate ? "info" : "warning"}
            >
              {statuses[subscription.data.state.code]}
            </Badge>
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

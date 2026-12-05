"use client";

import { Alert, Button, EmptyState, SkeletonText } from "@/design-system";
import { money } from "@/shared/lib";
import { usePlans } from "../api/commercial";

export function PlanList({
  interestEnabled = true,
}: {
  interestEnabled?: boolean;
}) {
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
    <div className="site-plan-grid">
      {plans.data.map((plan) => {
        const team = plan.code === "clinic";
        return (
          <article
            key={plan.code}
            className={team ? "site-plan site-plan-team" : "site-plan"}
          >
            <h3>{plan.name}</h3>
            <p>
              {team
                ? "Para clínicas com uma equipe de atendimento"
                : "Para profissionais que organizam o próprio consultório"}
            </p>
            <p className="site-plan-price">
              <strong>{money(plan.monthlyBrl)}</strong> <span>/ mês</span>
            </p>
            <ul>
              <li>
                <strong>{plan.dentists}</strong>{" "}
                {plan.dentists === 1 ? "dentista" : "dentistas"}
              </li>
              <li>
                <strong>{plan.units}</strong>{" "}
                {plan.units === 1 ? "unidade" : "unidades"}
              </li>
              <li>
                <strong>{plan.logins}</strong> acessos ao painel
              </li>
            </ul>
            {interestEnabled && (
              <a
                className={team ? "btn btn-primary" : "btn btn-secondary"}
                href="#interesse"
                aria-label={`Tenho interesse no plano ${plan.name}`}
              >
                Tenho interesse
              </a>
            )}
          </article>
        );
      })}
    </div>
  );
}

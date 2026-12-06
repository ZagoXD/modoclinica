"use client";

import {
  ClinicSiteEditor,
  DomainOnboarding,
  DomainQuotes,
} from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  if (actor.role !== "admin")
    return <p>Disponível para a administração da clínica.</p>;
  const editable = summary.billing.canOperate;
  const demoDomain =
    summary.billing.code === "demonstration" ||
    Boolean(summary.billing.accessCoupon);
  return (
    <>
      <ClinicSiteEditor
        editable={editable}
        includeDomainExits={!demoDomain}
        demoDomain={demoDomain}
        complimentary={Boolean(summary.billing.accessCoupon)}
      />
      <DomainOnboarding editable={editable} />
      {demoDomain ? null : <DomainQuotes editable={editable} />}
    </>
  );
}

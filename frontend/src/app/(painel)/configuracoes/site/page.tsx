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
  const coupon = Boolean(summary.billing.accessCoupon);
  const demoDomain = summary.billing.code === "demonstration" && !coupon;
  return (
    <>
      <ClinicSiteEditor
        editable={editable}
        includeDomainExits={!demoDomain}
        demoDomain={demoDomain}
      />
      <DomainOnboarding editable={editable} />
      {demoDomain || coupon ? null : <DomainQuotes editable={editable} />}
    </>
  );
}

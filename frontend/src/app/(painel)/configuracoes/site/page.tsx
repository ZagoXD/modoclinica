"use client";

import { useCallback, useState } from "react";
import {
  ClinicSiteEditor,
  DomainOnboarding,
  DomainQuotes,
} from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  const [siteRevision, setSiteRevision] = useState(0);
  const refreshSite = useCallback(
    () => setSiteRevision((revision) => revision + 1),
    [],
  );
  if (actor.role !== "admin")
    return <p>Disponível para a administração da clínica.</p>;
  const editable = summary.billing.canOperate;
  const coupon = Boolean(summary.billing.accessCoupon);
  const demoDomain = summary.billing.code === "demonstration" && !coupon;
  return (
    <>
      <ClinicSiteEditor
        key={siteRevision}
        editable={editable}
        includeDomainExits={!demoDomain}
        demoDomain={demoDomain}
      />
      <DomainOnboarding editable={editable} onLinked={refreshSite} />
      {demoDomain ? null : <DomainQuotes editable={editable} />}
    </>
  );
}

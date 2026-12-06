"use client";

import { ClinicSiteEditor, DomainQuotes } from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  if (actor.role !== "admin")
    return <p>Disponível para a administração da clínica.</p>;
  const editable = summary.billing.canOperate;
  return (
    <>
      <ClinicSiteEditor editable={editable} includeDomainExits />
      <DomainQuotes editable={editable} />
    </>
  );
}

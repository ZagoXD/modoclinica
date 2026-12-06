"use client";

import { ClinicSiteEditor } from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  if (actor.role !== "admin")
    return <p>Disponível para a administração da clínica.</p>;
  return <ClinicSiteEditor editable={summary.billing.canOperate} />;
}

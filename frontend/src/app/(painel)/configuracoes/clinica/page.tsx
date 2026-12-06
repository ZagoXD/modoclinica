"use client";

import { ClinicSettings } from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <ClinicSettings
      editable={actor.role === "admin" && summary.billing.canOperate}
    />
  );
}

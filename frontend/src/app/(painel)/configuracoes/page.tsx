"use client";

import { ClinicSettings, Units } from "@/modules/clinica";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  const editable = actor.role === "admin" && summary.billing.canOperate;
  return (
    <>
      <ClinicSettings editable={editable} />
      <Units editable={editable} />
    </>
  );
}

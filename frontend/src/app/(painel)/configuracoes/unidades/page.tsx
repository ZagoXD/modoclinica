"use client";

import { Units } from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <Units editable={actor.role === "admin" && summary.billing.canOperate} />
  );
}

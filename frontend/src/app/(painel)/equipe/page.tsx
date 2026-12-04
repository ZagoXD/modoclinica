"use client";

import { Dentists } from "@/modules/equipe";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <Dentists editable={actor.role === "admin" && summary.billing.canOperate} />
  );
}

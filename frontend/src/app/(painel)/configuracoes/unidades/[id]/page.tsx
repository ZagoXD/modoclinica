"use client";

import { useParams } from "next/navigation";
import { UnitPage } from "@/modules/clinica";
import { useClinicPanel } from "../../../panel-layout";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { actor, summary } = useClinicPanel();
  return (
    <UnitPage
      id={id}
      editable={actor.role === "admin" && summary.billing.canOperate}
    />
  );
}

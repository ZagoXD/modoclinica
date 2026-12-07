"use client";

import { useSearchParams } from "next/navigation";
import { Patients } from "@/modules/pacientes";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  const query = useSearchParams().get("busca") ?? "";
  return (
    <Patients
      key={query}
      initialSearch={query}
      actor={actor}
      writable={summary.billing.canOperate}
      zone={summary.timeZone}
    />
  );
}

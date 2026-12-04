"use client";

import { Patients } from "@/modules/pacientes";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <Patients
      actor={actor}
      writable={summary.billing.canOperate}
      zone={summary.timeZone}
    />
  );
}

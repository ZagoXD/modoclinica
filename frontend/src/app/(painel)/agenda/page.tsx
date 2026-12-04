"use client";

import { Agenda } from "@/modules/agenda";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <Agenda
      actor={actor}
      writable={summary.billing.canOperate}
      zone={summary.timeZone}
    />
  );
}

"use client";

import { Governance } from "@/modules/privacidade";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { summary } = useClinicPanel();
  return (
    <Governance writable={summary.billing.canOperate} zone={summary.timeZone} />
  );
}

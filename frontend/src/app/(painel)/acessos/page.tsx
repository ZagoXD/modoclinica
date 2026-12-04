"use client";

import { Access } from "@/modules/acessos";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { summary } = useClinicPanel();
  return <Access writable={summary.billing.canOperate} />;
}

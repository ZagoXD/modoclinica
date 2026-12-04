"use client";

import { Catalog } from "@/modules/catalogo";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <Catalog editable={actor.role === "admin" && summary.billing.canOperate} />
  );
}

"use client";

import {
  ClinicSettings,
  PhoneLineOrders,
  Units,
  WhatsAppSenderLink,
} from "@/modules/clinica";
import Link from "next/link";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  const editable = actor.role === "admin" && summary.billing.canOperate;
  return (
    <>
      <ClinicSettings editable={editable} />
      <Units editable={editable} />
      {actor.role === "admin" ? <PhoneLineOrders editable={editable} /> : null}
      {actor.role === "admin" ? (
        <WhatsAppSenderLink editable={editable} />
      ) : null}
      {actor.role === "admin" ? (
        <Link className="btn btn-secondary" href="/configuracoes/site">
          Gerenciar site da clínica
        </Link>
      ) : null}
    </>
  );
}

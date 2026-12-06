"use client";

import {
  ClinicSettings,
  DemoWhatsApp,
  PhoneLineOrders,
  Units,
  WhatsAppSenderLink,
} from "@/modules/clinica";
import Link from "next/link";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  const editable = actor.role === "admin" && summary.billing.canOperate;
  const demonstration = summary.billing.code === "demonstration";
  return (
    <>
      <ClinicSettings editable={editable} />
      <Units editable={editable} />
      {actor.role === "admin" ? (
        demonstration ? (
          <DemoWhatsApp editable={editable} />
        ) : (
          <>
            <PhoneLineOrders editable={editable} />
            <WhatsAppSenderLink editable={editable} />
          </>
        )
      ) : null}
      {actor.role === "admin" ? (
        <Link className="btn btn-secondary" href="/configuracoes/site">
          Gerenciar site da clínica
        </Link>
      ) : null}
    </>
  );
}

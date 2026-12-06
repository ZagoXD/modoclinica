"use client";

import {
  Agenda,
  WhatsAppInboxPanel,
  WhatsAppQuotaStatus,
} from "@/modules/agenda";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <>
      <Agenda
        actor={actor}
        writable={summary.billing.canOperate}
        zone={summary.timeZone}
      />
      <WhatsAppInboxPanel
        actor={actor}
        writable={summary.billing.canOperate}
        zone={summary.timeZone}
      />
      {actor.role === "admin" || actor.role === "reception" ? (
        <WhatsAppQuotaStatus />
      ) : null}
    </>
  );
}

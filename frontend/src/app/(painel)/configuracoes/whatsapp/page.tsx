"use client";

import {
  DemoWhatsApp,
  PhoneLineOrders,
  WhatsAppPreferences,
  WhatsAppSenderLink,
} from "@/modules/clinica";
import { useClinicPanel } from "../../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  if (actor.role !== "admin")
    return <p>Disponível para a administração da clínica.</p>;
  const editable = summary.billing.canOperate;
  const coupon = Boolean(summary.billing.accessCoupon);
  const demonstration = summary.billing.code === "demonstration" || coupon;
  return (
    <>
      <PhoneLineOrders editable={editable} regulatory />
      {demonstration ? (
        <>
          <DemoWhatsApp editable={editable} complimentary={coupon} />
          {coupon ? (
            <>
              <WhatsAppSenderLink editable={editable} requiresUpgrade />
              <WhatsAppPreferences editable={editable} />
            </>
          ) : null}
        </>
      ) : (
        <WhatsAppSenderLink editable={editable} />
      )}
    </>
  );
}

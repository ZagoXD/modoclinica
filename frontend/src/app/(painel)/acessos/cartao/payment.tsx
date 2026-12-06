"use client";

import Script from "next/script";
import { CardPayment } from "@/modules/acessos";

export default function Payment({
  plan,
  site,
}: {
  plan: string;
  site: boolean;
}) {
  return <CardPayment plan={plan} site={site} PaymentScript={Script} />;
}

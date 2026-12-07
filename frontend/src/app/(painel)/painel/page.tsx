"use client";

import { Overview } from "@/modules/painel";
import { Subscription } from "@/modules/acessos";
import { useClinicPanel } from "../panel-layout";

export default function Page() {
  const { actor, summary } = useClinicPanel();
  return (
    <>
      <Overview summary={summary} />
      {actor.role === "admin" ? (
        <section id="assinatura" aria-label="Assinatura">
          <Subscription allowed />
        </section>
      ) : null}
    </>
  );
}

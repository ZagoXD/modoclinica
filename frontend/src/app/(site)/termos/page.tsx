import { PublicShell } from "@/design-system";
import { publicMetadata } from "../../site-metadata";

export function generateMetadata() {
  return publicMetadata(
    "/termos",
    "Termos do piloto",
    "Conheça as condições de uso do piloto do Modo Clínica.",
  );
}

export default function Page() {
  return (
    <PublicShell>
      <h1>Termos do piloto local</h1>
      <p>
        O ambiente destina-se a testes com dados sintéticos. Os planos e a
        cobrança são simulados e as consultas são cadastradas pela equipe da
        clínica.
      </p>
    </PublicShell>
  );
}

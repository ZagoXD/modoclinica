import { notFound } from "next/navigation";
import { Portal, type Area } from "@/components/modo/portal";

const areas = new Set([
  "painel",
  "agenda",
  "cadastros",
  "equipe",
  "catalogo",
  "configuracoes",
  "acessos",
  "governanca",
  "operacao",
]);

export default async function Page({
  params,
}: {
  params: Promise<{ area: string }>;
}) {
  const { area } = await params;
  if (!areas.has(area)) notFound();
  return <Portal area={area as Area} />;
}

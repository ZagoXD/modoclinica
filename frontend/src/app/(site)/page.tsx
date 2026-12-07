import { Commercial } from "@/modules/comercial";
import { publicMetadata, siteDescription } from "../site-metadata";

export function generateMetadata() {
  return publicMetadata(
    "/",
    "Gestão para clínicas odontológicas",
    siteDescription,
  );
}

export default function Page() {
  return (
    <Commercial
      interestEnabled={process.env.MODO_DISABLE_PUBLIC_INTEREST !== "1"}
    />
  );
}

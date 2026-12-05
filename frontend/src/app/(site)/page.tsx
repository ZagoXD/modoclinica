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
  return <Commercial />;
}

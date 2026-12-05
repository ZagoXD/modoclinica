import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { publicOrigin } from "./site-metadata";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  const origin = publicOrigin(process.env.MODO_PUBLIC_SITE_URL);
  if (!origin) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: origin + "/sitemap.xml",
  };
}

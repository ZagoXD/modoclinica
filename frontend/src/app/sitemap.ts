import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { publicOrigin, publicRoutes } from "./site-metadata";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const origin = publicOrigin(process.env.MODO_PUBLIC_SITE_URL);
  if (!origin) return [];
  return publicRoutes.map((path) => ({ url: origin + path }));
}

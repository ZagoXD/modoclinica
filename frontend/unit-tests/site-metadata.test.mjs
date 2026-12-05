import { afterEach, describe, expect, it, vi } from "vitest";
import {
  publicMetadata,
  publicOrigin,
  publicRoutes,
} from "../src/app/site-metadata";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";

vi.mock("next/server", () => ({ connection: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

describe("SEO do site público", () => {
  it.each([
    undefined,
    "",
    "origem-inválida",
    "http://example.test",
    "https://user@example.test",
    "https://example.test/path",
    "https://example.test/?x=1",
    "https://example.test/#interno",
  ])("recusa origem inválida %s", (value) => {
    expect(publicOrigin(value)).toBeUndefined();
  });

  it("gera canonical, social e sitemap da origem HTTPS configurada", async () => {
    const origin = "https://example.test";
    vi.stubEnv("MODO_PUBLIC_SITE_URL", origin + "/");
    expect(publicMetadata("/termos", "Termos", "Condições")).toMatchObject({
      title: "Termos",
      alternates: { canonical: origin + "/termos" },
      robots: { index: true, follow: true },
      openGraph: {
        url: origin + "/termos",
        images: [{ url: origin + "/brand/clinica.webp" }],
      },
    });
    expect(await sitemap()).toEqual(
      publicRoutes.map((path) => ({ url: origin + path })),
    );
    expect(await robots()).toMatchObject({
      rules: { allow: "/", disallow: "/api/" },
      sitemap: origin + "/sitemap.xml",
    });
  });

  it("bloqueia indexação e omite URLs em ambientes sem origem", async () => {
    vi.stubEnv("MODO_PUBLIC_SITE_URL", "");
    const metadata = publicMetadata("/", "Modo Clínica", "Agenda");
    expect(metadata).toMatchObject({ robots: { index: false, follow: false } });
    expect(metadata.alternates).toBeUndefined();
    expect(metadata.openGraph).toBeUndefined();
    expect(await sitemap()).toEqual([]);
    expect(await robots()).toEqual({
      rules: { userAgent: "*", disallow: "/" },
    });
  });
});

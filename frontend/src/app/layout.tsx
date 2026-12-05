import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { manrope, themeCookie } from "@/design-system";
import { siteDescription, siteTitle } from "./site-metadata";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: siteTitle, template: "%s | Modo Clínica" },
  applicationName: siteTitle,
  description: siteDescription,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await connection();
  // A escolha manual de tema vem de um cookie não sensível; sem ele, vale o sistema.
  const chosen = (await cookies()).get(themeCookie)?.value;
  const theme = chosen === "light" || chosen === "dark" ? chosen : undefined;
  return (
    <html
      lang="pt-BR"
      className={manrope.variable}
      data-theme={theme}
      data-scroll-behavior="smooth"
    >
      <body>
        <a className="skip-link" href="#conteudo">
          Ir para o conteúdo
        </a>
        {children}
      </body>
    </html>
  );
}

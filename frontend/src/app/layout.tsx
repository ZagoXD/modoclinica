import type { Metadata } from "next";
import { connection } from "next/server";
import { manrope } from "@/design-system";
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
  return (
    <html lang="pt-BR" className={manrope.variable}>
      <body>
        <a className="skip-link" href="#conteudo">
          Ir para o conteúdo
        </a>
        {children}
      </body>
    </html>
  );
}

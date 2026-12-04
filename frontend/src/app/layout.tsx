import type { Metadata } from "next";
import { connection } from "next/server";
import { manrope } from "@/design-system";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Modo Clínica", template: "%s | Modo Clínica" },
  applicationName: "Modo Clínica",
  description:
    "Gestão para clínicas odontológicas com agenda, pacientes, procedimentos e preços.",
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

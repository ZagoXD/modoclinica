import type { Metadata } from "next";
import { DM_Sans, Libre_Baskerville } from "next/font/google";
import "./globals.css";

const sans = DM_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const serif = Libre_Baskerville({
  variable: "--font-serif",
  weight: ["400", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("http://localhost:3000"),
  title: {
    default: "Odonto SaaS",
    template: "%s | Odonto SaaS",
  },
  description: "Painel operacional para clinicas odontologicas multi-tenant com agenda, pacientes e recepcao.",
  applicationName: "Odonto SaaS",
  keywords: [
    "odontologia",
    "saas odontologico",
    "agenda odontologica",
    "gestao de clinica",
    "recepcao odontologica",
  ],
  openGraph: {
    title: "Odonto SaaS",
    description: "Painel operacional para clinicas odontologicas multi-tenant com agenda e operacao interna.",
    url: "/",
    siteName: "Odonto SaaS",
    locale: "pt_BR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Odonto SaaS",
    description: "Painel operacional para clinicas odontologicas multi-tenant.",
  },
  alternates: {
    canonical: "/",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}

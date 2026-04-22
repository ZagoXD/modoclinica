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
  description: "Plataforma de gestão para clínicas odontológicas com agenda, pacientes, equipe e operação da recepção.",
  applicationName: "Odonto SaaS",
  keywords: ["odontologia", "saas odontológico", "agenda odontológica", "gestão de clínica", "recepção odontológica"],
  openGraph: {
    title: "Odonto SaaS",
    description: "Plataforma de gestão para clínicas odontológicas com agenda, pacientes e operação interna.",
    url: "/",
    siteName: "Odonto SaaS",
    locale: "pt_BR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Odonto SaaS",
    description: "Plataforma de gestão para clínicas odontológicas.",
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

import localFont from "next/font/local";

// Manrope 5.3.0 (SIL OFL 1.1, manrope-OFL.txt), subconjunto latino, servida pelo próprio app.
export const manrope = localFont({
  src: "./manrope-latin-wght-normal.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-manrope",
});

import type { Metadata } from "next";
import { Archivo, Instrument_Sans, DM_Mono } from "next/font/google";
import { Masthead } from "@/components/masthead";
import "./globals.css";

// Loaded through next/font so the files are self-hosted and there is no
// render-blocking request to a third-party font CDN.
const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  weight: ["600", "700", "800"],
});

const instrument = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  variable: "--font-dm-mono",
  weight: ["300", "400", "500"],
});

export const metadata: Metadata = {
  title: "Faultline - supply chain rupture analysis",
  description:
    "Take a plant or a region offline and trace what stops shipping, through every level of the bill of materials.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${instrument.variable} ${dmMono.variable}`}>
      <body className="min-h-dvh antialiased">
        <Masthead />
        <main className="mx-auto w-full max-w-[1680px] px-5 pb-24 pt-6 lg:px-8">{children}</main>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Masthead } from "@/components/masthead";
import "./globals.css";

// No webfont is loaded at all. The interface is set in Verdana, which ships with
// every desktop OS, so there is nothing to download, nothing to block the first
// paint, and no flash of fallback text. The stacks live in globals.css.

export const metadata: Metadata = {
  title: "Faultline - supply chain rupture analysis",
  description:
    "Take a plant or a region offline and trace what stops shipping, through every level of the bill of materials.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <Masthead />
        <main className="mx-auto w-full max-w-[1680px] px-5 pb-24 pt-6 lg:px-8">{children}</main>
      </body>
    </html>
  );
}

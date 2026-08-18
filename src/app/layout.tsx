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

/**
 * Applies the remembered theme before the first paint.
 *
 * This has to be a synchronous inline script in the document head. Anything
 * that waits for React - an effect, a provider, a client component - runs after
 * the browser has already painted, so a returning visitor who chose dark would
 * see the page flash light first. Reading one localStorage key and setting one
 * attribute costs well under a millisecond.
 *
 * Absent or unreadable storage falls through to light, which is the default.
 */
const THEME_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem('faultline-theme');
    if (stored === 'dark' || stored === 'light') {
      document.documentElement.setAttribute('data-theme', stored);
    }
  } catch (error) {
    /* Storage blocked. Light it is. */
  }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning because the script above deliberately mutates
    // <html> before React hydrates, so the server and client markup differ by
    // one attribute. This is the one legitimate use of that prop.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <Masthead />
        <main className="mx-auto w-full max-w-[1680px] px-5 pb-24 pt-6 lg:px-8">{children}</main>
      </body>
    </html>
  );
}

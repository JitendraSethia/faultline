"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GlobalSearch } from "@/components/global-search";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/simulate", label: "Simulate" },
  { href: "/risks", label: "Risk register" },
  { href: "/products", label: "Products" },
];

interface Health {
  status: string;
  message?: string;
  latencyMs?: number;
}

/**
 * The connection indicator is not decoration. This app is useless without its
 * database, and the single most likely thing to go wrong for someone running it
 * for the first time is that the instance is paused or the credentials are
 * wrong. Surfacing that in the masthead means they find out in the top-right
 * corner instead of in a stack trace.
 */
function ConnectionDot() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const response = await fetch("/api/health");
        const body = (await response.json()) as Health;
        if (!cancelled) setHealth(body);
      } catch {
        if (!cancelled) setHealth({ status: "unreachable", message: "No response from the server." });
      }
    };

    check();
    const timer = setInterval(check, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const ok = health?.status === "ok";
  const pending = health === null;

  return (
    <div
      className="flex items-center gap-1.5"
      title={pending ? "Checking CognoDB" : health?.message ?? `CognoDB - ${health?.latencyMs ?? 0} ms`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${pending ? "bg-lichen-dim" : ok ? "bg-copper" : "bg-magma"}`}
        aria-hidden
      />
      <span className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-lichen-dim sm:inline">
        {pending ? "checking" : ok ? "cognodb" : health?.status}
      </span>
    </div>
  );
}

export function Masthead() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-ground/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1680px] items-center gap-4 px-5 py-3 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          {/* The mark is a fault: two strata offset across a break. */}
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden className="shrink-0">
            <path d="M1 7h8l2-4v14l2-3h6" stroke="var(--color-magma)" strokeWidth="1.5" fill="none" />
            <path d="M1 12h7" stroke="var(--color-rule-bright)" strokeWidth="1.5" />
            <path d="M13 8h6" stroke="var(--color-rule-bright)" strokeWidth="1.5" />
          </svg>
          <span className="display text-[15px] tracking-[0.02em]">FAULTLINE</span>
        </Link>

        <nav className="flex items-center gap-0.5" aria-label="Sections">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-xs px-2.5 py-1.5 text-[13px] transition-colors ${
                  active ? "bg-shelf text-bone" : "text-lichen hover:text-bone"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <GlobalSearch />
          <ThemeToggle />
          <ConnectionDot />
        </div>
      </div>
    </header>
  );
}

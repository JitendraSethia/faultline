"use client";

import type { ReactNode } from "react";
import { riskBand } from "@/lib/format";

/**
 * The small set of primitives every screen is built from.
 *
 * Kept in one file on purpose: there are eight of them, they share a visual
 * language, and splitting them across eight files would make the language
 * harder to keep consistent rather than easier.
 */

export function Panel({
  title,
  eyebrow,
  action,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`rounded-sm border border-rule bg-crust ${className}`}>
      {(title || eyebrow || action) && (
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-rule px-4 py-3">
          <div>
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            {title && <h2 className="display text-[15px] leading-none">{title}</h2>}
          </div>
          {action}
        </header>
      )}
      <div className={bodyClassName || "p-4"}>{children}</div>
    </section>
  );
}

/** A headline figure. The label sits above the number so the eye lands on the number. */
export function Stat({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "neutral" | "loss" | "intact" | "caution";
}) {
  const toneClass = {
    neutral: "text-bone",
    loss: "text-magma",
    intact: "text-copper",
    caution: "text-sulphur",
  }[tone];

  return (
    <div className="min-w-0">
      <p className="eyebrow mb-1.5">{label}</p>
      <p className={`display text-[26px] leading-none tabular-nums ${toneClass}`}>{value}</p>
      {hint && <p className="mt-1.5 text-[12px] leading-snug text-lichen">{hint}</p>}
    </div>
  );
}

export function Tag({
  children,
  tone = "neutral",
  title,
}: {
  children: ReactNode;
  tone?: "neutral" | "loss" | "intact" | "caution";
  title?: string;
}) {
  const toneClass = {
    neutral: "border-rule-bright text-lichen",
    loss: "border-magma-dim bg-magma-dim/25 text-magma",
    intact: "border-copper-dim bg-copper-dim/25 text-copper",
    caution: "border-sulphur-dim bg-sulphur-dim/25 text-sulphur",
  }[tone];

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 font-mono text-[10px] uppercase leading-none tracking-[0.1em] ${toneClass}`}
    >
      {children}
    </span>
  );
}

/**
 * A supply bar: how much of a part's supply is gone versus still available.
 * Two colours, no legend needed once you have seen it once.
 */
export function SupplyBar({ lostPct, className = "" }: { lostPct: number; className?: string }) {
  const lost = Math.max(0, Math.min(100, lostPct));
  return (
    <div
      className={`h-1.5 w-full overflow-hidden rounded-xs bg-copper-dim ${className}`}
      role="img"
      aria-label={`${Math.round(lost)} percent of supply lost`}
    >
      <div className="h-full bg-magma" style={{ width: `${lost}%` }} />
    </div>
  );
}

/** A 0-100 risk score shown as a value plus a band, so the number has meaning. */
export function RiskScore({ score, label }: { score: number; label: string }) {
  const band = riskBand(score);
  const tone = { severe: "text-magma", high: "text-magma", moderate: "text-sulphur", low: "text-copper" }[band];

  return (
    <div className="flex items-baseline gap-2">
      <span className={`font-mono text-[13px] tabular-nums ${tone}`}>{Math.round(score)}</span>
      <span className="text-[11px] text-lichen-dim">
        {label} - {band}
      </span>
    </div>
  );
}

/**
 * Loading, empty and error all render through one component so no screen can
 * accidentally ship with only two of the three.
 */
export function StateBlock({
  state,
  title,
  message,
  action,
}: {
  state: "loading" | "empty" | "error";
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  if (state === "loading") {
    return (
      <div className="flex flex-col items-start gap-3 px-4 py-10" role="status" aria-live="polite">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-copper opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-copper" />
          </span>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-lichen">{title}</p>
        </div>
        <div className="w-full space-y-2">
          {[92, 78, 64, 50].map((width, index) => (
            <div
              key={width}
              className="h-2.5 animate-pulse rounded-xs bg-shelf"
              style={{ width: `${width}%`, animationDelay: `${index * 90}ms` }}
            />
          ))}
        </div>
      </div>
    );
  }

  const isError = state === "error";

  return (
    <div className="px-4 py-10">
      <div className={`border-l-2 pl-4 ${isError ? "border-magma" : "border-rule-bright"}`}>
        <p className={`display text-[15px] ${isError ? "text-magma" : "text-bone"}`}>{title}</p>
        {message && <p className="mt-1.5 max-w-prose text-[13px] leading-relaxed text-lichen">{message}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = "quiet",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "quiet" | "primary";
  type?: "button" | "submit";
}) {
  const variantClass =
    variant === "primary"
      ? "border-magma/60 bg-magma/15 text-magma hover:bg-magma/25"
      : "border-rule-bright text-lichen hover:border-lichen-dim hover:text-bone";

  return (
    <button
      type={type}
      onClick={onClick}
      className={`rounded-xs border px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors ${variantClass}`}
    >
      {children}
    </button>
  );
}

/** A horizontally scrollable wrapper so a wide table never widens the page. */
export function ScrollArea({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`overflow-x-auto ${className}`}>{children}</div>;
}

export function Th({ children, align = "left" }: { children: ReactNode; align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={`whitespace-nowrap border-b border-rule px-3 py-2 font-mono text-[10px] font-normal uppercase tracking-[0.12em] text-lichen-dim ${
        align === "right" ? "text-right" : "text-left"
      }`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  align = "left",
  mono = false,
  className = "",
}: {
  children: ReactNode;
  align?: "left" | "right";
  mono?: boolean;
  className?: string;
}) {
  return (
    <td
      className={`border-b border-rule/60 px-3 py-2 text-[13px] ${align === "right" ? "text-right tabular-nums" : ""} ${
        mono ? "font-mono text-[12px]" : ""
      } ${className}`}
    >
      {children}
    </td>
  );
}

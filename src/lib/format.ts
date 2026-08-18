/**
 * Formatting helpers.
 *
 * Centralised because inconsistent number formatting is the fastest way to make
 * a data tool feel unreliable: $412.7M in one panel and $412,712,000 in the next
 * reads like two different numbers.
 */

/** Money at a glance. Revenue figures here are monthly and large. */
export function money(value: number): string {
  if (!Number.isFinite(value)) return "-";
  const abs = Math.abs(value);

  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

/** Exact money, for a single line item where the cents matter. */
export function moneyExact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value < 10 ? 4 : 2,
  }).format(value);
}

export function count(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

export function percent(value: number, decimals = 0): string {
  return `${value.toFixed(decimals)}%`;
}

/** Quantities in a bill of materials run from 0.0016 wafers to 50 cells. */
export function quantity(value: number): string {
  if (value === 0) return "0";
  if (value < 0.01) return value.toExponential(1);
  if (value < 1) return value.toFixed(3);
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2);
}

export function days(value: number): string {
  if (!value) return "-";
  return `${Math.round(value)}d`;
}

/** A 0-100 risk score, described rather than just printed. */
export function riskBand(score: number): "low" | "moderate" | "high" | "severe" {
  if (score >= 80) return "severe";
  if (score >= 60) return "high";
  if (score >= 35) return "moderate";
  return "low";
}

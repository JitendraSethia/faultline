import { NextResponse } from "next/server";
import { AppError, toAppError } from "@/lib/db/errors";

/**
 * One place where every API route turns a result - or a failure - into an HTTP
 * response.
 *
 * The point of routing all errors through here is that the browser gets a
 * consistent, machine-readable body no matter what went wrong three layers
 * down, and the client can distinguish "your database is asleep" (retry might
 * work) from "no such part" (it will not). Without this, each route would
 * invent its own error shape and the UI would end up matching on message text.
 */
export async function handle<T>(produce: () => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await produce());
  } catch (error) {
    const appError = toAppError(error);

    // Configuration and connectivity failures are the ones a person running
    // this app is most likely to hit, so they get a real server-side log line.
    // Client mistakes (a bad SKU) do not deserve noise in the logs.
    if (appError.status >= 500) {
      console.error(`[${appError.code}] ${appError.message}`, appError.cause ?? "");
    }

    return NextResponse.json(appError.toJSON(), { status: appError.status });
  }
}

/** Read a required query-string parameter, or fail with a 400 the UI can render. */
export function requiredParam(url: URL, name: string): string {
  const value = url.searchParams.get(name)?.trim();
  if (!value) throw new AppError("BAD_REQUEST", `Missing required parameter "${name}".`);
  return value;
}

/** Read an optional integer parameter, clamped to a sane range. */
export function intParam(url: URL, name: string, fallback: number, min: number, max: number): number {
  const raw = url.searchParams.get(name);
  if (raw === null) return fallback;

  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    throw new AppError("BAD_REQUEST", `Parameter "${name}" must be a whole number.`);
  }

  return Math.min(max, Math.max(min, parsed));
}

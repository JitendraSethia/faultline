import { NextResponse } from "next/server";
import { verifyConnectivity } from "@/lib/db/driver";
import { isConfigured } from "@/lib/env";
import { toAppError } from "@/lib/db/errors";

// Bolt is a TCP protocol, so these handlers must run on the Node.js runtime.
// The Edge runtime has no raw sockets and the driver would fail at import time.
export const runtime = "nodejs";
// A health check that could be served from a cache is not a health check.
export const dynamic = "force-dynamic";

/**
 * Liveness of the *dependency*, not of this process.
 *
 * The UI calls this before showing a "database unavailable" screen so it can
 * tell the user which of the three things is actually wrong: the app is not
 * configured, the instance is unreachable, or the credentials are rejected.
 */
export async function GET() {
  if (!isConfigured()) {
    return NextResponse.json(
      {
        status: "misconfigured",
        message:
          "CognoDB connection variables are missing. Copy .env.example to .env.local and fill in the values from console.cognodb.com.",
      },
      { status: 503 },
    );
  }

  const startedAt = Date.now();

  try {
    await verifyConnectivity();
    return NextResponse.json({ status: "ok", latencyMs: Date.now() - startedAt });
  } catch (error) {
    const appError = toAppError(error);
    return NextResponse.json(
      {
        status: appError.code === "DB_AUTH" ? "unauthorised" : "unreachable",
        message: appError.userMessage,
        retryable: appError.retryable,
        latencyMs: Date.now() - startedAt,
      },
      { status: appError.status },
    );
  }
}

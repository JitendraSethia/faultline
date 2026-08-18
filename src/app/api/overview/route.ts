import { handle } from "@/lib/api";
import { CACHE_TTL, cached } from "@/lib/cache";
import { getOverview } from "@/lib/queries/overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(() => cached("overview", CACHE_TTL.analysis, getOverview));
}

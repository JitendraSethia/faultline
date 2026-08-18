import { handle, intParam } from "@/lib/api";
import { search } from "@/lib/queries/search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const term = url.searchParams.get("q") ?? "";
  const limit = intParam(url, "limit", 25, 1, 100);

  // A blank query is not an error; it is simply no results. Returning 400 here
  // would make every keystroke before the second character look like a failure.
  return handle(async () => ({ hits: await search(term, limit) }));
}

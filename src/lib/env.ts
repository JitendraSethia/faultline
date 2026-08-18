import { z } from "zod";

/**
 * Environment contract for the application.
 *
 * Two deliberate choices here:
 *
 * 1. Validation is *lazy* (see `getEnv`), not run at module-import time. A
 *    Next.js production build imports every server module, and Vercel builds
 *    happen without runtime secrets attached. Validating eagerly would turn a
 *    missing variable into a build failure with an unhelpful stack trace;
 *    validating lazily turns it into a clean 503 at request time that the UI
 *    can explain to the user.
 *
 * 2. The result is cached after the first successful parse, so the Zod schema
 *    runs once per server process rather than once per request.
 */
const EnvSchema = z.object({
  COGNODB_URI: z
    .string()
    .min(1, "COGNODB_URI is required")
    .refine(
      (value) => /^(bolt|neo4j)(\+s|\+ssc)?:\/\/.+/.test(value),
      "COGNODB_URI must be a Bolt URI, e.g. bolt+s://<id>.databases.cognodb.cloud",
    ),
  COGNODB_USER: z.string().min(1).default("cognodb"),
  COGNODB_PASSWORD: z.string().min(1, "COGNODB_PASSWORD is required"),
  COGNODB_DATABASE: z.string().min(1).default("neo4j"),
});

export type Env = z.infer<typeof EnvSchema>;

/** Thrown when configuration is absent or malformed. Carries a human-readable list of problems. */
export class EnvError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Invalid CognoDB configuration: ${problems.join("; ")}`);
    this.name = "EnvError";
    this.problems = problems;
  }
}

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;

  const parsed = EnvSchema.safeParse({
    COGNODB_URI: process.env.COGNODB_URI,
    COGNODB_USER: process.env.COGNODB_USER,
    COGNODB_PASSWORD: process.env.COGNODB_PASSWORD,
    COGNODB_DATABASE: process.env.COGNODB_DATABASE,
  });

  if (!parsed.success) {
    // Report the variable name and the reason, but never echo the value back -
    // one of these variables is a password.
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
    );
    throw new EnvError(problems);
  }

  cached = parsed.data;
  return cached;
}

/** Non-throwing probe used by the health endpoint to distinguish "misconfigured" from "unreachable". */
export function isConfigured(): boolean {
  try {
    getEnv();
    return true;
  } catch {
    return false;
  }
}

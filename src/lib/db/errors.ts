import { EnvError } from "@/lib/env";

/**
 * Every failure the API can return is reduced to one of these codes. The UI
 * switches on the code (not on a message string) to decide what to render,
 * which is why the set is small and closed.
 */
export type AppErrorCode =
  | "CONFIG_MISSING" // env vars absent or malformed
  | "DB_UNREACHABLE" // network/TLS/instance-asleep - retrying may help
  | "DB_AUTH" // credentials rejected by CognoDB
  | "DB_TIMEOUT" // query exceeded its transaction timeout
  | "QUERY_FAILED" // Cypher rejected or a runtime error inside the query
  | "BAD_REQUEST" // caller sent invalid parameters
  | "NOT_FOUND"; // valid request, no such entity

const STATUS_BY_CODE: Record<AppErrorCode, number> = {
  CONFIG_MISSING: 503,
  DB_UNREACHABLE: 503,
  DB_AUTH: 503,
  DB_TIMEOUT: 504,
  QUERY_FAILED: 500,
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  /** Safe to show a non-technical user. */
  readonly userMessage: string;
  /** True when the same request might succeed if tried again. */
  readonly retryable: boolean;
  readonly details?: string[];

  constructor(
    code: AppErrorCode,
    userMessage: string,
    options: { cause?: unknown; details?: string[] } = {},
  ) {
    super(userMessage, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.userMessage = userMessage;
    this.retryable = code === "DB_UNREACHABLE" || code === "DB_TIMEOUT";
    this.details = options.details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.userMessage,
        retryable: this.retryable,
        details: this.details,
      },
    };
  }
}

/** Shape of the JSON body every failing API route returns. */
export type ApiErrorBody = ReturnType<AppError["toJSON"]>;

function codeOf(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
}

/**
 * Translate anything thrown below the API layer into an AppError.
 *
 * The Neo4j driver signals connectivity problems with the top-level codes
 * `ServiceUnavailable` and `SessionExpired`, and server-side problems with
 * dotted `Neo.<Class>.<Category>.<Title>` codes. We only need to separate the
 * cases the user can act on ("your database is asleep", "your password is
 * wrong") from the ones only we can fix.
 */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof EnvError) {
    return new AppError(
      "CONFIG_MISSING",
      "The application is not configured to reach CognoDB yet. Set the connection variables and restart.",
      { cause: error, details: error.problems },
    );
  }

  const code = codeOf(error);

  if (code === "ServiceUnavailable" || code === "SessionExpired") {
    return new AppError(
      "DB_UNREACHABLE",
      "Cannot reach the CognoDB instance right now. It may be paused, or the network path is blocked.",
      { cause: error },
    );
  }

  if (code.startsWith("Neo.ClientError.Security")) {
    return new AppError(
      "DB_AUTH",
      "CognoDB rejected the credentials. Check COGNODB_USER and COGNODB_PASSWORD.",
      { cause: error },
    );
  }

  if (
    code === "Neo.ClientError.Transaction.TransactionTimedOut" ||
    code === "Neo.ClientError.Transaction.TransactionTimedOutClientConfiguration"
  ) {
    return new AppError(
      "DB_TIMEOUT",
      "The query took too long and was cancelled. Try narrowing the traversal depth.",
      { cause: error },
    );
  }

  // Anything left is a bug in our Cypher or an unexpected server condition.
  return new AppError("QUERY_FAILED", "The query could not be completed.", {
    cause: error,
  });
}

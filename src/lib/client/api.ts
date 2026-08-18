"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * The client half of the error contract.
 *
 * Every API route returns either a plain JSON payload or `{ error: { code,
 * message, retryable } }`. This module makes that the only shape the UI has to
 * understand, so components branch on a typed code instead of sniffing HTTP
 * status codes or parsing message strings.
 */

export interface ApiError {
  code: string;
  message: string;
  retryable: boolean;
  details?: string[];
}

export class ApiFailure extends Error {
  readonly detail: ApiError;

  constructor(detail: ApiError) {
    super(detail.message);
    this.name = "ApiFailure";
    this.detail = detail;
  }
}

export async function apiFetch<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;

  try {
    response = await fetch(path, { signal });
  } catch (error) {
    // fetch only rejects for network-level problems - the dev server stopped,
    // the machine went offline. Everything else arrives as a status code.
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ApiFailure({
      code: "NETWORK",
      message: "Could not reach the Faultline server. Check that it is still running.",
      retryable: true,
    });
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: ApiError } | null;
    throw new ApiFailure(
      body?.error ?? {
        code: "UNKNOWN",
        message: `Request failed with status ${response.status}.`,
        retryable: response.status >= 500,
      },
    );
  }

  return (await response.json()) as T;
}

export interface QueryState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/** What a completed request produced, tagged with the request it answered. */
interface Snapshot<T> {
  key: string;
  data: T | null;
  error: ApiError | null;
}

/**
 * Fetch on mount and whenever `path` changes.
 *
 * The design point worth noticing is that `loading` is *derived*, not stored.
 * A stored loading flag has to be set synchronously inside the effect, which
 * causes a second render pass before the fetch has even started, and leaves
 * room for the flag and the data to disagree. Instead the hook keeps one
 * snapshot tagged with the request that produced it, and anything whose tag
 * does not match the request we want right now is, by definition, still
 * loading. Only one piece of state, and no way for it to be internally
 * inconsistent.
 *
 * The abort controller matters for the same reason: the simulator re-fetches on
 * every scenario change, and without it a slow first request could resolve
 * after a fast second one and overwrite the newer result with stale data.
 */
export function useApi<T>(path: string | null): QueryState<T> {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Including the attempt counter means "Try again" produces a new key, so the
  // UI drops back into its loading state instead of showing the stale error.
  const requestKey = path ? `${path}#${attempt}` : null;

  useEffect(() => {
    if (!path || !requestKey) return;

    const controller = new AbortController();

    apiFetch<T>(path, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setSnapshot({ key: requestKey, data: result, error: null });
      })
      .catch((thrown: unknown) => {
        if (controller.signal.aborted) return;
        setSnapshot({
          key: requestKey,
          data: null,
          error:
            thrown instanceof ApiFailure
              ? thrown.detail
              : { code: "UNKNOWN", message: "Something went wrong.", retryable: true },
        });
      });

    return () => controller.abort();
  }, [path, requestKey]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const fresh = requestKey !== null && snapshot?.key === requestKey;

  return {
    data: fresh ? (snapshot?.data ?? null) : null,
    error: fresh ? (snapshot?.error ?? null) : null,
    loading: requestKey !== null && !fresh,
    reload,
  };
}

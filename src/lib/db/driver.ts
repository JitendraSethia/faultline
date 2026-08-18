import neo4j, { type Driver } from "neo4j-driver";
import { getEnv } from "@/lib/env";

/**
 * CognoDB speaks openCypher over Bolt, so the official Neo4j driver is the
 * client - there is no CognoDB-specific SDK to learn.
 *
 * The driver object is expensive (it owns a TCP connection pool and a
 * background keep-alive) and is designed to live for the lifetime of the
 * process. Two environments make that tricky, and both are handled by hanging
 * the instance off `globalThis`:
 *
 *   - `next dev` hot-reloads modules on every edit. A module-scoped `let`
 *     would leak a fresh pool per reload until the free tier's 200-connection
 *     ceiling is hit.
 *   - Vercel keeps a warm serverless container alive between invocations.
 *     Reusing the pool across invocations avoids paying the TLS handshake on
 *     every request.
 */
const globalForDriver = globalThis as unknown as { __faultlineDriver?: Driver };

export function getDriver(): Driver {
  const existing = globalForDriver.__faultlineDriver;
  if (existing) return existing;

  const env = getEnv();

  const driver = neo4j.driver(
    env.COGNODB_URI,
    neo4j.auth.basic(env.COGNODB_USER, env.COGNODB_PASSWORD),
    {
      // The free c0 instance allows 200 connections in total. A serverless
      // deployment can have many containers alive at once, so each one keeps a
      // deliberately small pool rather than assuming it owns the database.
      maxConnectionPoolSize: 8,

      // Fail fast and predictably instead of hanging a request for a minute.
      connectionTimeout: 10_000, // TCP + TLS + handshake budget
      connectionAcquisitionTimeout: 12_000, // waiting for a free pooled connection
      maxTransactionRetryTime: 8_000, // total time spent on driver-managed retries

      // A burstable 0.5 vCPU instance can idle-drop sockets; recycling them
      // keeps a stale connection from surfacing as a user-visible error.
      maxConnectionLifetime: 30 * 60_000,

      // Shows up in CognoDB's server-side query log, which makes it obvious
      // which client issued a slow query.
      userAgent: "faultline/1.0",
    },
  );

  globalForDriver.__faultlineDriver = driver;
  return driver;
}

/**
 * Verify the instance is actually reachable and authenticated.
 * Cheaper and more honest than running a real query as a health probe.
 */
export async function verifyConnectivity(): Promise<void> {
  const env = getEnv();
  await getDriver().verifyConnectivity({ database: env.COGNODB_DATABASE });
}

/** Used by the seed script, which is a short-lived process and must not hang on exit. */
export async function closeDriver(): Promise<void> {
  const driver = globalForDriver.__faultlineDriver;
  if (!driver) return;
  globalForDriver.__faultlineDriver = undefined;
  await driver.close();
}

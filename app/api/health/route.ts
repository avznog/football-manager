/**
 * The container's health check on the VPS (decision 241): 200 when the server can reach its
 * database, 503 when it cannot. `deploy/deploy.sh` waits for it before calling a rollout done, and
 * Docker marks the container unhealthy on three failures in a row.
 *
 * Public (`proxy.ts`), says nothing but « ok » or « unavailable », and is never cached.
 */

import { sql } from "drizzle-orm";

import { db } from "@/db/client";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

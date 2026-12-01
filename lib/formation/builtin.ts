/**
 * The row of a built-in formation, by label (decision 239). Every team is created on one: the
 * default 1-2-3-1, or whichever shape the super admin picked in `/admin`.
 *
 * No `server-only` and no React `cache`: `db/seed.ts` and the end-to-end fixture call it too, from
 * `tsx`. Takes the caller's executor so a team and its formation are read in the same transaction.
 */

import { and, asc, eq, isNull } from "drizzle-orm";

import type { db } from "@/db/client";
import { DEFAULT_FORMATION_LABEL } from "@/db/reference";
import { formations } from "@/db/schema";

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The oldest built-in row with that label, or throws: `db:migrate` guarantees the four exist. */
export async function builtinFormationId(
  executor: Executor,
  label: string = DEFAULT_FORMATION_LABEL,
): Promise<string> {
  const [row] = await executor
    .select({ id: formations.id })
    .from(formations)
    .where(and(isNull(formations.teamId), eq(formations.label, label)))
    .orderBy(asc(formations.createdAt))
    .limit(1);
  if (!row) throw new Error(`The built-in formation ${label} is missing: run db:migrate.`);
  return row.id;
}

import "server-only";

/**
 * Reads about formations: the one a team plays (`teams.formation_id`, decision 239), the four built-ins
 * a team may choose from, and the slots of any formation a stored composition or event happens to
 * point at, which may be one of the retired ones. Kept apart from the actions so a Server Component can read it without importing
 * a `"use server"` module (`CLAUDE.md`).
 *
 * Everything returned is plain and serialisable — the editor is a client component, and a Drizzle
 * row with a live `Date` on it must not cross the boundary.
 */

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db/client";
import { BUILTIN_FORMATIONS, formationByLabel } from "@/db/reference";
import { formationSlots, formations, teams } from "@/db/schema";

/** The handle Drizzle hands to a `db.transaction` callback — or the pool itself. */
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export type FormationSlotRow = {
  id: string;
  positionCode: string;
  x: number;
  y: number;
  sort: number;
};

export type FormationRow = {
  id: string;
  name: string;
  /** `1-2-3-1` — derived from the slots when the formation was created. */
  label: string;
  /** True for a template shared by every team (`formations.team_id is null`). */
  isBuiltin: boolean;
  /** One line of French describing the shape. */
  descriptionFr: string | null;
  slots: FormationSlotRow[];
};

/**
 * The formation a team plays (decision 239): the built-in its `teams.formation_id` names, with slots.
 *
 * `null` only for a team that does not exist. `cache()`d per request: `/stats/equipe-type` reads it
 * twice in one render — once in the page, once in the Server Action resolving the seven.
 */
export const getTeamFormation = cache(async (teamId: string): Promise<FormationRow | null> => {
  const [row] = await db
    .select({ id: formations.id, name: formations.name, label: formations.label, teamId: formations.teamId })
    .from(teams)
    .innerJoin(formations, eq(formations.id, teams.formationId))
    .where(eq(teams.id, teamId))
    .limit(1);
  if (!row) return null;

  const slots = await getFormationSlots([row.id]);
  return {
    id: row.id,
    name: row.name,
    label: row.label,
    isBuiltin: row.teamId === null,
    descriptionFr: formationByLabel(row.label)?.descriptionFr ?? null,
    slots: slots.get(row.id) ?? [],
  };
});

/**
 * The built-in formations a team may choose from (decision 239), in `BUILTIN_FORMATIONS` order, with
 * their slots: the four rows with no team whose label is one of the templates.
 */
export const getSelectableFormations = cache(async (): Promise<FormationRow[]> => {
  const labels = BUILTIN_FORMATIONS.map((template) => template.label);
  const rows = await db
    .select({ id: formations.id, name: formations.name, label: formations.label })
    .from(formations)
    .where(and(isNull(formations.teamId), inArray(formations.label, labels)))
    .orderBy(asc(formations.createdAt));
  const slots = await getFormationSlots(rows.map((row) => row.id));
  // One row per label (the oldest), in the templates' order.
  const byLabel = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!byLabel.has(row.label)) byLabel.set(row.label, row);
  return labels.flatMap((label) => {
    const row = byLabel.get(label);
    if (!row) return [];
    return [
      {
        id: row.id,
        name: row.name,
        label: row.label,
        isBuiltin: true,
        descriptionFr: formationByLabel(label)?.descriptionFr ?? null,
        slots: slots.get(row.id) ?? [],
      },
    ];
  });
});

/** The slots of an arbitrary set of formations, keyed by formation id. */
export async function getFormationSlots(
  formationIds: readonly string[],
  /**
   * The caller's transaction, when it has one. Never let a query inside a transaction take the pool
   * instead: in production the pool is one connection (`db/client.ts`), so it would wait forever for
   * the connection the transaction holds — which is exactly how `changeTeamFormation` first hung.
   */
  executor: Executor = db,
): Promise<Map<string, FormationSlotRow[]>> {
  if (formationIds.length === 0) return new Map();

  const rows = await executor
    .select({
      id: formationSlots.id,
      formationId: formationSlots.formationId,
      positionCode: formationSlots.positionCode,
      x: formationSlots.x,
      y: formationSlots.y,
      sort: formationSlots.sort,
    })
    .from(formationSlots)
    .where(inArray(formationSlots.formationId, [...formationIds]))
    .orderBy(asc(formationSlots.sort));

  const bySlot = new Map<string, FormationSlotRow[]>();
  for (const row of rows) {
    const list = bySlot.get(row.formationId) ?? [];
    list.push({
      id: row.id,
      positionCode: row.positionCode,
      x: row.x,
      y: row.y,
      sort: row.sort,
    });
    bySlot.set(row.formationId, list);
  }
  return bySlot;
}

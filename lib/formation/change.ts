import "server-only";

/**
 * Changing a team's formation (decision 239): the data half, without the permission check — the
 * Server Action `setTeamFormation` in `lib/team/actions.ts` asks `can()` first (invariant 4).
 *
 * In one transaction: the team's `formation_id`, and every planned composition of a match **nobody
 * has started recording** moved onto the new shape with `remapLineup`. « Nobody has started » means
 * still `scheduled` *and* no event in its log: once game mode has opened (decision 153) the starting
 * seven is in the append-only log on the old slots, and moving the later plans would leave one match
 * half on each shape. Played, live and started matches keep everything they have.
 */

import { and, eq, inArray, isNull, notExists } from "drizzle-orm";

import { db } from "@/db/client";
import { lineupSlots, lineups, matchEvents, matches, teams } from "@/db/schema";
import { remapLineup } from "@/lib/composition/remap";
import { getFormationSlots } from "./queries";

/** The handle Drizzle hands to a `db.transaction` callback — or the pool itself. */
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The matches whose compositions would follow a change of shape, by id. */
async function movableMatchIds(tx: Executor, teamId: string): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ id: matches.id })
    .from(matches)
    .innerJoin(lineups, eq(lineups.matchId, matches.id))
    .where(
      and(
        eq(matches.teamId, teamId),
        eq(matches.status, "scheduled"),
        isNull(lineups.appliedEventId),
        notExists(
          tx.select({ id: matchEvents.id }).from(matchEvents).where(eq(matchEvents.matchId, matches.id)),
        ),
      ),
    );
  return rows.map((row) => row.id);
}

/** How many upcoming matches have a composition that a change of shape would move. */
export async function countMatchesFollowingShape(teamId: string): Promise<number> {
  return (await movableMatchIds(db, teamId)).length;
}

export type FormationChange = { matchesMoved: number; playersMoved: number };

export async function changeTeamFormation(
  teamId: string,
  formationId: string,
): Promise<FormationChange> {
  const targetSlots = (await getFormationSlots([formationId])).get(formationId) ?? [];
  if (targetSlots.length !== 7) throw new Error(`Formation ${formationId} does not have 7 slots.`);

  return db.transaction(async (tx) => {
    await tx.update(teams).set({ formationId }).where(eq(teams.id, teamId));

    const matchIds = await movableMatchIds(tx, teamId);
    if (matchIds.length === 0) return { matchesMoved: 0, playersMoved: 0 };

    const plans = await tx
      .select({ id: lineups.id, formationId: lineups.formationId })
      .from(lineups)
      .where(and(inArray(lineups.matchId, matchIds), isNull(lineups.appliedEventId)));
    const toMove = plans.filter((plan) => plan.formationId !== formationId);
    if (toMove.length === 0) return { matchesMoved: 0, playersMoved: 0 };

    // `tx`, not the pool: in production the pool is the one connection this transaction holds.
    const fromSlots = await getFormationSlots(
      [...new Set(toMove.map((plan) => plan.formationId))],
      tx,
    );
    const assigned = await tx
      .select({
        lineupId: lineupSlots.lineupId,
        slotId: lineupSlots.formationSlotId,
        memberId: lineupSlots.teamMemberId,
      })
      .from(lineupSlots)
      .where(inArray(lineupSlots.lineupId, toMove.map((plan) => plan.id)));

    let playersMoved = 0;
    for (const plan of toMove) {
      const { assignments, moved } = remapLineup(
        fromSlots.get(plan.formationId) ?? [],
        targetSlots,
        assigned.filter((row) => row.lineupId === plan.id),
      );
      playersMoved += moved.length;
      await tx.delete(lineupSlots).where(eq(lineupSlots.lineupId, plan.id));
      if (assignments.length > 0) {
        await tx.insert(lineupSlots).values(
          assignments.map((assignment) => ({
            lineupId: plan.id,
            formationSlotId: assignment.slotId,
            teamMemberId: assignment.memberId,
          })),
        );
      }
      await tx.update(lineups).set({ formationId }).where(eq(lineups.id, plan.id));
    }

    return { matchesMoved: matchIds.length, playersMoved };
  });
}

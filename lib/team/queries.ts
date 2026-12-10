import "server-only";

/**
 * Reads for team administration. Query functions live apart from actions so that a Server
 * Component never imports a `"use server"` module just to render a list.
 */

import { and, asc, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db/client";
import { isPositionCode } from "@/db/reference";
import { injuries, invites, playerPositions, teamMembers, teams, users } from "@/db/schema";
import type { TeamRole } from "@/db/schema";
import type { PositionPreference } from "@/lib/pitch/preferences";
import { type PreferredPosition, sortPreferredPositions } from "@/lib/player/positions";
import { wishIsInTeamShape } from "@/lib/player/wish-in-shape";
import type { PasswordResetTarget } from "./password-reset";

export type SquadMember = {
  membershipId: string;
  userId: string;
  username: string;
  displayName: string;
  role: TeamRole;
  isPlayer: boolean;
  jerseyNumber: number | null;
  /** The flocage, `null` unless somebody set one — most rows have none (`lib/player/shirt.ts`). */
  shirtName: string | null;
  /** True while an injury row exists with no `resolvedOn` (decision 011 — flagged, not blocked). */
  isInjured: boolean;
  /** Preferred positions, primary first — shown on the squad row and set on the profile. */
  positions: PreferredPosition[];
};

/**
 * The current squad, coaches first then by shirt number.
 *
 * Members who have left keep their history but disappear from here — that is the point of the
 * soft `leftAt`.
 *
 * `cache()`d per request: `/stats/equipe-type` reads it in the page and again in the Server Action
 * that resolves the seven, and one render must see one squad.
 */
export const getSquad = cache(async (teamId: string): Promise<SquadMember[]> => {
  const rows = await db
    .select({
      membershipId: teamMembers.id,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      role: teamMembers.role,
      isPlayer: teamMembers.isPlayer,
      jerseyNumber: teamMembers.jerseyNumber,
      shirtName: teamMembers.shirtName,
      // One aggregate beats a second query per player.
      openInjuries: sql<number>`count(${injuries.id}) filter (where ${injuries.resolvedOn} is null)`,
    })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .leftJoin(injuries, eq(injuries.teamMemberId, teamMembers.id))
    .where(and(eq(teamMembers.teamId, teamId), isNull(teamMembers.leftAt)))
    .groupBy(
      teamMembers.id,
      users.id,
      users.username,
      users.displayName,
      teamMembers.role,
      teamMembers.isPlayer,
      teamMembers.jerseyNumber,
      teamMembers.shirtName,
    )
    .orderBy(
      // Coaches at the top, then numbered shirts, then whoever has no number yet.
      sql`case when ${teamMembers.role} = 'coach' then 0 else 1 end`,
      sql`${teamMembers.jerseyNumber} nulls last`,
      asc(users.displayName),
    );

  // A second round trip rather than a third join: `player_positions` has several rows per member
  // and would multiply the injuries aggregate above. Merged by membership id below.
  const positionRows = await db
    .select({
      membershipId: playerPositions.teamMemberId,
      code: playerPositions.positionCode,
      preference: playerPositions.preference,
    })
    .from(playerPositions)
    .innerJoin(teamMembers, eq(teamMembers.id, playerPositions.teamMemberId))
    .where(
      and(eq(teamMembers.teamId, teamId), isNull(teamMembers.leftAt), wishIsInTeamShape),
    );

  const positionsByMember = new Map<string, PreferredPosition[]>();
  for (const row of positionRows) {
    // Unknown codes cannot happen behind the foreign key, but the narrowing is what gives us the
    // `PositionCode` type without a cast.
    if (!isPositionCode(row.code)) continue;
    const list = positionsByMember.get(row.membershipId) ?? [];
    list.push({ code: row.code, preference: row.preference as PositionPreference });
    positionsByMember.set(row.membershipId, list);
  }

  return rows.map((row) => ({
    membershipId: row.membershipId,
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    role: row.role,
    isPlayer: row.isPlayer,
    jerseyNumber: row.jerseyNumber,
    shirtName: row.shirtName,
    isInjured: Number(row.openInjuries) > 0,
    positions: sortPreferredPositions(positionsByMember.get(row.membershipId) ?? []),
  }));
});

/**
 * The membership ids of the team's coaches who have not left.
 *
 * Feeds `wouldLeaveNoCoach` — the rule that a team keeps at least one coach. A handful of rows, and
 * asked for by two Server Actions and the player profile, so it is its own narrow query rather than
 * a `getSquad` the callers would filter three different ways.
 */
export async function getActiveCoachIds(teamId: string): Promise<string[]> {
  const rows = await db
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.teamId, teamId),
        eq(teamMembers.role, "coach"),
        isNull(teamMembers.leftAt),
      ),
    );

  return rows.map((row) => row.id);
}

/**
 * What `coachPasswordResetRefusalFr` needs to know about a member (decision 233): whose account it
 * is, whether it is the super admin's, whether he left, and in how many **other** teams it is active.
 * `null` when the membership is not this team's. Asked by `resetMemberPassword` and by the player
 * page, which shows the form only when the action would accept it (decision 247).
 */
export async function getPasswordResetTarget(
  teamId: string,
  memberId: string,
): Promise<(PasswordResetTarget & { userId: string }) | null> {
  const member = await db.query.teamMembers.findFirst({
    where: and(eq(teamMembers.id, memberId), eq(teamMembers.teamId, teamId)),
    columns: { userId: true, leftAt: true },
    with: { user: { columns: { isSuperAdmin: true } } },
  });
  if (!member) return null;

  const [{ count: otherActiveTeams }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.userId, member.userId),
        isNull(teamMembers.leftAt),
        sql`${teamMembers.teamId} <> ${teamId}`,
      ),
    );

  return {
    userId: member.userId,
    isSuperAdmin: member.user.isSuperAdmin,
    hasLeft: member.leftAt !== null,
    otherActiveTeams,
  };
}

export type ActiveInvite = {
  id: string;
  code: string;
  role: TeamRole;
  expiresAt: Date;
  uses: number;
  maxUses: number;
};

/** Codes that can still be used. A revoked or spent code is history, not a to-do. */
export async function getActiveInvites(teamId: string): Promise<ActiveInvite[]> {
  return db
    .select({
      id: invites.id,
      code: invites.code,
      role: invites.role,
      expiresAt: invites.expiresAt,
      uses: invites.uses,
      maxUses: invites.maxUses,
    })
    .from(invites)
    .where(
      and(
        eq(invites.teamId, teamId),
        gt(invites.expiresAt, new Date()),
        sql`${invites.uses} < ${invites.maxUses}`,
      ),
    )
    .orderBy(desc(invites.createdAt));
}

/** Every team the user belongs to, for the switcher on « Moi ». */
export async function getUserTeams(
  userId: string,
): Promise<Array<{ teamId: string; name: string; role: TeamRole }>> {
  const rows = await db.query.teamMembers.findMany({
    where: and(eq(teamMembers.userId, userId), isNull(teamMembers.leftAt)),
    columns: { teamId: true, role: true },
    with: { team: { columns: { name: true, archivedAt: true } } },
  });

  return (
    rows
      // An archived team is not one he can switch to (decision 235): `getActor` has dropped it.
      .filter((row) => row.team.archivedAt === null)
      .map((row) => ({ teamId: row.teamId, name: row.team.name, role: row.role }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"))
  );
}

/**
 * Whether the account still belongs to a team that the super admin has archived. Read by
 * `/rejoindre` only, to tell somebody who lost his team why (decision 235) rather than greeting him
 * like a stranger with no code.
 */
export async function hasArchivedMembership(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(
      and(eq(teamMembers.userId, userId), isNull(teamMembers.leftAt), isNotNull(teams.archivedAt)),
    )
    .limit(1);
  return row !== undefined;
}

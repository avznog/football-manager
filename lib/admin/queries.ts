import "server-only";

/**
 * Reads for the super admin's area (decision 235): every team and every account of the instance.
 *
 * The pages call these after their layout has checked `platform:read`; the queries take no actor and
 * filter nothing, which is the point — they are the one place in the app that is not scoped to a team.
 * Plain serialisable objects, dates already formatted in Europe/Paris.
 */

import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { teamMembers, teams, users, type TeamRole } from "@/db/schema";
import { formatDate } from "@/lib/calendar/time";
import type { TeamDeletionHolds } from "./labels";

export type AdminTeam = {
  id: string;
  name: string;
  slug: string;
  primaryColor: string;
  crestUrl: string | null;
  activeMembers: number;
  matches: number;
  /** The latest kick-off that has already happened, `jj/mm/aaaa`; null for a team that never played. */
  lastMatchOn: string | null;
  /** When it was archived, `jj/mm/aaaa`; null for a team in use. */
  archivedOn: string | null;
};

/** Every team, in use first, then by name. */
export async function listTeamsForAdmin(): Promise<AdminTeam[]> {
  const rows = await db
    .select({
      id: teams.id,
      name: teams.name,
      slug: teams.slug,
      primaryColor: teams.primaryColor,
      crestUrl: teams.crestUrl,
      archivedAt: teams.archivedAt,
      // `teams.id` spelled out, not `${teams.id}`: Drizzle renders that as a bare `"id"` in a
      // one-table select, which inside the subquery binds to the *inner* table's id and counted 0
      // for every team.
      activeMembers: sql<string>`(select count(*) from team_members m
        where m.team_id = teams.id and m.left_at is null)`,
      matches: sql<string>`(select count(*) from matches x where x.team_id = teams.id)`,
      lastMatchAt: sql<string | null>`(select max(x.kickoff_at) from matches x
        where x.team_id = teams.id and x.kickoff_at <= now())`,
    })
    .from(teams)
    .orderBy(sql`${teams.archivedAt} is not null`, asc(teams.name));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    primaryColor: row.primaryColor,
    crestUrl: row.crestUrl,
    // `count(*)` is a bigint, which postgres.js hands over as a string; so is a raw timestamptz.
    activeMembers: Number(row.activeMembers),
    matches: Number(row.matches),
    lastMatchOn: row.lastMatchAt ? formatDate(new Date(row.lastMatchAt)) : null,
    archivedOn: row.archivedAt ? formatDate(row.archivedAt) : null,
  }));
}

export type AdminTeamHeader = { id: string; name: string; slug: string; archived: boolean };

export async function getTeamForAdmin(teamId: string): Promise<AdminTeamHeader | null> {
  const team = await db.query.teams.findFirst({
    where: eq(teams.id, teamId),
    columns: { id: true, name: true, slug: true, archivedAt: true },
  });
  if (!team) return null;
  return { id: team.id, name: team.name, slug: team.slug, archived: team.archivedAt !== null };
}

/** What `deleteTeam` takes with it, counted for the confirmation (decision 191's pattern). */
export async function getTeamDeletionHolds(teamId: string): Promise<TeamDeletionHolds> {
  const [row] = await db.execute<{
    members: string;
    matches: string;
    events: string;
    ratings: string;
  }>(sql`
    select
      (select count(*) from team_members where team_id = ${teamId} and left_at is null) as members,
      (select count(*) from matches where team_id = ${teamId}) as matches,
      (select count(*) from match_events
         where match_id in (select id from matches where team_id = ${teamId})) as events,
      (select count(*) from ratings
         where match_id in (select id from matches where team_id = ${teamId})) as ratings
  `);

  return {
    members: Number(row?.members ?? 0),
    matches: Number(row?.matches ?? 0),
    events: Number(row?.events ?? 0),
    ratings: Number(row?.ratings ?? 0),
  };
}

export type AdminUser = {
  id: string;
  username: string;
  displayName: string;
  isSuperAdmin: boolean;
  /** Active memberships only; an archived team is still listed, and says so. */
  teams: Array<{ teamId: string; name: string; role: TeamRole; archived: boolean }>;
};

/** How many accounts the list shows at most. An amateur instance has dozens; this is a guard. */
export const ADMIN_USERS_LIMIT = 200;

/**
 * Every account, or those whose username or display name contains `search`. **Never the hash**:
 * the columns are named one by one so that `passwordHash` cannot ride along.
 */
export async function listUsersForAdmin(search: string): Promise<AdminUser[]> {
  const term = search.trim();
  const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

  const accounts = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      isSuperAdmin: users.isSuperAdmin,
    })
    .from(users)
    .where(term ? or(ilike(users.username, pattern), ilike(users.displayName, pattern)) : undefined)
    .orderBy(asc(users.displayName), asc(users.username))
    .limit(ADMIN_USERS_LIMIT);

  if (accounts.length === 0) return [];

  const memberships = await db
    .select({
      userId: teamMembers.userId,
      teamId: teamMembers.teamId,
      role: teamMembers.role,
      name: teams.name,
      archivedAt: teams.archivedAt,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(
      and(
        isNull(teamMembers.leftAt),
        inArray(
          teamMembers.userId,
          accounts.map((account) => account.id),
        ),
      ),
    )
    .orderBy(asc(teams.name));

  return accounts.map((account) => ({
    ...account,
    teams: memberships
      .filter((membership) => membership.userId === account.id)
      .map((membership) => ({
        teamId: membership.teamId,
        name: membership.name,
        role: membership.role,
        archived: membership.archivedAt !== null,
      })),
  }));
}

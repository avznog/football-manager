/**
 * The two inserts a team is born with: the team itself, with its default competitions, and an invite
 * code. Shared by `/admin`'s team creation (`lib/admin/actions.ts`) and the coach's « Générer un code »
 * (`createInvite` in `lib/team/actions.ts`).
 *
 * Not in either `actions.ts`: every export of a `"use server"` file is a Server Action, callable from
 * the browser, and these take no actor and check nothing. The callers do (`assertCan`, invariant 4).
 */

import "server-only";

import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { competitions, invites, teams, type TeamRole } from "@/db/schema";
import { defaultCompetitionRows } from "@/lib/competition/defaults";
import { builtinFormationId } from "@/lib/formation/builtin";
import { INVITE_TTL_DAYS, generateInviteCode } from "./invite-code";

/** The handle Drizzle hands to a `db.transaction` callback — or the pool itself. */
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Appends `-2`, `-3`… until the slug is free. Teams are few; a loop is honest and clear. */
export async function uniqueSlug(tx: Executor, base: string): Promise<string> {
  const root = base || "equipe";
  for (let suffix = 1; ; suffix++) {
    const candidate = suffix === 1 ? root : `${root}-${suffix}`;
    if (!(await isSlugTaken(tx, candidate))) return candidate;
  }
}

export async function isSlugTaken(tx: Executor, slug: string): Promise<boolean> {
  const taken = await tx.query.teams.findFirst({
    where: eq(teams.slug, slug),
    columns: { id: true },
  });
  return taken !== undefined;
}

/**
 * Inserts a team and the four competitions every team starts with (decision 107) — in the caller's
 * transaction, because a team with an empty list cannot program a single match. **Nobody is made a
 * member**: who coaches it is the invite's business (decision 235).
 */
export async function insertTeam(
  tx: Executor,
  values: {
    name: string;
    slug: string;
    primaryColor: string;
    secondaryColor: string;
    /** A built-in's label (decision 239); the default 1-2-3-1 when omitted. */
    formationLabel?: string;
  },
): Promise<{ id: string; name: string; slug: string }> {
  const { formationLabel, ...columns } = values;
  const formationId = await builtinFormationId(tx, formationLabel);
  const [team] = await tx
    .insert(teams)
    .values({ ...columns, formationId })
    .returning({ id: teams.id, name: teams.name, slug: teams.slug });
  await tx.insert(competitions).values(defaultCompetitionRows(team.id));
  return team;
}

/**
 * Mints an invite code, valid `INVITE_TTL_DAYS`. Null only after five collisions in a row.
 *
 * The unique constraint on `invites.code` is the real guard against a collision: retry on conflict
 * rather than checking first, which would be a race.
 */
export async function mintInvite(
  tx: Executor,
  values: { teamId: string; role: TeamRole; maxUses: number; createdBy: string },
): Promise<string | null> {
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateInviteCode(randomBytes);
    const inserted = await tx
      .insert(invites)
      .values({ ...values, code, expiresAt })
      .onConflictDoNothing({ target: invites.code })
      .returning({ code: invites.code });
    if (inserted.length > 0) return inserted[0].code;
  }
  return null;
}

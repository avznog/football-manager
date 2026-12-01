"use server";

/**
 * The super admin's mutations (decision 235): create a team, archive it or bring it back, delete it,
 * and set any account's password.
 *
 * Every one starts with `assertCan` on a platform action (invariant 4). They pass `teamId: ""` —
 * or the team's id, for the ones about a team — and no membership answers either way: only
 * `isSuperAdmin` does. The `/admin` layout's `notFound()` is the courtesy; this is the guard.
 */

import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { matches, sessions, teams, users } from "@/db/schema";
import { assertCan } from "@/lib/auth/can";
import { ACTIVE_TEAM_COOKIE } from "@/lib/auth/cookies";
import { requireActor } from "@/lib/auth/dal";
import { hashPassword } from "@/lib/auth/password";
import { type FormState, toFormState } from "@/lib/auth/validation";
import { insertTeam, isSlugTaken, mintInvite, uniqueSlug } from "@/lib/team/provision";
import { slugify } from "@/lib/team/validation";
import {
  adminCreateTeamSchema,
  resetUserPasswordSchema,
  setTeamArchivedSchema,
  teamTargetSchema,
} from "./validation";

export type CreateTeamState =
  | { created: { name: string; slug: string; code: string } }
  | NonNullable<FormState>
  | undefined;

/**
 * Creates a team **without making the super admin a member**, and mints a one-use coach code for
 * whoever will run it. He is not its coach and does not want to appear in its squad, its sheets or
 * its notes; he can still open it, with full rights, from the list.
 *
 * One transaction: a team with no code would have nobody able to get in but him, and a code for a
 * team that failed to insert is a code for nothing.
 */
export async function createTeamAsAdmin(
  _prev: CreateTeamState,
  formData: FormData,
): Promise<CreateTeamState> {
  const actor = await requireActor();
  assertCan(actor, "team:create", { teamId: "" });

  const parsed = adminCreateTeamSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug") ?? "",
    primaryColor: formData.get("primaryColor") || undefined,
    secondaryColor: formData.get("secondaryColor") || undefined,
    formationLabel: formData.get("formationLabel") || undefined,
  });
  if (!parsed.success) return toFormState(parsed.error);
  const { name, slug: typedSlug, primaryColor, secondaryColor, formationLabel } = parsed.data;

  const result = await db.transaction(async (tx) => {
    if (typedSlug && (await isSlugTaken(tx, typedSlug))) return null;
    const slug = typedSlug ?? (await uniqueSlug(tx, slugify(name)));

    const team = await insertTeam(tx, { name, slug, primaryColor, secondaryColor, formationLabel });
    const code = await mintInvite(tx, {
      teamId: team.id,
      role: "coach",
      maxUses: 1,
      createdBy: actor.userId,
    });
    // Rolls the team back: see above.
    if (!code) throw new Error("createTeamAsAdmin: no free invite code after five attempts");
    return { name: team.name, slug: team.slug, code };
  });

  if (!result) return { fieldErrors: { slug: ["Ce slug est déjà pris par une autre équipe."] } };

  revalidatePath("/admin");
  return { created: result };
}

/**
 * Takes a team out of use, or brings it back. Nothing is deleted: its members simply stop seeing it
 * (`getActor` drops archived teams) and land on `/rejoindre`, told why. The super admin still sees
 * it, here and through « Ouvrir ».
 */
export async function setTeamArchived(formData: FormData): Promise<void> {
  const actor = await requireActor();

  const parsed = setTeamArchivedSchema.safeParse({
    teamId: formData.get("teamId"),
    archived: formData.get("archived"),
  });
  if (!parsed.success) return;

  assertCan(actor, "team:archive", { teamId: parsed.data.teamId });

  await db
    .update(teams)
    .set({ archivedAt: parsed.data.archived ? new Date() : null })
    .where(eq(teams.id, parsed.data.teamId));

  revalidatePath("/admin");
  revalidatePath("/admin/comptes");
}

/**
 * Deletes a team and everything it owns. Users are kept — they may belong to another team.
 *
 * Every team-owned table cascades from `teams`, but **not in a safe order**: `matches.competition_id`
 * is `on delete restrict`, and `teams` cascades to both `matches` and `competitions` in one statement,
 * so whether the competitions go before the matches pointing at them is up to the order the
 * triggers fire in. So the matches go first, explicitly — which cascades the déroulés, the notes, the
 * sheets and the compositions — then the team, in one transaction.
 *
 * Then the same orphan check as `deleteMatch` (decision 191): count what still points at the team and
 * roll everything back if anything answers. A table added later without its cascade fails loudly here.
 */
export async function deleteTeam(formData: FormData): Promise<void> {
  const actor = await requireActor();

  const parsed = teamTargetSchema.safeParse({ teamId: formData.get("teamId") });
  if (!parsed.success) return;
  const { teamId } = parsed.data;

  assertCan(actor, "team:delete", { teamId });

  await db.transaction(async (tx) => {
    await tx.delete(matches).where(eq(matches.teamId, teamId));
    const deleted = await tx.delete(teams).where(eq(teams.id, teamId)).returning({ id: teams.id });
    if (deleted.length === 0) return;

    const [row] = await tx.execute<{ left: string }>(sql`
      select
        (select count(*) from team_members where team_id = ${teamId})
        + (select count(*) from invites where team_id = ${teamId})
        + (select count(*) from competitions where team_id = ${teamId})
        + (select count(*) from matches where team_id = ${teamId})
        + (select count(*) from formations where team_id = ${teamId})
        + (select count(*) from seven_suggestions where team_id = ${teamId})
        as left
    `);
    const left = Number(row?.left ?? 0);
    if (left > 0) {
      throw new Error(
        `deleteTeam: ${left} row(s) still reference team ${teamId} after the delete — ` +
          "a child table is missing its `on delete cascade`. Rolled back.",
      );
    }
  });

  // The cookie pinned him to the team he just deleted: drop it rather than leave `getActiveTeam` a
  // dangling id to fall back from on every request.
  const store = await cookies();
  if (store.get(ACTIVE_TEAM_COOKIE)?.value === teamId) store.delete(ACTIVE_TEAM_COOKIE);

  revalidatePath("/admin");
  revalidatePath("/admin/comptes");
  redirect("/admin");
}

export type ResetPasswordState = { done: true } | NonNullable<FormState> | undefined;

/**
 * Sets any account's password — the path for everybody a coach may not reset (decision 233): a
 * member of several teams, a super admin, somebody who left. Every one of that account's sessions is
 * dropped, like `resetMemberPassword` does, so a phone left logged in does not survive it.
 *
 * Resetting his own password logs the super admin out too: same rule, no exception.
 */
export async function resetUserPassword(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const actor = await requireActor();
  assertCan(actor, "user:resetPassword", { teamId: "" });

  const parsed = resetUserPasswordSchema.safeParse({
    userId: formData.get("userId"),
    password: formData.get("password"),
  });
  if (!parsed.success) return toFormState(parsed.error);

  const passwordHash = await hashPassword(parsed.data.password);

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, parsed.data.userId))
      .returning({ id: users.id });
    if (rows.length === 0) return false;
    await tx.delete(sessions).where(eq(sessions.userId, parsed.data.userId));
    return true;
  });

  if (!updated) return { error: "Ce compte n’existe plus." };
  return { done: true };
}

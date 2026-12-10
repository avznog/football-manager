"use server";

/**
 * Team administration: the team itself, its members, and the invite codes that let people in.
 *
 * Every mutation starts with `assertCan(...)` (`CLAUDE.md`, invariant 4). The actions take the
 * `teamId` from the form rather than from the active-team cookie, and then check it — a forged
 * cookie must not be able to widen anybody's reach.
 */

import { and, eq, isNull, sql as raw } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { invites, sessions, teamMembers, teams, users } from "@/db/schema";
import { assertCan } from "@/lib/auth/can";
import { requireActor } from "@/lib/auth/dal";
import { hashPassword } from "@/lib/auth/password";
import { passwordSchema, type FormState, toFormState } from "@/lib/auth/validation";
import { formationShortLabelFr } from "@/db/reference";
import { fsgtIdFromLink } from "@/lib/fsgt/urls";
import { changeTeamFormation } from "@/lib/formation/change";
import { getSelectableFormations } from "@/lib/formation/queries";
import { CREST_KEEP } from "./crest";
import { wouldLeaveNoCoach } from "./coaches";
import { coachPasswordResetRefusalFr } from "./password-reset";
import { mintInvite } from "./provision";
import { getActiveCoachIds } from "./queries";
import {
  createInviteSchema,
  memberTargetSchema,
  ratingCommentsFromForm,
  setTeamFormationSchema,
  teamRoleSchema,
  updateMemberSchema,
  updateTeamSchema,
} from "./validation";

/*
 * Creating a team is not here any more. It is the super admin's, from `/admin`, and it creates the
 * team **without** making him a member (`createTeamAsAdmin` in `lib/admin/actions.ts`, decision 235).
 * The inserts both paths share live in `./provision.ts`.
 */

/**
 * Links the team to its FSGT championship (decision 245): its calendar's link (`?e=`) and its league
 * group's (`?g=`), pasted by the coach. Both empty unlinks it; one without the other is refused, since
 * the « Championnat » page needs both.
 */
export type FsgtFormState =
  | (NonNullable<FormState> & {
      /** What was typed, so a refused form does not come back empty (React resets it on submit). */
      values?: { fsgtTeam: string; fsgtGroup: string };
    })
  | undefined;

export async function setTeamFsgt(_prev: FsgtFormState, formData: FormData): Promise<FsgtFormState> {
  const actor = await requireActor();
  const teamId = String(formData.get("teamId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) return { error: "Équipe inconnue." };
  assertCan(actor, "team:update", { teamId });

  const teamLink = String(formData.get("fsgtTeam") ?? "").trim();
  const groupLink = String(formData.get("fsgtGroup") ?? "").trim();
  if (teamLink === "" && groupLink === "") {
    await db.update(teams).set({ fsgtTeamId: null, fsgtGroupId: null }).where(eq(teams.id, teamId));
    revalidatePath("/equipe");
    revalidatePath("/championnat");
    return undefined;
  }

  const fsgtTeamId = fsgtIdFromLink(teamLink, "e");
  const fsgtGroupId = fsgtIdFromLink(groupLink, "g");
  const fieldErrors: Record<string, string[]> = {};
  if (fsgtTeamId === null) {
    fieldErrors.fsgtTeam = ["Colle le lien du calendrier de ton équipe (…calendriers.php?e=…)."];
  }
  if (fsgtGroupId === null) {
    fieldErrors.fsgtGroup = ["Colle le lien de ta poule de championnat (…calendriers.php?g=…)."];
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors, values: { fsgtTeam: teamLink, fsgtGroup: groupLink } };
  }

  await db.update(teams).set({ fsgtTeamId, fsgtGroupId }).where(eq(teams.id, teamId));
  revalidatePath("/equipe");
  revalidatePath("/championnat");
  revalidatePath("/stats");
  return undefined;
}

export type SetFormationState =
  | { done: true; labelFr: string; matchesMoved: number }
  | NonNullable<FormState>
  | undefined;

/**
 * The coach picks the team's formation among the four built-ins (decision 239). Played matches keep
 * theirs; the compositions of upcoming matches follow (`lib/formation/change.ts`).
 */
export async function setTeamFormation(
  _prev: SetFormationState,
  formData: FormData,
): Promise<SetFormationState> {
  const actor = await requireActor();
  const parsed = setTeamFormationSchema.safeParse({
    teamId: formData.get("teamId"),
    formationId: formData.get("formationId"),
  });
  if (!parsed.success) return toFormState(parsed.error);
  const { teamId, formationId } = parsed.data;

  assertCan(actor, "team:update", { teamId });

  // Only the four shapes on offer: a forged id of a retired or another team's formation is refused.
  const offered = (await getSelectableFormations()).find((formation) => formation.id === formationId);
  if (!offered) return { error: "Cette formation n’est pas proposée." };

  const change = await changeTeamFormation(teamId, formationId);

  revalidatePath("/equipe");
  revalidatePath("/calendrier");
  revalidatePath("/stats");
  revalidatePath("/match", "layout");
  revalidatePath("/joueur", "layout");
  return {
    done: true,
    labelFr: formationShortLabelFr(offered.label),
    matchesMoved: change.matchesMoved,
  };
}

export async function updateTeam(_prev: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireActor();

  const parsed = updateTeamSchema.safeParse({
    teamId: formData.get("teamId"),
    name: formData.get("name"),
    primaryColor: formData.get("primaryColor"),
    secondaryColor: formData.get("secondaryColor"),
    // A form posted by an older tab has no crest field at all, and that must mean "leave it".
    crest: formData.get("crest") ?? CREST_KEEP,
    ratingCommentsEnabled: ratingCommentsFromForm(
      formData.get("ratingCommentsField"),
      formData.get("ratingComments"),
    ),
  });
  if (!parsed.success) return toFormState(parsed.error);

  assertCan(actor, "team:update", { teamId: parsed.data.teamId });

  await db
    .update(teams)
    .set({
      name: parsed.data.name,
      primaryColor: parsed.data.primaryColor,
      secondaryColor: parsed.data.secondaryColor,
      // `undefined` is Drizzle's "do not touch this column", which is exactly what the untouched
      // file input means; `null` is the coach asking for the crest to go.
      crestUrl: parsed.data.crest,
      // Same « `undefined` leaves it » rule. Turning it off keeps the comments already written; they
      // are simply no longer shown (decision 248).
      ratingCommentsEnabled: parsed.data.ratingCommentsEnabled,
    })
    .where(eq(teams.id, parsed.data.teamId));

  // The crest and the name live in the header, which is part of every screen's layout, so this
  // revalidates the shell rather than the one page that changed it.
  revalidatePath("/", "layout");
  return undefined;
}

/* -------------------------------------------------------------------------- */
/* Invites                                                                    */
/* -------------------------------------------------------------------------- */

export type CreateInviteState =
  | { code: string }
  | { error?: string; fieldErrors?: Record<string, string[]> }
  | undefined;

/** Mints an invite code (`mintInvite`). Returns it so the coach can copy it straight into WhatsApp. */
export async function createInvite(
  _prev: CreateInviteState,
  formData: FormData,
): Promise<CreateInviteState> {
  const actor = await requireActor();

  const parsed = createInviteSchema.safeParse({
    teamId: formData.get("teamId"),
    role: formData.get("role") || undefined,
    maxUses: formData.get("maxUses") || undefined,
  });
  if (!parsed.success) return toFormState(parsed.error);

  assertCan(actor, "team:invite", { teamId: parsed.data.teamId });
  // Only a coach hands out coach codes; `team:invite` alone would let one escalate quietly.
  if (parsed.data.role === "coach") {
    assertCan(actor, "team:appointCoach", { teamId: parsed.data.teamId });
  }

  const code = await mintInvite(db, {
    teamId: parsed.data.teamId,
    role: parsed.data.role,
    maxUses: parsed.data.maxUses,
    createdBy: actor.userId,
  });
  if (code) {
    revalidatePath("/equipe");
    return { code };
  }

  return { error: "Impossible de générer un code pour le moment. Réessaie." };
}

/** Kills a code without deleting the trail of who used it: mark it fully consumed. */
export async function revokeInvite(formData: FormData): Promise<void> {
  const actor = await requireActor();
  const teamId = String(formData.get("teamId") ?? "");
  const inviteId = String(formData.get("inviteId") ?? "");

  assertCan(actor, "team:invite", { teamId });

  await db
    .update(invites)
    .set({ expiresAt: new Date(0), maxUses: raw`${invites.uses}` })
    .where(and(eq(invites.id, inviteId), eq(invites.teamId, teamId)));

  revalidatePath("/equipe");
}

/* -------------------------------------------------------------------------- */
/* Members                                                                    */
/* -------------------------------------------------------------------------- */

export async function updateMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireActor();

  const parsed = updateMemberSchema.safeParse({
    teamId: formData.get("teamId"),
    memberId: formData.get("memberId"),
    jerseyNumber: formData.get("jerseyNumber") ?? "",
    isPlayer: formData.get("isPlayer") === "on" || formData.get("isPlayer") === "true",
  });
  if (!parsed.success) return toFormState(parsed.error);

  assertCan(actor, "member:update", {
    teamId: parsed.data.teamId,
    targetMemberId: parsed.data.memberId,
  });

  if (parsed.data.jerseyNumber !== null) {
    const clash = await db.query.teamMembers.findFirst({
      where: and(
        eq(teamMembers.teamId, parsed.data.teamId),
        eq(teamMembers.jerseyNumber, parsed.data.jerseyNumber),
        isNull(teamMembers.leftAt),
      ),
      columns: { id: true },
    });
    if (clash && clash.id !== parsed.data.memberId) {
      return { fieldErrors: { jerseyNumber: ["Ce numéro est déjà porté par un coéquipier."] } };
    }
  }

  await db
    .update(teamMembers)
    .set({ jerseyNumber: parsed.data.jerseyNumber, isPlayer: parsed.data.isPlayer })
    .where(
      and(eq(teamMembers.id, parsed.data.memberId), eq(teamMembers.teamId, parsed.data.teamId)),
    );

  revalidatePath("/equipe");
  return undefined;
}

/**
 * Promotes a member to coach, or puts a coach back to player.
 *
 * A team must keep at least one coach: demoting the last one would lock everybody out of
 * selection, compositions and game mode.
 */
export async function setMemberRole(formData: FormData): Promise<void> {
  const actor = await requireActor();

  const parsed = memberTargetSchema
    .extend({ role: teamRoleSchema })
    .safeParse({
      teamId: formData.get("teamId"),
      memberId: formData.get("memberId"),
      role: formData.get("role"),
    });
  if (!parsed.success) return;

  assertCan(actor, "team:appointCoach", {
    teamId: parsed.data.teamId,
    targetMemberId: parsed.data.memberId,
  });

  if (parsed.data.role === "player") {
    const coaches = await getActiveCoachIds(parsed.data.teamId);
    if (wouldLeaveNoCoach(coaches, parsed.data.memberId)) return;
  }

  await db
    .update(teamMembers)
    .set({ role: parsed.data.role })
    .where(
      and(eq(teamMembers.id, parsed.data.memberId), eq(teamMembers.teamId, parsed.data.teamId)),
    );

  // Both screens show the role: the squad list as a badge, and the profile page, which is where the
  // form lives. Revalidating only `/equipe` left the page the coach was looking at saying « Joueur ».
  revalidatePath("/equipe");
  revalidatePath(`/joueur/${parsed.data.memberId}`);
}

/**
 * Removes somebody from the squad.
 *
 * Soft: `leftAt` is stamped so their goals, minutes and ratings stay attached to the season,
 * but they stop appearing in selection lists. The same guard as above protects the last coach.
 */
export async function removeMember(formData: FormData): Promise<void> {
  const actor = await requireActor();

  const parsed = memberTargetSchema.safeParse({
    teamId: formData.get("teamId"),
    memberId: formData.get("memberId"),
  });
  if (!parsed.success) return;

  assertCan(actor, "member:remove", {
    teamId: parsed.data.teamId,
    targetMemberId: parsed.data.memberId,
  });

  const coaches = await getActiveCoachIds(parsed.data.teamId);
  if (wouldLeaveNoCoach(coaches, parsed.data.memberId)) return;

  await db
    .update(teamMembers)
    .set({ leftAt: new Date() })
    .where(
      and(eq(teamMembers.id, parsed.data.memberId), eq(teamMembers.teamId, parsed.data.teamId)),
    );

  revalidatePath("/equipe");
  // The form is on the removed member's own profile, and `getPlayerProfile` will not find them
  // again — re-rendering that page is a 404. Send the coach back to the squad he just changed.
  redirect("/equipe");
}

/**
 * Sets a teammate's password for them — there is no email, so this is the only recovery path
 * (decision 008). Every one of their sessions is dropped, so a shared phone left logged in
 * does not survive the reset.
 */
export async function resetMemberPassword(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const actor = await requireActor();

  const parsed = memberTargetSchema
    .extend({ password: passwordSchema })
    .safeParse({
      teamId: formData.get("teamId"),
      memberId: formData.get("memberId"),
      password: formData.get("password"),
    });
  if (!parsed.success) return toFormState(parsed.error);

  assertCan(actor, "member:resetPassword", {
    teamId: parsed.data.teamId,
    targetMemberId: parsed.data.memberId,
  });

  const member = await db.query.teamMembers.findFirst({
    where: and(eq(teamMembers.id, parsed.data.memberId), eq(teamMembers.teamId, parsed.data.teamId)),
    columns: { userId: true, leftAt: true },
    with: { user: { columns: { isSuperAdmin: true } } },
  });
  if (!member) return { error: "Ce joueur n’existe pas dans cette équipe." };

  // The password is the account's, not the team's: a coach may only set it for an account that is
  // nothing but a member of his team (decision 233).
  const [{ count: otherActiveTeams }] = await db
    .select({ count: raw<number>`count(*)::int` })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.userId, member.userId),
        isNull(teamMembers.leftAt),
        raw`${teamMembers.teamId} <> ${parsed.data.teamId}`,
      ),
    );
  const refusal = coachPasswordResetRefusalFr(actor.isSuperAdmin, {
    isSuperAdmin: member.user.isSuperAdmin,
    hasLeft: member.leftAt !== null,
    otherActiveTeams,
  });
  if (refusal) return { error: refusal };

  const passwordHash = await hashPassword(parsed.data.password);

  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, member.userId));
    await tx.delete(sessions).where(eq(sessions.userId, member.userId));
  });

  return undefined;
}

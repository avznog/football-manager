/**
 * The data access layer for identity.
 *
 * Every Server Component, Server Action and Route Handler that needs to know who is asking
 * goes through here. `cache()` deduplicates the lookup within a single request, so calling
 * `getActor()` in a layout and again in three components costs one query.
 *
 * Route protection lives here and in layout guards — never only in `proxy.ts`, which runs on
 * prefetches and may only do optimistic cookie checks (`docs/NEXTJS16.md` §6).
 */

import "server-only";

import { cache } from "react";

import { and, asc, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { db } from "@/db/client";
import { teamMembers, teams, users } from "@/db/schema";
import { can, type Actor } from "./can";
import { ACTIVE_TEAM_COOKIE } from "./cookies";
import { type SessionState, signedOutDestination } from "./session-state";
import { readSessionState } from "./session";

export type CurrentUser = {
  id: string;
  username: string;
  displayName: string;
  isSuperAdmin: boolean;
};

/**
 * The session cookie, resolved once per request.
 *
 * Kept separate from `getCurrentUser` because the *shape* of the negative answer matters: a
 * request with no cookie and a request holding a cookie that resolves to nothing both have no
 * user, and sending them to the same place is the bug of decision 143.
 */
const getSessionState = cache(readSessionState);

/** The authenticated user, or null. Never redirects — use `requireUser` for that. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSessionState();
  if (session.status !== "active") return null;

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
    columns: { id: true, username: true, displayName: true, isSuperAdmin: true },
  });

  return user ?? null;
});

/** The actor passed to `can()`. Loads the user's active memberships. */
export const getActor = cache(async (): Promise<Actor | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const memberships = await db
    .select({
      membershipId: teamMembers.id,
      teamId: teamMembers.teamId,
      role: teamMembers.role,
      isPlayer: teamMembers.isPlayer,
    })
    .from(teamMembers)
    // An archived team is out of use: its members lose it, rights included (decision 234). The
    // order is the fallback team's — the oldest membership, the same one on every request.
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(
      and(eq(teamMembers.userId, user.id), isNull(teamMembers.leftAt), isNull(teams.archivedAt)),
    )
    .orderBy(asc(teamMembers.joinedAt), asc(teamMembers.id));

  return { userId: user.id, isSuperAdmin: user.isSuperAdmin, memberships };
});

/**
 * Where to send a request that turned out to have no identity.
 *
 * `/connexion` for a visitor; `/deconnexion` for a cookie that resolves to nothing, so that the
 * cookie is actually deleted before the login screen is shown. Sending the second case to
 * `/connexion` is what looped: the proxy sees a cookie there and bounces back to `/`, forever,
 * and the cookie is `httpOnly` so nothing in the browser can break the tie (decision 143).
 *
 * The `active` case is folded in deliberately: a session whose row is live but whose *user* row is
 * gone has no actor either, and that cookie is just as unusable as a pruned one — it too has to be
 * cleared rather than argued with.
 */
export async function redirectSignedOut(): Promise<never> {
  const state: SessionState = await getSessionState();
  redirect(signedOutDestination(state));
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) return redirectSignedOut();
  return user;
}

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) return redirectSignedOut();
  return actor;
}

export type ActiveTeam = {
  id: string;
  name: string;
  slug: string;
  crestUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  /** A note may carry a comment (decision 248). The coach's switch, off by default. */
  ratingCommentsEnabled: boolean;
  /** The actor's membership of this team. Null only for a super admin who is not a member. */
  membershipId: string | null;
  role: "coach" | "player" | null;
  isPlayer: boolean;
  isCoach: boolean;
};

/**
 * The team the user is currently looking at.
 *
 * The UI shows one team at a time (decision 002). The choice is remembered in a cookie and
 * validated against the actor's memberships on every read, so a stale or forged cookie simply
 * falls back to their first team.
 */
export const getActiveTeam = cache(async (): Promise<ActiveTeam | null> => {
  const actor = await getActor();
  if (!actor) return null;

  const store = await cookies();
  const preferred = store.get(ACTIVE_TEAM_COOKIE)?.value;

  const preferredMembership = preferred
    ? actor.memberships.find((m) => m.teamId === preferred)
    : undefined;

  // A super admin may be pinned by the cookie to a team he is not a member of — archived ones
  // included — even when he belongs to others: that is « open any team » (decision 234).
  const pinned =
    !preferredMembership && actor.isSuperAdmin && preferred
      ? await db.query.teams.findFirst({ where: eq(teams.id, preferred) })
      : undefined;
  const membership = preferredMembership ?? (pinned ? undefined : actor.memberships[0]);

  if (pinned) {
    const team = pinned;
    return {
      id: team.id,
      name: team.name,
      slug: team.slug,
      crestUrl: team.crestUrl,
      primaryColor: team.primaryColor,
      secondaryColor: team.secondaryColor,
      ratingCommentsEnabled: team.ratingCommentsEnabled,
      membershipId: null,
      role: null,
      isPlayer: false,
      isCoach: true,
    };
  }

  if (!membership) return null;

  const team = await db.query.teams.findFirst({ where: eq(teams.id, membership.teamId) });
  if (!team) return null;

  return {
    id: team.id,
    name: team.name,
    slug: team.slug,
    crestUrl: team.crestUrl,
    primaryColor: team.primaryColor,
    secondaryColor: team.secondaryColor,
    ratingCommentsEnabled: team.ratingCommentsEnabled,
    membershipId: membership.membershipId,
    role: membership.role,
    isPlayer: membership.isPlayer,
    isCoach: membership.role === "coach" || actor.isSuperAdmin,
  };
});

/**
 * Guard for every screen inside the application shell: authenticated **and** in a team.
 * A user with no team can reach nothing but `/rejoindre` (`CLAUDE.md`, invariant 5) — except the
 * super admin, who is sent to `/admin`: the one screen from which he can create a team, or open one
 * (decision 235). `/admin` is outside this guard and has its own (`app/(admin)/layout.tsx`).
 */
export async function requireTeamContext(): Promise<{ actor: Actor; team: ActiveTeam }> {
  const actor = await requireActor();
  const team = await getActiveTeam();
  if (!team) redirect(actor.isSuperAdmin ? "/admin" : "/rejoindre");
  return { actor, team };
}

/**
 * Guard for every `/admin` page (decision 235). Each page calls it itself rather than trusting
 * `app/(admin)/layout.tsx`: on a client-side navigation Next may fetch a page segment without
 * re-rendering its layout, so a check that lives only in the layout is not a check on the page.
 * `notFound()`, not a refusal, so the area does not advertise itself.
 */
export async function requireSuperAdmin(): Promise<Actor> {
  const actor = await requireActor();
  if (!can(actor, "platform:read", { teamId: "" })) notFound();
  return actor;
}

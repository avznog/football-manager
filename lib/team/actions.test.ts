/**
 * `resetMemberPassword`: a coach sets a teammate's password (decisions 233 and 247).
 *
 * A unit test in the shape of `lib/rating/actions.test.ts`: Postgres and Next are mocked, the facts
 * about the target come from a mocked `getPasswordResetTarget`, and what is under test is the order of
 * the rules — the form, then `can()`, then the account-level refusal — and that nothing is written
 * unless all three pass. `hashPassword` is the real argon2id, so the stored hash is checked to verify.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor } from "@/lib/auth/can";
import type { PasswordResetTarget } from "./password-reset";

const TEAM = "00000000-0000-4000-8000-000000000001";
const COACH_M = "00000000-0000-4000-8000-0000000000c1";
const PLAYER_M = "00000000-0000-4000-8000-0000000000a1";
const PLAYER_USER = "00000000-0000-4000-8000-0000000000b1";
const PASSWORD = "nouveau-depart-7";

const state = vi.hoisted(() => ({
  actor: null as unknown as Actor,
  target: null as null | (PasswordResetTarget & { userId: string }),
  /** Every `update(users).set(…)`, newest last. */
  writes: [] as { passwordHash?: string }[],
  /** How many `delete(sessions)` ran. */
  sessionDeletes: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("@/lib/auth/dal", () => ({ requireActor: async () => state.actor }));
vi.mock("./queries", () => ({
  getActiveCoachIds: async () => [COACH_M],
  getPasswordResetTarget: async () => state.target,
}));
vi.mock("@/db/client", () => {
  const tx = {
    update: () => ({
      set: (values: { passwordHash?: string }) => {
        state.writes.push(values);
        return { where: async () => undefined };
      },
    }),
    delete: () => ({
      where: async () => {
        state.sessionDeletes += 1;
      },
    }),
  };
  return { db: { transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx) } };
});

const { resetMemberPassword } = await import("./actions");
const { verifyPassword } = await import("@/lib/auth/password");

const coach: Actor = {
  userId: "coach-user",
  isSuperAdmin: false,
  memberships: [{ membershipId: COACH_M, teamId: TEAM, role: "coach", isPlayer: true }],
};

function form(fields: Partial<Record<"memberId" | "password" | "confirmation", string>> = {}) {
  const data = new FormData();
  data.set("teamId", TEAM);
  data.set("memberId", fields.memberId ?? PLAYER_M);
  data.set("password", fields.password ?? PASSWORD);
  data.set("confirmation", fields.confirmation ?? fields.password ?? PASSWORD);
  return data;
}

beforeEach(() => {
  state.actor = coach;
  state.target = { userId: PLAYER_USER, isSuperAdmin: false, hasLeft: false, otherActiveTeams: 0 };
  state.writes = [];
  state.sessionDeletes = 0;
});

describe("resetMemberPassword", () => {
  it("sets an argon2id hash of the new password and drops every session", async () => {
    const result = await resetMemberPassword(undefined, form());

    expect(result).toEqual({ done: true });
    expect(state.writes).toHaveLength(1);
    const stored = state.writes[0].passwordHash ?? "";
    expect(stored.startsWith("$argon2id$")).toBe(true);
    expect((await verifyPassword(stored, PASSWORD)).ok).toBe(true);
    expect(state.sessionDeletes).toBe(1);
  });

  it("refuses a password shorter than the sign-up rule, and writes nothing", async () => {
    const result = await resetMemberPassword(undefined, form({ password: "court" }));

    expect(result && "fieldErrors" in result ? result.fieldErrors?.password : undefined).toEqual([
      "Le mot de passe doit faire au moins 8 caractères.",
    ]);
    expect(state.writes).toEqual([]);
  });

  it("refuses two entries that differ, and writes nothing", async () => {
    const result = await resetMemberPassword(undefined, form({ confirmation: "nouveau-depart-8" }));

    expect(result && "fieldErrors" in result ? result.fieldErrors?.confirmation : undefined).toEqual(
      ["Les deux saisies ne correspondent pas."],
    );
    expect(state.writes).toEqual([]);
  });

  it("throws for a coach targeting himself", async () => {
    await expect(resetMemberPassword(undefined, form({ memberId: COACH_M }))).rejects.toThrow(
      "Forbidden: member:resetPassword",
    );
    expect(state.writes).toEqual([]);
  });

  it("throws for a player", async () => {
    state.actor = {
      userId: "player-user",
      isSuperAdmin: false,
      memberships: [{ membershipId: PLAYER_M, teamId: TEAM, role: "player", isPlayer: true }],
    };
    await expect(resetMemberPassword(undefined, form({ memberId: COACH_M }))).rejects.toThrow(
      "Forbidden: member:resetPassword",
    );
    expect(state.writes).toEqual([]);
  });

  it("refuses the super admin's account, and writes nothing", async () => {
    state.target = { ...state.target!, isSuperAdmin: true };
    const result = await resetMemberPassword(undefined, form());

    expect(result && "error" in result ? result.error : undefined).toMatch(
      /seul l’administrateur de l’application/,
    );
    expect(state.writes).toEqual([]);
    expect(state.sessionDeletes).toBe(0);
  });

  it("refuses an account active in another team", async () => {
    state.target = { ...state.target!, otherActiveTeams: 1 };
    const result = await resetMemberPassword(undefined, form());

    expect(result && "error" in result ? result.error : undefined).toMatch(
      /ne dépend pas que de ton équipe/,
    );
    expect(state.writes).toEqual([]);
  });

  it("refuses a membership that is not this team's", async () => {
    state.target = null;
    const result = await resetMemberPassword(undefined, form());

    expect(result && "error" in result ? result.error : undefined).toBe(
      "Ce joueur n’existe pas dans cette équipe.",
    );
    expect(state.writes).toEqual([]);
  });
});

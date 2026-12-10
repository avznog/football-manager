import { describe, expect, it } from "vitest";

import { type Actor, can, isCoachOf } from "./can";

const TEAM = "team-1";
const OTHER_TEAM = "team-2";

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    userId: "user-1",
    isSuperAdmin: false,
    memberships: [],
    ...overrides,
  };
}

const player = actor({
  userId: "player-user",
  memberships: [{ membershipId: "m-player", teamId: TEAM, role: "player", isPlayer: true }],
});

const coach = actor({
  userId: "coach-user",
  memberships: [{ membershipId: "m-coach", teamId: TEAM, role: "coach", isPlayer: false }],
});

const playerCoach = actor({
  userId: "pc-user",
  memberships: [{ membershipId: "m-pc", teamId: TEAM, role: "coach", isPlayer: true }],
});

const superAdmin = actor({ userId: "admin-user", isSuperAdmin: true });

describe("can — super admin", () => {
  it("may do anything, on any team, without a membership", () => {
    expect(can(superAdmin, "team:create", { teamId: OTHER_TEAM })).toBe(true);
    expect(can(superAdmin, "match:selectSquad", { teamId: OTHER_TEAM })).toBe(true);
    expect(can(superAdmin, "team:appointCoach", { teamId: OTHER_TEAM })).toBe(true);
  });

  it("is the only one who reaches the platform actions (decision 235)", () => {
    for (const action of PLATFORM) {
      expect(can(superAdmin, action, { teamId: "" })).toBe(true);
      expect(can(superAdmin, action, { teamId: OTHER_TEAM })).toBe(true);
    }
  });
});

const PLATFORM = [
  "team:create",
  "platform:read",
  "team:archive",
  "team:delete",
  "user:resetPassword",
] as const;

describe("can — platform actions, for anybody but the super admin", () => {
  it("are refused to a coach, on his own team and on the empty teamId `/admin` passes", () => {
    for (const action of PLATFORM) {
      expect(can(coach, action, { teamId: TEAM })).toBe(false);
      expect(can(coach, action, { teamId: "" })).toBe(false);
      expect(can(playerCoach, action, { teamId: TEAM })).toBe(false);
    }
  });

  it("are refused to a player and to an account in no team", () => {
    for (const action of PLATFORM) {
      expect(can(player, action, { teamId: TEAM })).toBe(false);
      expect(can(actor(), action, { teamId: "" })).toBe(false);
    }
  });
});

describe("can — players", () => {
  it("cannot select a squad or manage compositions", () => {
    expect(can(player, "match:selectSquad", { teamId: TEAM })).toBe(false);
    expect(can(player, "match:manageLineups", { teamId: TEAM })).toBe(false);
  });

  it("cannot administer the team", () => {
    expect(can(player, "team:invite", { teamId: TEAM })).toBe(false);
    expect(can(player, "competition:manage", { teamId: TEAM })).toBe(false);
    expect(can(player, "team:appointCoach", { teamId: TEAM })).toBe(false);
    expect(can(player, "member:resetPassword", { teamId: TEAM })).toBe(false);
    expect(can(player, "match:create", { teamId: TEAM })).toBe(false);
  });

  it("may read their team", () => {
    expect(can(player, "team:read", { teamId: TEAM })).toBe(true);
  });

  it("never reads an individual note, not even one of his own match's", () => {
    // Decision 137's whole point: he reads the mean and cannot work out who gave what. `team:read`
    // does not reach this, which is why it is its own action and not « a read, so anybody ».
    expect(can(player, "rating:readNotes", { teamId: TEAM })).toBe(false);
    expect(can(player, "rating:publish", { teamId: TEAM })).toBe(false);
    // Nor by claiming to be acting on himself, the way the self-scoped actions work.
    expect(can(player, "rating:readNotes", { teamId: TEAM, targetMemberId: "m-player" })).toBe(
      false,
    );
  });

  it("may act on themselves", () => {
    expect(can(player, "profile:editShirtName", { teamId: TEAM })).toBe(true);
    expect(can(player, "injury:declare", { teamId: TEAM })).toBe(true);
    expect(can(player, "rating:submit", { teamId: TEAM })).toBe(true);
  });

  it("owns the name on their shirt but not the number on it", () => {
    // The flocage is the player's; the number has to agree with twelve other numbers, so it stays
    // the coach's `member:update`.
    expect(can(player, "profile:editShirtName", { teamId: TEAM })).toBe(true);
    expect(can(player, "member:update", { teamId: TEAM, targetMemberId: "m-player" })).toBe(false);
  });

  it("may not act on somebody else", () => {
    const other = { teamId: TEAM, targetMemberId: "m-someone-else" };
    expect(can(player, "profile:editShirtName", other)).toBe(false);
    expect(can(player, "injury:declare", other)).toBe(false);
    expect(can(player, "rating:submit", other)).toBe(false);
  });

  it("cannot set any player's preferred positions, his own included (decision 163)", () => {
    expect(can(player, "profile:editPositions", { teamId: TEAM })).toBe(false);
    expect(can(player, "profile:editPositions", { teamId: TEAM, targetMemberId: "m-player" })).toBe(
      false,
    );
    expect(
      can(player, "profile:editPositions", { teamId: TEAM, targetMemberId: "m-someone-else" }),
    ).toBe(false);
  });

  it("explicitly targeting their own membership is allowed", () => {
    expect(
      can(player, "profile:editShirtName", { teamId: TEAM, targetMemberId: "m-player" }),
    ).toBe(true);
  });
});

describe("can — coaches", () => {
  it("may run their team", () => {
    expect(can(coach, "match:create", { teamId: TEAM })).toBe(true);
    expect(can(coach, "match:selectSquad", { teamId: TEAM })).toBe(true);
    expect(can(coach, "match:manageLineups", { teamId: TEAM })).toBe(true);
    expect(can(coach, "match:operate", { teamId: TEAM })).toBe(true);
    expect(can(coach, "match:amend", { teamId: TEAM })).toBe(true);
    expect(can(coach, "team:invite", { teamId: TEAM })).toBe(true);
    // The competitions the team plays in are the coach's to define (decision 107).
    expect(can(coach, "competition:manage", { teamId: TEAM })).toBe(true);
    expect(can(coach, "team:appointCoach", { teamId: TEAM })).toBe(true);
  });

  it("may declare an injury for another player", () => {
    expect(
      can(coach, "injury:declare", { teamId: TEAM, targetMemberId: "m-someone-else" }),
    ).toBe(true);
  });

  it("cannot touch another team", () => {
    expect(can(coach, "match:create", { teamId: OTHER_TEAM })).toBe(false);
    expect(can(coach, "team:update", { teamId: OTHER_TEAM })).toBe(false);
    expect(can(coach, "team:read", { teamId: OTHER_TEAM })).toBe(false);
  });

  it("cannot create a team", () => {
    expect(can(coach, "team:create", { teamId: TEAM })).toBe(false);
  });

  it("reads the individual notes, and shows or hides a match's means", () => {
    // Decision 137: the raw notes are the coach's alone. And since 139 the switch is his alone too, in
    // both directions — one permission over one column, so a coach who may show can always undo it.
    // Both have to work for a coach who did not play himself, which is why they are coach actions.
    expect(can(coach, "rating:readNotes", { teamId: TEAM })).toBe(true);
    expect(can(coach, "rating:publish", { teamId: TEAM })).toBe(true);
  });

  it("rates the match although he did not play it", () => {
    /*
     * The one self-scoped action a non-playing coach gets, and the exception is deliberate: decision
     * 139 says **any member** may give notes, and he is a member with the best view of the hour. It is
     * also what keeps the coach's own tally honest — its denominator is the active members, and a
     * denominator including somebody the permission refuses is a figure that lies.
     */
    expect(can(coach, "rating:submit", { teamId: TEAM })).toBe(true);
    // Still self-scoped: being able to rate is not being able to rate *for* somebody.
    expect(can(coach, "rating:submit", { teamId: TEAM, targetMemberId: "m-player" })).toBe(false);
  });

  it("who does not play has nothing to declare for themselves", () => {
    // A non-playing coach has nothing to declare for himself. `rating:submit` is the one exception
    // and has its own test above.
    // Not a maillot, so not a flocage. He still reaches a player's through `member:update`.
    expect(can(coach, "profile:editShirtName", { teamId: TEAM })).toBe(false);
    expect(can(coach, "member:update", { teamId: TEAM, targetMemberId: "m-player" })).toBe(true);
  });
});

describe("can — deleting a match (decision 191)", () => {
  /*
   * Since decision 191 this destroys a déroulé, a dozen people's notes, the sheet and the
   * compositions, in one transaction and with no way back — so « who may » stopped being a detail of
   * a button on a form nobody had played yet. It is the coach's, and the delegated match operator's
   * clause must not reach it: running game mode for one afternoon is lent out (decision 004), and
   * erasing the afternoon is not.
   */
  const match = { status: "finished" as const, operatorUserId: "player-user" };

  it("is the coach's, playing himself or not", () => {
    expect(can(coach, "match:delete", { teamId: TEAM })).toBe(true);
    expect(can(playerCoach, "match:delete", { teamId: TEAM })).toBe(true);
  });

  it("is refused to a player, including the one who operated the match", () => {
    expect(can(player, "match:delete", { teamId: TEAM })).toBe(false);
    expect(can(player, "match:delete", { teamId: TEAM, match })).toBe(false);
  });

  it("stops at his own team", () => {
    expect(can(coach, "match:delete", { teamId: OTHER_TEAM })).toBe(false);
  });
});

describe("can — preferred positions are the coach's (decision 163)", () => {
  it("lets a coach set any player's, playing himself or not", () => {
    for (const who of [coach, playerCoach]) {
      expect(
        can(who, "profile:editPositions", { teamId: TEAM, targetMemberId: "m-player" }),
      ).toBe(true);
      expect(can(who, "profile:editPositions", { teamId: TEAM })).toBe(true);
    }
  });

  it("stops at his own team", () => {
    expect(
      can(coach, "profile:editPositions", { teamId: OTHER_TEAM, targetMemberId: "m-player" }),
    ).toBe(false);
  });
});

describe("can — a coach setting a teammate's password (decision 247)", () => {
  const teammate = { teamId: TEAM, targetMemberId: "m-player" };

  it("is the coach's, on another member of his team", () => {
    expect(can(coach, "member:resetPassword", teammate)).toBe(true);
    expect(can(playerCoach, "member:resetPassword", teammate)).toBe(true);
  });

  it("is refused to a player, his own account included", () => {
    expect(can(player, "member:resetPassword", { teamId: TEAM, targetMemberId: "m-coach" })).toBe(
      false,
    );
    expect(can(player, "member:resetPassword", { teamId: TEAM, targetMemberId: "m-player" })).toBe(
      false,
    );
  });

  it("is refused on himself, named or implied", () => {
    expect(can(coach, "member:resetPassword", { teamId: TEAM, targetMemberId: "m-coach" })).toBe(
      false,
    );
    expect(can(coach, "member:resetPassword", { teamId: TEAM })).toBe(false);
  });

  it("is refused on a member of another team", () => {
    expect(
      can(coach, "member:resetPassword", { teamId: OTHER_TEAM, targetMemberId: "m-elsewhere" }),
    ).toBe(false);
  });

  it("stays the super admin's everywhere — the account-level refusals are the action's", () => {
    // `can()` cannot see that the target is the super admin or plays in a second team: that is
    // `coachPasswordResetRefusalFr` (decision 233), tested in `lib/team/password-reset.test.ts` and
    // through the action in `lib/team/actions.test.ts`.
    expect(
      can(superAdmin, "member:resetPassword", { teamId: OTHER_TEAM, targetMemberId: "m-x" }),
    ).toBe(true);
  });
});

describe("can — player-coach", () => {
  it("gets both permission sets", () => {
    expect(can(playerCoach, "match:selectSquad", { teamId: TEAM })).toBe(true);
    expect(can(playerCoach, "profile:editShirtName", { teamId: TEAM })).toBe(true);
    expect(can(playerCoach, "rating:submit", { teamId: TEAM })).toBe(true);
  });
});

describe("can — delegated match operator", () => {
  const match = { status: "live" as const, operatorUserId: "player-user" };

  it("lets a designated non-coach run game mode for that match", () => {
    expect(can(player, "match:operate", { teamId: TEAM, match })).toBe(true);
  });

  it("does not extend to anything else", () => {
    expect(can(player, "match:manageLineups", { teamId: TEAM, match })).toBe(false);
    expect(can(player, "match:amend", { teamId: TEAM, match })).toBe(false);
  });

  it("does not apply to a different player", () => {
    const someoneElse = actor({
      userId: "other-user",
      memberships: [{ membershipId: "m-other", teamId: TEAM, role: "player", isPlayer: true }],
    });
    expect(can(someoneElse, "match:operate", { teamId: TEAM, match })).toBe(false);
  });

  it("does not apply outside the team", () => {
    expect(can(player, "match:operate", { teamId: OTHER_TEAM, match })).toBe(false);
  });
});

describe("can — no membership", () => {
  const stranger = actor({ userId: "stranger" });

  it("reaches nothing at all", () => {
    expect(can(stranger, "team:read", { teamId: TEAM })).toBe(false);
    expect(can(stranger, "profile:editShirtName", { teamId: TEAM })).toBe(false);
    expect(can(stranger, "match:create", { teamId: TEAM })).toBe(false);
    expect(can(stranger, "team:create", { teamId: TEAM })).toBe(false);
  });
});

describe("isCoachOf", () => {
  it("is true for a coach of that team, and for a super admin anywhere", () => {
    expect(isCoachOf(coach, TEAM)).toBe(true);
    expect(isCoachOf(coach, OTHER_TEAM)).toBe(false);
    expect(isCoachOf(player, TEAM)).toBe(false);
    expect(isCoachOf(superAdmin, OTHER_TEAM)).toBe(true);
  });
});

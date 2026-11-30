import { describe, expect, it } from "vitest";

import { coachPasswordResetRefusalFr } from "./password-reset";

const plain = { isSuperAdmin: false, hasLeft: false, otherActiveTeams: 0 };

describe("coachPasswordResetRefusalFr", () => {
  it("lets a coach reset a member who belongs only to his team", () => {
    expect(coachPasswordResetRefusalFr(false, plain)).toBeNull();
  });

  it("refuses the super admin's account", () => {
    expect(coachPasswordResetRefusalFr(false, { ...plain, isSuperAdmin: true })).not.toBeNull();
  });

  it("refuses an account that is also in another team", () => {
    expect(coachPasswordResetRefusalFr(false, { ...plain, otherActiveTeams: 1 })).not.toBeNull();
  });

  it("refuses a member who has left", () => {
    expect(coachPasswordResetRefusalFr(false, { ...plain, hasLeft: true })).not.toBeNull();
  });

  it("lets the super admin reset anyone", () => {
    expect(
      coachPasswordResetRefusalFr(true, { isSuperAdmin: true, hasLeft: true, otherActiveTeams: 3 }),
    ).toBeNull();
  });
});

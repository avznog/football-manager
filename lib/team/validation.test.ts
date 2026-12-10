import { describe, expect, it } from "vitest";

import { CREST_KEEP } from "./crest";
import { ratingCommentsFromForm, updateTeamSchema } from "./validation";

const TEAM = "44444444-4444-4444-8444-444444444444";

describe("ratingCommentsFromForm (decision 248)", () => {
  it("reads a ticked box as on and an unticked one as off", () => {
    expect(ratingCommentsFromForm("1", "on")).toBe(true);
    // An unticked checkbox posts nothing at all; the marker says the form carried one.
    expect(ratingCommentsFromForm("1", null)).toBe(false);
  });

  it("leaves the setting alone for a form that never carried the switch", () => {
    expect(ratingCommentsFromForm(null, null)).toBeUndefined();
  });
});

describe("updateTeamSchema and the comments switch", () => {
  const base = {
    teamId: TEAM,
    name: "Les Orteils",
    primaryColor: "#112233",
    secondaryColor: "#ffffff",
    crest: CREST_KEEP,
  };

  it("carries the switch both ways, and its absence as « leave it »", () => {
    expect(updateTeamSchema.parse({ ...base, ratingCommentsEnabled: true }).ratingCommentsEnabled)
      .toBe(true);
    expect(
      updateTeamSchema.parse({ ...base, ratingCommentsEnabled: false }).ratingCommentsEnabled,
    ).toBe(false);
    expect(updateTeamSchema.parse(base).ratingCommentsEnabled).toBeUndefined();
  });
});

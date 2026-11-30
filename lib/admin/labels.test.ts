import { describe, expect, it } from "vitest";

import { roleLabelFr, teamDeletionWarningFr, teamSummaryFr } from "./labels";

describe("teamDeletionWarningFr", () => {
  it("counts every match, every event and every note, and keeps the accounts apart", () => {
    expect(teamDeletionWarningFr({ members: 9, matches: 12, events: 340, ratings: 610 })).toBe(
      "L’équipe disparaît, et avec elle 12 matchs, 340 événements de déroulé et 610 notes. " +
        "C’est définitif. 9 membres la perdent ; leurs comptes restent.",
    );
  });

  it("says singulars as singulars", () => {
    expect(teamDeletionWarningFr({ members: 1, matches: 1, events: 1, ratings: 0 })).toBe(
      "L’équipe disparaît, et avec elle 1 match et 1 événement de déroulé. C’est définitif. " +
        "1 membre la perd ; son compte reste.",
    );
  });

  it("does not invent a history for a team that has none", () => {
    expect(teamDeletionWarningFr({ members: 0, matches: 0, events: 0, ratings: 0 })).toBe(
      "L’équipe disparaît. Elle n’a encore aucun match. Personne n’en fait partie.",
    );
  });
});

describe("teamSummaryFr", () => {
  it("pluralises both counts", () => {
    expect(teamSummaryFr(0, 0)).toBe("0 membre · 0 match");
    expect(teamSummaryFr(1, 1)).toBe("1 membre · 1 match");
    expect(teamSummaryFr(9, 12)).toBe("9 membres · 12 matchs");
  });
});

describe("roleLabelFr", () => {
  it("spells the two roles", () => {
    expect(roleLabelFr("coach")).toBe("Coach");
    expect(roleLabelFr("player")).toBe("Joueur");
  });
});

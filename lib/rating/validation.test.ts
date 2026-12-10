import { describe, expect, it } from "vitest";

import {
  RATING_COMMENT_MAX,
  ratingCommentSchema,
  ratingScoreSchema,
  readRatingEntries,
  submitRatingsSchema,
} from "./validation";

const HUGO = "11111111-1111-4111-8111-111111111111";
const KARIM = "22222222-2222-4222-8222-222222222222";
const MATCH = "33333333-3333-4333-8333-333333333333";
const TEAM = "44444444-4444-4444-8444-444444444444";

describe("ratingScoreSchema", () => {
  it("accepts the whole range in half-points, as the strings a range input submits", () => {
    for (const value of ["0", "0.5", "5", "7.5", "10"]) {
      expect(ratingScoreSchema.parse(value)).toBe(Number(value));
    }
  });

  it("refuses anything outside the scale the column holds", () => {
    expect(ratingScoreSchema.safeParse("11").success).toBe(false);
    expect(ratingScoreSchema.safeParse("-1").success).toBe(false);
    expect(ratingScoreSchema.safeParse("10.5").success).toBe(false);
    expect(ratingScoreSchema.safeParse("beaucoup").success).toBe(false);
  });

  it("refuses a note off the half-step, and says which step", () => {
    // The slider cannot produce it, so a request carrying it was mangled or forged. The *column*
    // would accept 7.2 since decision 144 — the form is stricter than the table on purpose.
    const result = ratingScoreSchema.safeParse("7.2");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain("demi-points");
  });

  it("tells somebody who typed a French comma to choose a note", () => {
    // Nothing in the app sends « 7,5 » — a range input emits `7.5`. A hand-built request does.
    const result = ratingScoreSchema.safeParse("7,5");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain("Choisis une note");
  });
});

describe("readRatingEntries", () => {
  function formData(fields: Record<string, string>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
  }

  it("reads one entry per slider, half-points included", () => {
    const entries = readRatingEntries(
      formData({
        teamId: TEAM,
        matchId: MATCH,
        [`score:${HUGO}`]: "8",
        [`score:${KARIM}`]: "6.5",
      }).entries(),
    );

    expect(entries).toEqual([
      { ratedMemberId: HUGO, score: "8" },
      { ratedMemberId: KARIM, score: "6.5" },
    ]);
  });

  it("skips a control that submitted nothing rather than reading it as a zero", () => {
    const entries = readRatingEntries(
      formData({ [`score:${HUGO}`]: "8", [`score:${KARIM}`]: "" }).entries(),
    );

    expect(entries).toHaveLength(1);
    expect(entries[0]?.ratedMemberId).toBe(HUGO);
  });

  it("ignores a comment while the team has comments off", () => {
    // Decision 248: off is the default, and a tab opened before the coach switched them off still
    // sends its notes — it loses the words, not the submission.
    const entries = readRatingEntries(
      formData({ [`score:${HUGO}`]: "8", [`comment:${HUGO}`]: "arrêt décisif" }).entries(),
    );
    expect(entries).toEqual([{ ratedMemberId: HUGO, score: "8" }]);
  });

  it("reads a comment beside its score while the team has comments on", () => {
    const entries = readRatingEntries(
      formData({
        [`score:${HUGO}`]: "8",
        [`comment:${HUGO}`]: "arrêt décisif",
        [`score:${KARIM}`]: "6",
        [`comment:${KARIM}`]: "   ",
      }).entries(),
      { comments: true },
    );
    // A blank field is no comment, and is not even handed to the schema.
    expect(entries).toEqual([
      { ratedMemberId: HUGO, score: "8", comment: "arrêt décisif" },
      { ratedMemberId: KARIM, score: "6" },
    ]);
  });

  it("drops a comment that has no note to belong to", () => {
    const entries = readRatingEntries(
      formData({ [`score:${HUGO}`]: "8", [`comment:${KARIM}`]: "bien joué" }).entries(),
      { comments: true },
    );
    expect(entries).toEqual([{ ratedMemberId: HUGO, score: "8" }]);
  });

  it("keeps a bad score so it can be reported rather than silently ignored", () => {
    const entries = readRatingEntries(formData({ [`score:${HUGO}`]: "42" }).entries());
    expect(entries).toEqual([{ ratedMemberId: HUGO, score: "42" }]);
  });

  it("ignores fields that are not a score", () => {
    expect(
      readRatingEntries(formData({ teamId: TEAM, matchId: MATCH, "score:": "8" }).entries()),
    ).toEqual([]);
  });
});

describe("ratingCommentSchema", () => {
  it("trims a comment, and reads a blank one as none", () => {
    expect(ratingCommentSchema.parse("  bon match  ")).toBe("bon match");
    expect(ratingCommentSchema.parse("   ")).toBeUndefined();
  });

  it(`accepts ${RATING_COMMENT_MAX} characters and refuses one more, in French`, () => {
    expect(ratingCommentSchema.safeParse("a".repeat(RATING_COMMENT_MAX)).success).toBe(true);
    // Trailing spaces do not count against him: they are trimmed first.
    expect(ratingCommentSchema.safeParse(`${"a".repeat(RATING_COMMENT_MAX)}  `).success).toBe(true);

    const result = ratingCommentSchema.safeParse("a".repeat(RATING_COMMENT_MAX + 1));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("Un commentaire fait au plus 280 caractères.");
    }
  });
});

describe("submitRatingsSchema", () => {
  it("carries an optional comment through", () => {
    const parsed = submitRatingsSchema.safeParse({
      teamId: TEAM,
      matchId: MATCH,
      entries: [
        { ratedMemberId: HUGO, score: "8", comment: " partout sur le terrain " },
        { ratedMemberId: KARIM, score: "6" },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.entries[0]?.comment).toBe("partout sur le terrain");
      expect(parsed.data.entries[1]?.comment).toBeUndefined();
    }
  });


  it("accepts a well-formed submission", () => {
    const parsed = submitRatingsSchema.safeParse({
      teamId: TEAM,
      matchId: MATCH,
      entries: [{ ratedMemberId: HUGO, score: "8.5" }],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.entries[0]).toEqual({ ratedMemberId: HUGO, score: 8.5 });
    }
  });

  it("refuses a submission with nothing in it", () => {
    const parsed = submitRatingsSchema.safeParse({ teamId: TEAM, matchId: MATCH, entries: [] });
    expect(parsed.success).toBe(false);
  });

  it("refuses an id that is not a membership id", () => {
    const parsed = submitRatingsSchema.safeParse({
      teamId: TEAM,
      matchId: MATCH,
      entries: [{ ratedMemberId: "hugo", score: "8" }],
    });
    expect(parsed.success).toBe(false);
  });

  it("refuses a match or team that is not a uuid", () => {
    expect(
      submitRatingsSchema.safeParse({
        teamId: "mine",
        matchId: MATCH,
        entries: [{ ratedMemberId: HUGO, score: "8" }],
      }).success,
    ).toBe(false);
  });

  // `submitRatings` shows the player the first issue's message, because the Zod paths
  // (`entries.3.score`) match no field in the form and so cannot be rendered next to one. Every
  // message therefore has to be French — a stray Zod default would read "Invalid UUID" on screen.
  it("never reports a problem in English", () => {
    const parsed = submitRatingsSchema.safeParse({
      teamId: "mine",
      matchId: "ours",
      entries: [
        { ratedMemberId: "hugo", score: "8" },
        { ratedMemberId: HUGO, score: "42" },
        { ratedMemberId: KARIM, score: "7.2" },
        { ratedMemberId: KARIM, score: "7", comment: "a".repeat(RATING_COMMENT_MAX + 1) },
      ],
    });

    expect(parsed.success).toBe(false);
    const messages = parsed.error?.issues.map((issue) => issue.message) ?? [];
    expect(messages.length).toBeGreaterThan(0);
    // A whitelist rather than a regexp: "invalide" contains "invalid", so any test for English
    // words would either miss real leaks or fail on correct French.
    const authored = [
      "Ce formulaire est invalide, recharge la page.",
      "Choisis une note de 0 à 10.",
      "Une note va de 0 à 10.",
      "Une note va par demi-points : 7 ou 7,5, pas 7,2.",
      "Mets au moins une note avant d’enregistrer.",
      "Trop de notes dans ce formulaire.",
      "Un commentaire fait au plus 280 caractères.",
    ];
    expect([...new Set(messages)].filter((message) => !authored.includes(message))).toEqual([]);
  });
});

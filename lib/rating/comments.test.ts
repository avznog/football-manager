import { describe, expect, it } from "vitest";

import { commentsOf } from "./comments";

const names: Record<string, string> = { a: "Alice", b: "Bruno", c: "Chloé" };
const nameOf = (id: string) => names[id] ?? "?";

describe("the comments the team reads (decision 249)", () => {
  const rows = [
    { raterMemberId: "c", ratedMemberId: "b", comment: "Énorme match", score: 9 },
    { raterMemberId: "a", ratedMemberId: "b", comment: "Solide", score: 7 },
    { raterMemberId: "b", ratedMemberId: "a", comment: "  ", score: 6 },
    { raterMemberId: "c", ratedMemberId: "a", comment: null, score: 5 },
    { raterMemberId: "b", ratedMemberId: "c", comment: "Bien placée", score: 8 },
  ];

  it("names who wrote each one and about whom, in the players' order, then by author", () => {
    expect(commentsOf(rows, ["c", "b", "a"], nameOf)).toEqual([
      { aboutMemberId: "c", aboutName: "Chloé", byName: "Bruno", text: "Bien placée" },
      { aboutMemberId: "b", aboutName: "Bruno", byName: "Alice", text: "Solide" },
      { aboutMemberId: "b", aboutName: "Bruno", byName: "Chloé", text: "Énorme match" },
    ]);
  });

  it("never carries a score, and drops blank comments", () => {
    for (const comment of commentsOf(rows, ["a", "b", "c"], nameOf)) {
      expect(Object.keys(comment).sort()).toEqual(["aboutMemberId", "aboutName", "byName", "text"]);
    }
    expect(commentsOf(rows, [], nameOf)).toHaveLength(3);
  });
});

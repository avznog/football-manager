import { describe, expect, it } from "vitest";

import { competitionRanks } from "./ranks";

describe("competitionRanks", () => {
  it("gives equal figures one rank and skips the next", () => {
    expect(competitionRanks(["5 buts", "3 buts", "2 buts", "1 but", "1 but"])).toEqual([1, 2, 3, 4, 4]);
    expect(competitionRanks(["8,0", "8,0", "8,0", "7,5"])).toEqual([1, 1, 1, 4]);
  });

  it("is the position when nothing ties", () => {
    expect(competitionRanks(["3", "2", "1"])).toEqual([1, 2, 3]);
  });

  it("handles an empty list", () => {
    expect(competitionRanks([])).toEqual([]);
  });
});

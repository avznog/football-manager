import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { bracketColumns, stageOf, tieOrder, tieWinner } from "./bracket";
import { parseCalendarPage, parseDepartmentalCupIndex, parseRegionalCupIndex } from "./parse";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("a cup's stages", () => {
  it("reads the stage of a label, whatever its spelling", () => {
    expect(stageOf("32e DE FINALE - BRONZE")).toEqual({ size: 32, label: "32es de finale" });
    expect(stageOf("COUPE 75 - Conso 16es de finale")).toEqual({ size: 16, label: "16es de finale" });
    expect(stageOf("COUPE 75 - Conso cadrage")?.label).toBe("Tour de cadrage");
    expect(stageOf("QUARTS DE FINALE - OR")?.size).toBe(4);
    expect(stageOf("DEMI-FINALES - OR")?.size).toBe(2);
    expect(stageOf("FINALE - OR")?.size).toBe(1);
  });

  it("gives the Bronze its drawn 32es, then the stages to come, down to the final", () => {
    const columns = bracketColumns(parseRegionalCupIndex(fixture("cup-index-regional.html")), "coupe-bronze");
    expect(columns.map((column) => [column.label, column.groupId])).toEqual([
      ["32es de finale", 7945],
      ["16es de finale", null],
      ["8es de finale", null],
      ["Quarts de finale", null],
      ["Demi-finales", null],
      ["Finale", null],
    ]);
  });

  it("keeps a departmental cup and its consolation apart, the cadrage first", () => {
    const links = parseDepartmentalCupIndex(fixture("cup-index-departmental.html"));
    expect(bracketColumns(links, "dep-coupe-75").map((column) => column.groupId).slice(0, 1)).toEqual([7962]);
    const conso = bracketColumns(links, "dep-coupe-75-conso");
    expect(conso.slice(0, 2).map((column) => [column.label, column.groupId])).toEqual([
      ["Tour de cadrage", 7960],
      ["16es de finale", 7963],
    ]);
    expect(bracketColumns(links, "coupe-or")).toEqual([]);
  });

  it("orders a stage's ties by their number, and says who went through", () => {
    const ties = parseCalendarPage(fixture("cup-g7945.html")).matches.sort((a, b) => tieOrder(a) - tieOrder(b));
    expect(ties).toHaveLength(32);
    expect(ties[0]!.tieNumber).toBe("n° 1");
    expect(tieWinner(ties[0]!)).toBeNull();
    const played = (home: number, away: number, homeMark: "F" | "P" | null = null, awayMark: "F" | "P" | null = null) => ({
      ...ties[0]!,
      result: { kind: "played" as const, home, away, homeMark, awayMark, raw: "" },
    });
    expect(tieWinner(played(3, 1))).toBe("home");
    expect(tieWinner(played(0, 3, "F"))).toBe("away");
    expect(tieWinner(played(2, 2))).toBeNull();
  });
});

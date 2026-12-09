import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { competitionKeyOf, competitionLabelFr, sortCompetitionKeys, teamCompetitionStats } from "./competitions";
import { normalizeTeamName } from "./normalize";
import { parseCalendarPage } from "./parse";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("competitionKeyOf", () => {
  it("folds the FSGT's headings into one key per competition", () => {
    expect(competitionKeyOf("CHAMPIONNAT - JOURNEE N°3")).toBe("championnat");
    expect(competitionKeyOf("COUPE ILE DE FRANCE - CHALLENGE AUTOMNE - T2")).toBe("challenge");
    expect(competitionKeyOf("COUPE ILE DE FRANCE - 32e DE FINALE - BRONZE")).toBe("coupe-bronze");
    expect(competitionKeyOf("COUPE ILE DE FRANCE - 16e DE FINALE - OR")).toBe("coupe-or");
    // One chip for every round of a departmental cup, and one for its consolation bracket.
    expect(competitionKeyOf("COUPE DEPARTEMENTALE - COUPE 75 - 16es DE FINALE")).toBe("dep-coupe-75");
    expect(competitionKeyOf("COUPE DEPARTEMENTALE - COUPE 75 - CONSO 16es DE FINALE")).toBe("dep-coupe-75-conso");
    expect(competitionKeyOf("COUPE DEPARTEMENTALE - COUPE 75 - CONSO CADRAGE")).toBe("dep-coupe-75-conso");
    expect(competitionLabelFr("dep-coupe-75-conso", "COUPE DEPARTEMENTALE - COUPE 75 - CONSO CADRAGE")).toBe("Coupe 75 · consolante");
  });

  it("labels and orders them: Championnat, Challenge, then the cups from Or to Bronze", () => {
    expect(competitionLabelFr("coupe-bronze")).toBe("Coupe IDF Bronze");
    expect(sortCompetitionKeys(["coupe-bronze", "challenge", "championnat", "coupe-or"])).toEqual([
      "championnat",
      "challenge",
      "coupe-or",
      "coupe-bronze",
    ]);
  });
});

describe("teamCompetitionStats", () => {
  const ours = parseCalendarPage(fixture("team-e14933.html")).matches;
  const us = normalizeTeamName("Les 7 orteils de la main");

  it("counts our league matches as the FSGT table does (7 played, 3 won, 2 drawn, 2 lost, 26–24)", () => {
    expect(teamCompetitionStats(ours, us, "championnat", normalizeTeamName)).toMatchObject({
      played: 7,
      won: 3,
      drawn: 2,
      lost: 2,
      goalsFor: 26,
      goalsAgainst: 24,
      penalties: 0,
    });
  });

  it("gives the « 0P - 0P » tie no result, and lists the form newest first", () => {
    const challenge = teamCompetitionStats(ours, us, "challenge", normalizeTeamName);
    expect(challenge).toMatchObject({ played: 4, won: 2, lost: 1, drawn: 0, penalties: 1 });
    expect(challenge.form).toEqual(["V", "V", "D"]);
  });
});

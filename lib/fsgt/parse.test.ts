/**
 * The FSGT parsers against pages saved from footfsgtidf.org on 2026-12-09 (`__fixtures__/`, trimmed of
 * the site-wide menu). The figures asserted are the ones the site printed that morning, read by eye
 * first: if the FSGT changes its layout these fail, which is the point.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { normalizeTeamName } from "./normalize";
import {
  parseArchiveIndex,
  parseCalendarPage,
  parseChallengeRank,
  parseScore,
  seasonOf,
} from "./parse";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("parseScore", () => {
  it("reads a played score", () => {
    expect(parseScore("9 - 3")).toEqual({
      kind: "played",
      home: 9,
      away: 3,
      homeMark: null,
      awayMark: null,
      raw: "9 - 3",
    });
  });

  it("keeps the forfeit and penalty marks", () => {
    expect(parseScore("5 - 0F")).toMatchObject({ home: 5, away: 0, awayMark: "F" });
    expect(parseScore("4P - 3")).toMatchObject({ home: 4, homeMark: "P", away: 3 });
    expect(parseScore("0P - 0P")).toMatchObject({ homeMark: "P", awayMark: "P" });
  });

  it("reads a ground and time as not yet played, and a bye as a bye", () => {
    expect(parseScore("Choisy n°23 A - 19h45")).toEqual({ kind: "scheduled", venue: "Choisy n°23 A - 19h45" });
    expect(parseScore("EXEMPT")).toEqual({ kind: "exempt" });
    expect(parseScore("")).toEqual({ kind: "scheduled", venue: null });
  });
});

describe("our team's page (e=14933)", () => {
  const page = parseCalendarPage(fixture("team-e14933.html"));

  it("is ours, with every match of the season: 4 + 1 cup ties and 18 rounds", () => {
    expect(page.title).toBe("LES 7 ORTEILS DE LA MAIN");
    expect(page.matches).toHaveLength(23);
    expect(page.standings).toBeNull();
  });

  it("reads each match with its competition, date, teams and ids, and result", () => {
    expect(page.matches[0]).toEqual({
      competition: "COUPE ILE DE FRANCE - CHALLENGE AUTOMNE - T1",
      tieNumber: null,
      date: "2026-09-22",
      home: { name: "GALACTICOS DE BALARD", fsgtId: 11684 },
      away: { name: "LES 7 ORTEILS DE LA MAIN", fsgtId: 14933 },
      result: { kind: "played", home: 9, away: 3, homeMark: null, awayMark: null, raw: "9 - 3" },
    });
    const bronze = page.matches.find((match) => match.competition.includes("BRONZE"));
    expect(bronze).toMatchObject({
      date: "2027-01-05",
      away: { name: "LE CERCLE DES DRIBBLEURS DISPARUS" },
      result: { kind: "scheduled", venue: "Choisy n°21 A - 21h05" },
    });
  });
});

describe("our league's page (g=7870)", () => {
  const page = parseCalendarPage(fixture("group-g7870.html"));

  it("holds the 18 rounds of 5 matches", () => {
    expect(page.title).toBe("FOOT A 7 - MARDI - Groupe B");
    expect(page.matches).toHaveLength(90);
    expect(seasonOf(page.matches)).toBe("2026/27");
  });

  it("reads the FSGT's own table, never recomputed", () => {
    expect(page.standings).toHaveLength(10);
    expect(page.standings![0]).toMatchObject({
      rank: 1,
      team: "MINCHESTER PARIS",
      points: 21,
      played: 8,
      won: 6,
      drawn: 1,
      lost: 1,
      goalsFor: 51,
      goalsAgainst: 20,
      diff: "+31",
    });
    expect(page.standings![3]).toMatchObject({ rank: 4, team: "LES 7 ORTEILS DE LA MAIN", points: 15 });
    expect(page.standings![0]!.columns.map((column) => column.label)).toEqual([
      "PTS", "J", "G", "N", "P", "F", "Pe", "But+", "But-", "Diff", "B/P", "AG", "UA",
    ]);
  });
});

describe("a cup draw (g=7945, 32e de finale Bronze)", () => {
  it("reads the tie numbers", () => {
    const page = parseCalendarPage(fixture("cup-g7945.html"));
    expect(page.matches).toHaveLength(32);
    const ours = page.matches.find((match) => match.home.fsgtId === 14933 || match.away.fsgtId === 14933);
    expect(ours?.tieNumber).toBe("n° 31");
  });
});

describe("the Challenge d'Automne's IDF ranking", () => {
  it("finds us by name, with the cup our rank qualifies for", () => {
    expect(parseChallengeRank(fixture("challenge-ranking.html"), "Les 7 orteils de la main", normalizeTeamName)).toEqual({
      rank: 159,
      cup: "BRONZE",
      validatedOn: "09/12/2026 à 09h",
    });
    expect(parseChallengeRank(fixture("challenge-ranking.html"), "Nobody FC", normalizeTeamName)).toBeNull();
  });
});

describe("the archives", () => {
  it("lists one season's 7-a-side groups with the day they are under", () => {
    const groups = parseArchiveIndex(fixture("archive-index-s21.html"));
    expect(groups.length).toBeGreaterThan(300);
    expect(groups[0]).toEqual({ id: 7274, label: "Lundi soir · + 30 ans - Groupe 1" });
  });

  it("reads an archived group: bare names, its season, and its whole final table", () => {
    const page = parseCalendarPage(fixture("archive-group-g7288.html"));
    expect(page.title).toBe("FOOT A 7 - LUNDI - Groupe A1");
    expect(seasonOf(page.matches)).toBe("2025/26");
    expect(page.matches[0]).toMatchObject({
      date: "2025-10-20",
      home: { name: "ARENA D2 SPORT", fsgtId: null },
      result: { home: 9, away: 0 },
    });
    expect(page.standings).toHaveLength(7);
    expect(page.standings![0]).toMatchObject({ team: "FC CACHACA B", points: 31 });
  });
});

describe("normalizeTeamName", () => {
  it("meets the app's spelling and the FSGT's", () => {
    expect(normalizeTeamName("Coptic Team C")).toBe(normalizeTeamName("COPTIC TEAM C"));
    expect(normalizeTeamName("Étoile  du Parc")).toBe("ETOILE DU PARC");
    expect(normalizeTeamName("Les 7 orteils de la main")).toBe("LES 7 ORTEILS DE LA MAIN");
    expect(normalizeTeamName("FC Copains-du-Dimanche")).toBe("FC COPAINS DU DIMANCHE");
  });
});

describe("the French labels", async () => {
  const { fsgtDayFr, fsgtResultFr, fsgtRoundFr, fsgtOutcomeFor } = await import("./labels");
  it("says a day, a result and a round as the screens print them", () => {
    expect(fsgtDayFr("2026-10-20")).toBe("20/10/2026");
    expect(fsgtResultFr(parseScore("5 - 0F"))).toBe("5 – 0 (forfait)");
    expect(fsgtResultFr(parseScore("0P - 0P"))).toBe("0 – 0 (pénalité)");
    expect(fsgtResultFr(parseScore("Choisy n°3 B - 21h05"))).toBe("Choisy n°3 B - 21h05");
    expect(fsgtRoundFr("CHAMPIONNAT - JOURNEE N°3")).toBe("Journée 3");
    expect(fsgtRoundFr("COUPE ILE DE FRANCE - CHALLENGE AUTOMNE - T1")).toBe("Coupe Île-de-France · Challenge d’automne · T1");
    expect(fsgtRoundFr("COUPE ILE DE FRANCE - 32e DE FINALE - BRONZE")).toBe("Coupe Île-de-France · 32e de finale · Bronze");
  });

  it("reads a result from one team's side", () => {
    const page = parseCalendarPage(fixture("group-g7870.html"));
    const ours = normalizeTeamName("Les 7 orteils de la main");
    const first = page.matches.find((match) => match.competition.endsWith("N°1") && fsgtOutcomeFor(match, ours, normalizeTeamName));
    expect(fsgtOutcomeFor(first!, ours, normalizeTeamName)).toBe("V"); // 5 – 4 against Coptic Team C
    const penalty = page.matches.find((match) => match.result.kind === "played" && match.result.homeMark === "P")!;
    expect(fsgtOutcomeFor(penalty, normalizeTeamName(penalty.home.name), normalizeTeamName)).toBeNull();
  });
});

describe("the archive's seasons", async () => {
  const { parseArchiveSeasons } = await import("./parse");
  it("lists them with the FSGT's ids, 2020/21 absent", () => {
    const seasons = parseArchiveSeasons(fixture("archive-home.html"));
    expect(seasons[0]).toEqual({ id: 2, label: "2006/07" });
    expect(seasons.at(-1)).toEqual({ id: 21, label: "2025/26" });
    expect(seasons).toHaveLength(19);
    expect(seasons.some((season) => season.label === "2020/21")).toBe(false);
  });
});

describe("fsgtIdFromLink", async () => {
  const { fsgtIdFromLink } = await import("./urls");
  it("takes the id from a pasted FSGT link, the old address and a bare number", () => {
    expect(fsgtIdFromLink("https://www.footfsgtidf.org/calendriers.php?e=14933", "e")).toBe(14933);
    expect(fsgtIdFromLink(" http://www.footidf.fr/calendriers.php?e=14933 ", "e")).toBe(14933);
    expect(fsgtIdFromLink("https://www.footfsgtidf.org/calendriers.php?g=7870#bas", "g")).toBe(7870);
    expect(fsgtIdFromLink("7870", "g")).toBe(7870);
  });

  it("refuses another site, the other key, and nonsense", () => {
    expect(fsgtIdFromLink("https://evil.example/calendriers.php?e=1", "e")).toBeNull();
    expect(fsgtIdFromLink("https://www.footfsgtidf.org/calendriers.php?g=7870", "e")).toBeNull();
    expect(fsgtIdFromLink("pas un lien", "e")).toBeNull();
  });
});

describe("the cups' indexes", async () => {
  const { parseRegionalCupIndex, parseDepartmentalCupIndex } = await import("./parse");
  it("finds the regional cup's knockout stages", () => {
    expect(parseRegionalCupIndex(fixture("cup-index-regional.html"))).toEqual([
      { label: "32e DE FINALE - BRONZE", groupId: 7945, committee: null },
      { label: "32e DE FINALE - ARGENT", groupId: 7944, committee: null },
      { label: "32e DE FINALE - OR", groupId: 7943, committee: null },
    ]);
  });

  it("finds a committee's departmental cup stages", () => {
    const stages = parseDepartmentalCupIndex(fixture("cup-index-departmental.html"));
    expect(stages).toContainEqual({ label: "COUPE 75 - 16es de finale", groupId: 7962, committee: "FSGT 75" });
    expect(stages).toContainEqual({ label: "COUPE 75 - Conso 16es de finale", groupId: 7963, committee: "FSGT 75" });
  });
});

/**
 * The FSGT competitions of a season, and one team's figures in each (backlog 7, decision 246). Pure.
 *
 * The FSGT gives each match a heading, not a competition: « CHAMPIONNAT - JOURNEE N°3 », « COUPE ILE
 * DE FRANCE - CHALLENGE AUTOMNE - T2 », « COUPE ILE DE FRANCE - 32e DE FINALE - BRONZE ». The « FSGT »
 * tab filters by competition, one chip each as the owner asked (« Championnat · each cup separately »),
 * so the headings are folded into keys here:
 *
 * - `championnat` — every « CHAMPIONNAT » heading;
 * - `challenge` — the Challenge d'Automne's qualifying rounds;
 * - `coupe-or`, `coupe-argent`, `coupe-bronze` — the knockout's three cups, whatever the round;
 * - anything else keeps a slug of its heading without the round, so an unforeseen cup still gets a
 *   chip of its own rather than being lost.
 */

import type { FsgtMatch } from "./parse";

export type CompetitionKey = string;

const ROUND = /\s*-\s*(T\d+|JOURNEE N°\s*\d+|\d+e? DE FINALE|1\/\d+ DE FINALE|HUITIEMES?|QUARTS?|DEMI[- ]FINALES?|FINALE|CADRAGES?|BARRAGES?)\b/gi;

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function competitionKeyOf(heading: string): CompetitionKey {
  const upper = heading.toUpperCase();
  if (upper.startsWith("CHAMPIONNAT")) return "championnat";
  if (upper.includes("CHALLENGE AUTOMNE")) return "challenge";
  const level = /\b(OR|ARGENT|BRONZE)\s*$/.exec(upper);
  if (level && upper.includes("COUPE")) return `coupe-${level[1]!.toLowerCase()}`;
  // « COUPE DEPARTEMENTALE - COUPE 75 - 16es DE FINALE » and its « CONSO … » rounds: the cup is the
  // middle part, and the consolation bracket is a competition of its own. Every round of either is one
  // chip — the first live run showed three chips for one cup.
  if (upper.startsWith("COUPE DEPARTEMENTALE")) {
    const key = departmentalKeyOf(upper.replace(/^COUPE DEPARTEMENTALE\s+-\s+/, ""));
    if (key) return key;
  }
  return upper
    .replace(ROUND, "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * « COUPE 75 - Conso 16es DE FINALE » → `dep-coupe-75-conso`: the cup is the first part, and its
 * consolation bracket a competition of its own. Shared with the departmental index's stage labels.
 */
export function departmentalKeyOf(label: string): CompetitionKey | null {
  const parts = label.toUpperCase().split(/\s+-\s+/);
  if (!parts[0] || parts.length < 2) return null;
  const conso = parts.slice(1).some((part) => /\bCONSO/.test(part));
  return `dep-${slug(parts[0])}${conso ? "-conso" : ""}`;
}

const LABELS: Record<string, string> = {
  championnat: "Championnat",
  challenge: "Challenge d’automne",
  "coupe-or": "Coupe IDF Or",
  "coupe-argent": "Coupe IDF Argent",
  "coupe-bronze": "Coupe IDF Bronze",
};

/** The chip's label; an unforeseen cup gets its own heading back, in sentence case. */
export function competitionLabelFr(key: CompetitionKey, sampleHeading?: string): string {
  if (LABELS[key]) return LABELS[key]!;
  if (key.startsWith("dep-") && sampleHeading) {
    const cup = sampleHeading.split(/\s+-\s+/)[1] ?? "";
    const name = cup.toLocaleLowerCase("fr-FR").replace(/^\w/, (letter) => letter.toLocaleUpperCase("fr-FR"));
    return key.endsWith("-conso") ? `${name} · consolante` : name;
  }
  const base = (sampleHeading ?? key).replace(ROUND, "").toLocaleLowerCase("fr-FR").trim();
  return base.replace(/^\w/, (letter) => letter.toLocaleUpperCase("fr-FR"));
}

/** Championnat first, then the Challenge, then the cups from Or to Bronze, then anything else. */
const ORDER = ["championnat", "challenge", "coupe-or", "coupe-argent", "coupe-bronze"];
// Departmental cups after the Coupe IDF, in name order (the consolation right after its cup).
export function sortCompetitionKeys(keys: Iterable<CompetitionKey>): CompetitionKey[] {
  const rank = (key: string) => (ORDER.includes(key) ? ORDER.indexOf(key) : ORDER.length);
  return [...new Set(keys)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** A knockout, where a lost tie ends the run: the Coupe IDF's levels and the departmental cups. */
export const isKnockout = (key: CompetitionKey) => key.startsWith("coupe-") || key.startsWith("dep-");

export type TeamCompetitionStats = {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  /** Matches marked « P », counted in `played` and the goals but given no result (decision 245). */
  penalties: number;
  /** The last five results, newest first. */
  form: ("V" | "N" | "D")[];
};

/** One team's figures over its matches of one competition, played ones only. */
export function teamCompetitionStats(
  matches: readonly FsgtMatch[],
  teamNorm: string,
  key: CompetitionKey,
  normalize: (name: string) => string,
): TeamCompetitionStats {
  const stats: TeamCompetitionStats = {
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    penalties: 0,
    form: [],
  };
  const played = matches
    .filter((match) => competitionKeyOf(match.competition) === key && match.result.kind === "played")
    .filter((match) => normalize(match.home.name) === teamNorm || normalize(match.away.name) === teamNorm)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const match of played) {
    if (match.result.kind !== "played") continue;
    const isHome = normalize(match.home.name) === teamNorm;
    const own = isHome ? match.result.home : match.result.away;
    const other = isHome ? match.result.away : match.result.home;
    stats.played++;
    stats.goalsFor += own;
    stats.goalsAgainst += other;
    if (match.result.homeMark === "P" || match.result.awayMark === "P") {
      stats.penalties++;
      continue;
    }
    const outcome = own > other ? "V" : own < other ? "D" : "N";
    if (outcome === "V") stats.won++;
    else if (outcome === "D") stats.lost++;
    else stats.drawn++;
    if (stats.form.length < 5) stats.form.push(outcome);
  }
  return stats;
}

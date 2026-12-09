/**
 * The French of the « Championnat » screens (decision 245). Pure.
 */

import type { FsgtMatch, FsgtResult } from "./parse";

/** `2026-10-20` → « 20/10/2026 ». The FSGT gives days, not instants: no time zone to convert. */
export function fsgtDayFr(isoDay: string): string {
  return `${isoDay.slice(8, 10)}/${isoDay.slice(5, 7)}/${isoDay.slice(0, 4)}`;
}

/** « 5 – 0 (forfait) », « 4 – 3 (pénalité) », or the ground and time, or « Exempt ». */
export function fsgtResultFr(result: FsgtResult): string {
  if (result.kind === "exempt") return "Exempt";
  if (result.kind === "scheduled") return result.venue ?? "À venir";
  const marks = [
    result.homeMark === "F" || result.awayMark === "F" ? "forfait" : null,
    result.homeMark === "P" || result.awayMark === "P" ? "pénalité" : null,
  ].filter(Boolean);
  return `${result.home} – ${result.away}${marks.length > 0 ? ` (${marks.join(", ")})` : ""}`;
}

/** V, N or D for the team named `norm`, from a played match; null otherwise. */
export function fsgtOutcomeFor(
  match: FsgtMatch,
  norm: string,
  normalize: (name: string) => string,
): "V" | "N" | "D" | null {
  if (match.result.kind !== "played") return null;
  // A « P » is a penalty the FSGT does not explain on the line (« 0P - 0P »): no letter is better than
  // a guessed one. A forfeit (« 5 - 0F ») is read by its score, which is what the FSGT records.
  if (match.result.homeMark === "P" || match.result.awayMark === "P") return null;
  const isHome = normalize(match.home.name) === norm;
  if (!isHome && normalize(match.away.name) !== norm) return null;
  const own = isHome ? match.result.home : match.result.away;
  const other = isHome ? match.result.away : match.result.home;
  return own > other ? "V" : own < other ? "D" : "N";
}

/** « Mis à jour le 09/12/2026 à 10:14 », in Paris time. */
export function fsgtFetchedFr(iso: string): string {
  const when = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return `Mis à jour le ${when.replace(" ", " à ")}`;
}

/** The FSGT writes « CHAMPIONNAT - JOURNEE N°3 »; the screen says « Journée 3 ». */
export function fsgtRoundFr(competition: string): string {
  const round = /JOURNEE N°\s*(\d+)/i.exec(competition);
  if (round) return `Journée ${round[1]}`;
  return competition
    .toLocaleLowerCase("fr-FR")
    .replace(/^coupe ile de france/, "Coupe Île-de-France")
    .replace(/challenge automne/, "Challenge d’automne")
    .replace(/(^|\s)-\s/g, " · ")
    .replace(/\bt(\d+)\b/g, "T$1")
    .replace(/\b(or|argent|bronze)\b/g, (word) => word[0]!.toUpperCase() + word.slice(1))
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("fr-FR"));
}

/** « 1er », « 2e », « 159e » — a rank as French writes it. */
export function rankFr(rank: number): string {
  return rank === 1 ? "1er" : `${rank}e`;
}

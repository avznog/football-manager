/**
 * The French the super admin's area says (decision 235). Pure, so Vitest reads it — nothing under
 * `app/` is collected.
 */

import { pluralize } from "@/lib/calendar/labels";

/** What a team deletion takes with it, counted (`getTeamDeletionHolds`). */
export type TeamDeletionHolds = {
  /** Active members: the accounts that lose this team. The accounts themselves stay. */
  members: number;
  /** Every match of the team, whatever its status. */
  matches: number;
  /** Rows in `match_events` across those matches: every déroulé, voided events included. */
  events: number;
  /** Rows in `ratings` across those matches: every individual note. */
  ratings: number;
};

/** « a », « a et b », « a, b et c ». */
function enumerateFr(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]}`;
}

/**
 * The confirmation's sentence, after `matchDeletionWarningFr` (decision 191): a quantity is what
 * makes somebody stop, a category is not. The déroulé first, because it is the one thing nobody can
 * enter again.
 */
export function teamDeletionWarningFr(holds: TeamDeletionHolds): string {
  const parts: string[] = [];
  if (holds.matches > 0) parts.push(pluralize(holds.matches, "match", "matchs"));
  if (holds.events > 0) parts.push(`${pluralize(holds.events, "événement")} de déroulé`);
  if (holds.ratings > 0) parts.push(pluralize(holds.ratings, "note"));

  const goes =
    parts.length === 0
      ? "L’équipe disparaît. Elle n’a encore aucun match."
      : `L’équipe disparaît, et avec elle ${enumerateFr(parts)}. C’est définitif.`;

  // The accounts are kept — they may belong to another team — so they are said apart, and not as
  // something that goes.
  const members =
    holds.members === 0
      ? "Personne n’en fait partie."
      : `${pluralize(holds.members, "membre")} ${holds.members > 1 ? "la perdent" : "la perd"} ; ${
          holds.members > 1 ? "leurs comptes restent" : "son compte reste"
        }.`;

  return `${goes} ${members}`;
}

/** « 3 membres · 12 matchs », the second line of a team in the list. */
export function teamSummaryFr(members: number, matches: number): string {
  return `${pluralize(members, "membre")} · ${pluralize(matches, "match", "matchs")}`;
}

/** The role, as the team page spells it. */
export function roleLabelFr(role: "coach" | "player"): string {
  return role === "coach" ? "Coach" : "Joueur";
}

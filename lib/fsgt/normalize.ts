/**
 * The one rule for « is this the same team? » across the FSGT's pages, its archives and the app's own
 * `matches.opponent_name` (decision 245).
 *
 * The FSGT writes every name in capitals (« COPTIC TEAM C »), the app keeps what the coach typed
 * (« Coptic Team C »), and the archives of past seasons give no stable id — a team that re-registers
 * gets a new one — so the owner's rule is « if the ids do not match, get the team by the name ». That
 * matching is only as good as this function: upper case, accents removed, every run of punctuation or
 * space collapsed to one space. « F.C. Copains-du-Dimanche » and « FC COPAINS DU DIMANCHE » do not
 * meet (the dots make « F C »), and that is the honest limit of matching by name: the pages that use
 * it say so.
 *
 * Pure, no imports.
 */
export function normalizeTeamName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

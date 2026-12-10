/**
 * The comments of a match's notes, as the team reads them once the means are out (decision 249): who
 * wrote each one and about whom, **never its score** — the note itself stays the coach's (decision
 * 137). Pure, so the rule « no score leaves here » is tested rather than trusted.
 */

export type RatingComment = {
  aboutMemberId: string;
  aboutName: string;
  byName: string;
  text: string;
};

/** In the order of the players they are about (the results' order), then by author. Blank ones dropped. */
export function commentsOf(
  rows: readonly { raterMemberId: string; ratedMemberId: string; comment: string | null }[],
  playerOrder: readonly string[],
  nameOf: (memberId: string) => string,
): RatingComment[] {
  const order = new Map(playerOrder.map((memberId, index) => [memberId, index]));
  const rank = (memberId: string) => order.get(memberId) ?? Number.MAX_SAFE_INTEGER;
  return rows
    .filter((row): row is typeof row & { comment: string } => row.comment !== null && row.comment.trim() !== "")
    .map((row) => ({
      aboutMemberId: row.ratedMemberId,
      aboutName: nameOf(row.ratedMemberId),
      byName: nameOf(row.raterMemberId),
      text: row.comment,
    }))
    .sort((a, b) => rank(a.aboutMemberId) - rank(b.aboutMemberId) || a.byName.localeCompare(b.byName, "fr"));
}

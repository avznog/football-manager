/**
 * Ranks for a leaderboard already sorted best first: equal figures share a rank and the next one skips
 * — 1, 2, 2, 4 — the way a league table reads. `/stats` printed the row's position instead, so two
 * players on one goal each were « 4 » and « 5 », an order the data does not have.
 *
 * Equality is on the **printed figure**: what the reader compares is what he is shown, and two rates
 * that round to « 1 but toutes les 40′ » are a tie on the page whatever their decimals.
 */
export function competitionRanks(figures: readonly string[]): number[] {
  const ranks: number[] = [];
  figures.forEach((figure, index) => {
    ranks.push(index > 0 && figure === figures[index - 1] ? ranks[index - 1]! : index + 1);
  });
  return ranks;
}

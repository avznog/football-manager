import "server-only";

/**
 * Repairs a match whose log is over but whose `status` still says `live` — the freeze never ran
 * (the request that carried the final whistle died after writing the event). Game mode always did
 * this on open (decision 113); the match page and the calendar now do too, so nobody has to open
 * game mode for « Voir le résumé » to appear. Cheap by construction: callers ask only about matches
 * whose status is `live`, which is at most the one being played.
 */

import { finalizeMatchById } from "./finalize";
import { hasFinalWhistle } from "./queries";

/** True when it repaired the match (the caller then re-reads it). */
export async function healFinishedMatch(teamId: string, matchId: string): Promise<boolean> {
  if (!(await hasFinalWhistle(matchId))) return false;
  await finalizeMatchById(teamId, matchId);
  return true;
}

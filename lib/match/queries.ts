import "server-only";

/**
 * Reads about matches. Queries live apart from actions so a Server Component never imports a
 * `"use server"` module just to render a list (`CLAUDE.md`).
 *
 * Everything returned is plain and serialisable: instants leave as ISO strings, counts as
 * numbers. No Drizzle row with a live `Date` on it crosses the RSC boundary.
 */

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db/client";
import { competitions, matchEvents, matches } from "@/db/schema";
import type { EntryMode, MatchStatus } from "@/db/schema";
import type { MatchDeletionHolds } from "@/lib/calendar/deletion";

export type MatchRow = {
  id: string;
  teamId: string;
  /** ISO 8601. Rendered through `lib/calendar/time.ts`, which pins Europe/Paris. */
  kickoffAt: string;
  opponentName: string;
  isHome: boolean;
  venue: string | null;
  /** `competitions.id` — what the match form posts back, and what the stats filter is keyed on. */
  competitionId: string;
  /**
   * The word the coach typed for it (decision 107), read through the join rather than mapped from a
   * fixed table of four: a rename on `/equipe` then reaches every screen at once.
   */
  competitionLabel: string;
  periodsCount: number;
  periodMinutes: number;
  status: MatchStatus;
  operatorUserId: string | null;
  /**
   * How the log came to exist: `live` means somebody stood on the touchline with the phone, `retro`
   * means the match was typed up afterwards.
   *
   * A **label, not a behaviour** — `lib/retro/actions.ts` says the same thing where it sets it, and
   * one reducer serves both paths (decision 013). It is here because a reader deserves to know:
   * decision 048 stamps the minutes a coach could not remember, so « 34’ » on a retro match is the
   * app's best guess while the score is exact either way. Every screen that prints a minute a human
   * did not type owes him that sentence.
   */
  entryMode: EntryMode;
  /**
   * When the coach released this match's rating means with notes still owed, ISO 8601 — or null,
   * which is the normal state (decision 137). It is on the match row rather than fetched where it is
   * needed because every screen that shows a rating has to know whether it may.
   */
  ratingsPublishedAt: string | null;
};

const MATCH_COLUMNS = {
  id: matches.id,
  teamId: matches.teamId,
  kickoffAt: matches.kickoffAt,
  opponentName: matches.opponentName,
  isHome: matches.isHome,
  venue: matches.venue,
  competitionId: matches.competitionId,
  competitionLabel: competitions.labelFr,
  periodsCount: matches.periodsCount,
  periodMinutes: matches.periodMinutes,
  status: matches.status,
  operatorUserId: matches.operatorUserId,
  entryMode: matches.entryMode,
  ratingsPublishedAt: matches.ratingsPublishedAt,
};

function toMatchRow(row: {
  id: string;
  teamId: string;
  kickoffAt: Date;
  opponentName: string;
  isHome: boolean;
  venue: string | null;
  competitionId: string;
  competitionLabel: string;
  periodsCount: number;
  periodMinutes: number;
  status: MatchStatus;
  operatorUserId: string | null;
  entryMode: EntryMode;
  ratingsPublishedAt: Date | null;
}): MatchRow {
  return {
    ...row,
    kickoffAt: row.kickoffAt.toISOString(),
    ratingsPublishedAt: row.ratingsPublishedAt?.toISOString() ?? null,
  };
}

/** Every match of the season, oldest first. A team plays a few dozen a year — no pagination. */
export async function getTeamMatches(teamId: string): Promise<MatchRow[]> {
  const rows = await db
    .select(MATCH_COLUMNS)
    .from(matches)
    .innerJoin(competitions, eq(competitions.id, matches.competitionId))
    .where(eq(matches.teamId, teamId))
    .orderBy(asc(matches.kickoffAt));

  return rows.map(toMatchRow);
}

/**
 * One match, scoped to the team.
 *
 * The `teamId` is part of the predicate rather than checked afterwards: a match id from another
 * team must come back as "not found", not as a match the caller then forgets to reject.
 */
export async function getMatch(teamId: string, matchId: string): Promise<MatchRow | null> {
  // An id from the URL that is not a uuid (`/match/nouveau/composition`, a mistyped link) is « no such
  // match »: Postgres would refuse the cast and the page would answer 500 instead of 404. Every match
  // screen reads through here, `getLiveMatch` and `getRetroView` included.
  if (!z.uuid().safeParse(matchId).success) return null;
  const rows = await db
    .select(MATCH_COLUMNS)
    .from(matches)
    .innerJoin(competitions, eq(competitions.id, matches.competitionId))
    .where(and(eq(matches.id, matchId), eq(matches.teamId, teamId)))
    .limit(1);

  return rows[0] ? toMatchRow(rows[0]) : null;
}

/* -------------------------------------------------------------------------- */
/* The derived score                                                          */
/* -------------------------------------------------------------------------- */

export type MatchScore = { goalsFor: number; goalsAgainst: number };

/**
 * The score of finished matches, counted straight out of the event log.
 *
 * The score is **never stored** (decision 003), so the calendar has to derive it. This is a plain
 * aggregate, deliberately *not* a second reducer: `lib/match/reducer.ts` owns everything about
 * minutes, who was on the pitch and clean sheets, and the calendar needs none of that — only two
 * numbers per row.
 *
 * Voided events are excluded the same way the reducer excludes them: a `VOID` row points at the
 * mistake through `voids_event_id`, and nothing is ever deleted.
 */
export async function getMatchScores(
  matchIds: readonly string[],
): Promise<Map<string, MatchScore>> {
  if (matchIds.length === 0) return new Map();

  const rows = await db
    .select({
      matchId: matchEvents.matchId,
      goalsFor: sql<string>`count(*) filter (where ${matchEvents.type} in ('GOAL_FOR', 'PENALTY_SCORED'))`,
      goalsAgainst: sql<string>`count(*) filter (where ${matchEvents.type} in ('GOAL_AGAINST', 'OWN_GOAL'))`,
    })
    .from(matchEvents)
    .where(
      and(
        inArray(matchEvents.matchId, [...matchIds]),
        sql`not exists (select 1 from match_events voiding where voiding.voids_event_id = ${matchEvents.id})`,
      ),
    )
    .groupBy(matchEvents.matchId);

  // `count(*)` comes back as a bigint, which postgres.js hands over as a string.
  return new Map(
    rows.map((row) => [
      row.matchId,
      { goalsFor: Number(row.goalsFor), goalsAgainst: Number(row.goalsAgainst) },
    ]),
  );
}

/**
 * Whether anything has ever been logged for this match.
 *
 * The one question the « supprimer » button needs: `match_events` is append-only (decision 003),
 * so a match with a log is corrected, never deleted. `deleteMatch` enforces it; this is what lets
 * the UI avoid offering a button that would silently do nothing.
 */
export async function hasMatchEvents(matchId: string): Promise<boolean> {
  const rows = await db
    .select({ id: matchEvents.id })
    .from(matchEvents)
    .where(eq(matchEvents.matchId, matchId))
    .limit(1);

  return rows.length > 0;
}

/**
 * What would go with this match, for the sentence on the confirmation screen.
 *
 * Four counts in one round trip, from a match row that is not joined to anything: scalar
 * subqueries, so a match with no sheet and no composition still comes back with zeros rather than
 * no row at all.
 *
 * The log and the notes joined the sheet and the compositions with decision 191, which made a
 * played match deletable: before it the button existed only on a match with an empty log, so
 * counting `match_events` would have described something nobody could reach. `match_events` is
 * counted **raw** — voided rows included — because the warning is about what disappears from the
 * database, not about what the Déroulé draws.
 */
export async function getMatchDeletionHolds(matchId: string): Promise<MatchDeletionHolds> {
  const [row] = await db
    .select({
      events: sql<string>`(select count(*) from match_events where match_id = ${matchId})`,
      ratings: sql<string>`(select count(*) from ratings where match_id = ${matchId})`,
      squad: sql<string>`(select count(*) from match_squad where match_id = ${matchId})`,
      lineups: sql<string>`(select count(*) from lineups where match_id = ${matchId})`,
    })
    .from(matches)
    .where(eq(matches.id, matchId));

  // `count(*)` is a bigint, which postgres.js hands over as a string.
  return {
    events: Number(row?.events ?? 0),
    ratings: Number(row?.ratings ?? 0),
    squad: Number(row?.squad ?? 0),
    lineups: Number(row?.lineups ?? 0),
  };
}

/** Convenience for the match page, which needs exactly one score. */
export async function getMatchScore(matchId: string): Promise<MatchScore | null> {
  const scores = await getMatchScores([matchId]);
  return scores.get(matchId) ?? null;
}

/**
 * Whether the log holds a final whistle nobody annulled: one existence query, the `hasMatchEvents`
 * shape. The match page and the calendar use it to repair a `matches.status` left at `live` — the log
 * says the match is over, the column says it is not, which badged « En cours » and hid « Voir le
 * résumé » until somebody opened game mode, the only screen that repaired it (decision 113).
 */
export async function hasFinalWhistle(matchId: string): Promise<boolean> {
  const rows = await db
    .select({ id: matchEvents.id })
    .from(matchEvents)
    .where(
      and(
        eq(matchEvents.matchId, matchId),
        eq(matchEvents.type, "FINAL_WHISTLE"),
        sql`not exists (select 1 from "match_events" "v" where "v"."voids_event_id" = "match_events"."id")`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

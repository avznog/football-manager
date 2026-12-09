import "server-only";

/**
 * What the « Championnat » screens read (decision 245): the team's FSGT pages through the cache, the
 * archives from the database, and the app's own matches against an opponent. Plain serialisable
 * objects; no FSGT data is ever written into the app's own matches.
 */

import { asc, desc, eq, or, sql } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db/client";
import { fsgtArchiveMatches, matches, teams } from "@/db/schema";
import { dayKey } from "@/lib/calendar/time";
import { getMatchScores } from "@/lib/match/queries";
import {
  type CompetitionKey,
  type TeamCompetitionStats,
  competitionKeyOf,
  competitionLabelFr,
  isKnockout,
  sortCompetitionKeys,
  teamCompetitionStats,
} from "./competitions";
import { normalizeTeamName } from "./normalize";
import {
  type FsgtChallengeRank,
  type FsgtMatch,
  type FsgtStandingRow,
  challengeRankOf,
  parseCalendarPage,
  parseChallengeTable,
  parseDepartmentalCupIndex,
  parseRegionalCupIndex,
} from "./parse";
import { getFsgtPage } from "./source";
import { type BracketColumn, bracketColumns, tieOrder } from "./bracket";
import { FSGT_CHALLENGE_URL, FSGT_DEPARTMENTAL_CUP_URL, FSGT_REGIONAL_CUP_URL, fsgtGroupUrl, fsgtTeamUrl } from "./urls";

export type FsgtLink = { teamId: number; groupId: number };

/** The team's two FSGT ids, or null when it is not an FSGT team (no « Championnat » page then). */
export const getFsgtLink = cache(async (teamId: string): Promise<FsgtLink | null> => {
  const [row] = await db
    .select({ teamId: teams.fsgtTeamId, groupId: teams.fsgtGroupId })
    .from(teams)
    .where(eq(teams.id, teamId))
    .limit(1);
  if (!row || row.teamId === null || row.groupId === null) return null;
  return { teamId: row.teamId, groupId: row.groupId };
});

const getTeamPage = cache((fsgtTeamId: number) => getFsgtPage(fsgtTeamUrl(fsgtTeamId), parseCalendarPage));
const getGroupPage = cache((fsgtGroupId: number) => getFsgtPage(fsgtGroupUrl(fsgtGroupId), parseCalendarPage));
const getChallenge = cache(() => getFsgtPage(FSGT_CHALLENGE_URL, parseChallengeTable));

/** « COUPE … » and « CHALLENGE … » headings are cups; everything else (« CHAMPIONNAT - JOURNEE ») is the league. */
export const isCupCompetition = (competition: string) => /COUPE|CHALLENGE/i.test(competition);

export type ChampionshipView = {
  /** Our name as the FSGT writes it, and its normalized form for highlighting rows. */
  ourName: string | null;
  ourNorm: string | null;
  group: {
    title: string | null;
    standings: FsgtStandingRow[] | null;
    /** The league's rounds, the most recent with a result first. */
    rounds: { competition: string; matches: FsgtMatch[] }[];
  } | null;
  cups: { ties: FsgtMatch[]; challenge: FsgtChallengeRank | null };
  /** The oldest of the copies the page stands on, for « mis à jour le … ». */
  fetchedAt: string | null;
  sources: { team: string; group: string };
};

export async function getChampionship(link: FsgtLink): Promise<ChampionshipView> {
  const [team, group, challenge] = await Promise.all([
    getTeamPage(link.teamId),
    getGroupPage(link.groupId),
    getChallenge(),
  ]);

  const ourName = team?.data.title ?? null;
  const rounds = new Map<string, FsgtMatch[]>();
  for (const match of group?.data.matches ?? []) {
    const list = rounds.get(match.competition) ?? [];
    list.push(match);
    rounds.set(match.competition, list);
  }
  const ordered = [...rounds.entries()].map(([competition, list]) => ({ competition, matches: list }));
  // The latest round with at least one result first, then the older ones; rounds not yet played last.
  const playedRounds = ordered.filter((round) => round.matches.some((match) => match.result.kind === "played"));
  const futureRounds = ordered.filter((round) => !playedRounds.includes(round));

  const fetchedAt = [team?.fetchedAt, group?.fetchedAt].filter((value): value is string => !!value).sort()[0] ?? null;

  return {
    ourName,
    ourNorm: ourName ? normalizeTeamName(ourName) : null,
    group: group
      ? { title: group.data.title, standings: group.data.standings, rounds: [...playedRounds.reverse(), ...futureRounds] }
      : null,
    cups: {
      ties: (team?.data.matches ?? []).filter((match) => isCupCompetition(match.competition)),
      challenge: challenge && ourName ? challengeRankOf(challenge.data, ourName, normalizeTeamName) : null,
    },
    fetchedAt,
    sources: { team: fsgtTeamUrl(link.teamId), group: fsgtGroupUrl(link.groupId) },
  };
}

/* -------------------------------------------------------------------------- */
/* One opponent                                                               */
/* -------------------------------------------------------------------------- */

export type ArchivedMatch = {
  season: string;
  groupLabel: string;
  competition: string;
  playedOn: string;
  home: string;
  away: string;
  scoreRaw: string | null;
};

export type OpponentView = {
  name: string;
  norm: string;
  fsgtId: number | null;
  /** His current season, league and cups, from his FSGT page; null if the FSGT has no id for him. */
  season: FsgtMatch[] | null;
  standing: FsgtStandingRow | null;
  /** Our matches against him: in the app, in the FSGT this season, in the archives. */
  headToHead: {
    app: { matchId: string; date: string; goalsFor: number | null; goalsAgainst: number | null }[];
    /** With the app's own match of that day against him, when there is one, to link to it. */
    fsgt: (FsgtMatch & { appMatchId: string | null })[];
    archives: ArchivedMatch[];
  };
  /** His archived seasons, matched by name, newest first, grouped by season. */
  archives: { season: string; matches: ArchivedMatch[] }[];
  fetchedAt: string | null;
};

/**
 * One opponent, found by his normalized name among the teams of our FSGT pages. Null when no team of
 * that name appears there: the page then has nothing to say, and says so.
 */
export async function getOpponent(teamId: string, link: FsgtLink, norm: string): Promise<OpponentView | null> {
  const [ours, group] = await Promise.all([getTeamPage(link.teamId), getGroupPage(link.groupId)]);
  const everyMatch = [...(ours?.data.matches ?? []), ...(group?.data.matches ?? [])];
  const ref =
    everyMatch.flatMap((match) => [match.home, match.away]).find((team) => normalizeTeamName(team.name) === norm) ??
    null;
  const standing =
    group?.data.standings?.find((row) => normalizeTeamName(row.team) === norm) ?? null;
  const name = ref?.name ?? standing?.team ?? null;
  if (!name) return null;

  const ourNorm = ours?.data.title ? normalizeTeamName(ours.data.title) : null;
  const theirPage = ref?.fsgtId ? await getTeamPage(ref.fsgtId) : null;

  const involves = (match: FsgtMatch, team: string) =>
    normalizeTeamName(match.home.name) === team || normalizeTeamName(match.away.name) === team;
  const fsgtHeadToHead = ourNorm
    ? (ours?.data.matches ?? []).filter((match) => involves(match, norm) && involves(match, ourNorm))
    : [];

  const archived = (await db
    .select({
      season: fsgtArchiveMatches.season,
      groupLabel: fsgtArchiveMatches.groupLabel,
      competition: fsgtArchiveMatches.competition,
      playedOn: sql<string>`to_char(${fsgtArchiveMatches.playedOn}, 'YYYY-MM-DD')`,
      home: fsgtArchiveMatches.home,
      away: fsgtArchiveMatches.away,
      scoreRaw: fsgtArchiveMatches.scoreRaw,
      homeNorm: fsgtArchiveMatches.homeNorm,
      awayNorm: fsgtArchiveMatches.awayNorm,
    })
    .from(fsgtArchiveMatches)
    .where(or(eq(fsgtArchiveMatches.homeNorm, norm), eq(fsgtArchiveMatches.awayNorm, norm)))
    .orderBy(desc(fsgtArchiveMatches.playedOn))) as (ArchivedMatch & { homeNorm: string; awayNorm: string })[];

  const bySeason = new Map<string, ArchivedMatch[]>();
  for (const match of archived) {
    const list = bySeason.get(match.season) ?? [];
    list.push(strip(match));
    bySeason.set(match.season, list);
  }

  // The app's own matches against him: the coach's spelling, matched by the same rule.
  // Every status: a scheduled match is what an upcoming FSGT row links to.
  const appRows = await db
    .select({ id: matches.id, opponentName: matches.opponentName, kickoffAt: matches.kickoffAt, status: matches.status })
    .from(matches)
    .where(eq(matches.teamId, teamId))
    .orderBy(asc(matches.kickoffAt));
  const againstHim = appRows.filter((row) => normalizeTeamName(row.opponentName) === norm);
  const appByDay = new Map(againstHim.map((row) => [dayKey(row.kickoffAt), row.id]));
  const appMatches = againstHim.filter((row) => row.status === "finished");
  const scores = await getMatchScores(appMatches.map((row) => row.id));

  return {
    name,
    norm,
    fsgtId: ref?.fsgtId ?? null,
    season: theirPage?.data.matches ?? null,
    standing,
    headToHead: {
      app: appMatches.map((row) => {
        const score = scores.get(row.id);
        return {
          matchId: row.id,
          date: row.kickoffAt.toISOString(),
          goalsFor: score?.goalsFor ?? null,
          goalsAgainst: score?.goalsAgainst ?? null,
        };
      }),
      fsgt: fsgtHeadToHead.map((match) => ({ ...match, appMatchId: appByDay.get(match.date) ?? null })),
      archives: ourNorm
        ? archived.filter((match) => match.homeNorm === ourNorm || match.awayNorm === ourNorm).map(strip)
        : [],
    },
    archives: [...bySeason.entries()].map(([season, list]) => ({ season, matches: list })),
    fetchedAt: theirPage?.fetchedAt ?? ours?.fetchedAt ?? null,
  };
}

function strip(match: ArchivedMatch & { homeNorm?: string; awayNorm?: string }): ArchivedMatch {
  return {
    season: match.season,
    groupLabel: match.groupLabel,
    competition: match.competition,
    playedOn: match.playedOn,
    home: match.home,
    away: match.away,
    scoreRaw: match.scoreRaw,
  };
}

/* -------------------------------------------------------------------------- */
/* The card on a match page                                                   */
/* -------------------------------------------------------------------------- */

export type OpponentCard = {
  norm: string;
  name: string;
  standing: FsgtStandingRow | null;
  /** His last five league results, from our group page, newest first. */
  form: { date: string; outcome: "V" | "N" | "D"; score: string; against: string }[];
};

/** A short look at an opponent for a match page, or null when the FSGT does not know the name. */
export async function getOpponentCard(link: FsgtLink, opponentName: string): Promise<OpponentCard | null> {
  const group = await getGroupPage(link.groupId);
  if (!group) return null;
  const norm = normalizeTeamName(opponentName);
  const standing = group.data.standings?.find((row) => normalizeTeamName(row.team) === norm) ?? null;
  const played = group.data.matches
    .filter((match) => match.result.kind === "played" && match.result.homeMark !== "P" && match.result.awayMark !== "P")
    .filter((match) => normalizeTeamName(match.home.name) === norm || normalizeTeamName(match.away.name) === norm)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  if (!standing && played.length === 0) return null;
  const name = standing?.team ?? (normalizeTeamName(played[0]!.home.name) === norm ? played[0]!.home.name : played[0]!.away.name);
  return {
    norm,
    name,
    standing,
    form: played.map((match) => {
      const result = match.result as Extract<FsgtMatch["result"], { kind: "played" }>;
      const isHome = normalizeTeamName(match.home.name) === norm;
      const own = isHome ? result.home : result.away;
      const other = isHome ? result.away : result.home;
      return {
        date: match.date,
        outcome: own > other ? "V" : own < other ? "D" : "N",
        score: `${own} – ${other}`,
        against: isHome ? match.away.name : match.home.name,
      };
    }),
  };
}

/* -------------------------------------------------------------------------- */
/* The « FSGT » tab: every team of our group, one competition at a time        */
/* -------------------------------------------------------------------------- */

export type GroupTeamRow = {
  name: string;
  norm: string;
  fsgtId: number | null;
  stats: TeamCompetitionStats;
  /** Challenge only: the team's IDF rank and the cup it qualified for. */
  challenge: FsgtChallengeRank | null;
  /** Cups only: the team's ties in that cup, newest first. */
  ties: FsgtMatch[];
};

export type FsgtOverview = {
  view: ChampionshipView;
  competitions: { key: CompetitionKey; label: string }[];
  active: CompetitionKey;
  teams: GroupTeamRow[];
  /** A knockout's whole draw, one column per stage; null elsewhere, empty when the FSGT lists none. */
  bracket: CupBracketColumn[] | null;
};

export type CupBracketColumn = BracketColumn & { ties: FsgtMatch[] };

/**
 * Every tie of one knockout, stage by stage, from the cups' indexes and each stage's page. Read through
 * the same cache as the rest, so a stage page is fetched at most once every 12 hours.
 */
async function getCupBracket(key: CompetitionKey): Promise<CupBracketColumn[]> {
  const index = key.startsWith("dep-")
    ? await getFsgtPage(FSGT_DEPARTMENTAL_CUP_URL, parseDepartmentalCupIndex)
    : await getFsgtPage(FSGT_REGIONAL_CUP_URL, parseRegionalCupIndex);
  const columns: CupBracketColumn[] = [];
  for (const column of bracketColumns(index?.data ?? [], key)) {
    const page = column.groupId === null ? null : await getGroupPage(column.groupId);
    columns.push({ ...column, ties: [...(page?.data.matches ?? [])].sort((a, b) => tieOrder(a) - tieOrder(b)) });
  }
  return columns;
}

/**
 * The tab's data for one competition (backlog 7). Every team of our group, with its figures in that
 * competition computed from **its own FSGT page** — the group page only holds the league — so the first
 * visit ever fetches each team's page once (a second apart); after that they come from the cache.
 */
export async function getFsgtOverview(link: FsgtLink, requested: string | null): Promise<FsgtOverview> {
  const view = await getChampionship(link);
  const group = await getGroupPage(link.groupId);

  // The group's teams, with their FSGT ids from the group page's matches, in table order.
  const ids = new Map<string, number>();
  for (const match of group?.data.matches ?? []) {
    for (const team of [match.home, match.away]) {
      if (team.fsgtId !== null) ids.set(normalizeTeamName(team.name), team.fsgtId);
    }
  }
  const names = (group?.data.standings ?? []).map((row) => row.team);
  for (const match of group?.data.matches ?? []) {
    for (const team of [match.home, match.away]) {
      if (!names.some((name) => normalizeTeamName(name) === normalizeTeamName(team.name)) && !/^EXEMPT$/i.test(team.name)) {
        names.push(team.name);
      }
    }
  }

  const pages = new Map<string, FsgtMatch[]>();
  for (const name of names) {
    const id = ids.get(normalizeTeamName(name));
    if (id === undefined) continue;
    const page = await getTeamPage(id);
    if (page) pages.set(normalizeTeamName(name), page.data.matches);
  }

  const headings = new Map<CompetitionKey, string>();
  for (const matchesOf of pages.values()) {
    for (const match of matchesOf) {
      const key = competitionKeyOf(match.competition);
      if (!headings.has(key)) headings.set(key, match.competition);
    }
  }
  headings.set("championnat", headings.get("championnat") ?? "CHAMPIONNAT");
  const keys = sortCompetitionKeys(headings.keys());
  const active = requested && keys.includes(requested) ? requested : "championnat";

  const challenge = active === "challenge" ? await getChallenge() : null;

  const teams: GroupTeamRow[] = names.map((name) => {
    const norm = normalizeTeamName(name);
    const matchesOf = active === "championnat" ? (group?.data.matches ?? []) : (pages.get(norm) ?? []);
    return {
      name,
      norm,
      fsgtId: ids.get(norm) ?? null,
      stats: teamCompetitionStats(matchesOf, norm, active, normalizeTeamName),
      challenge: challenge ? challengeRankOf(challenge.data, name, normalizeTeamName) : null,
      // Every cup's ties, not only a knockout's: the owner wants the matches behind the letters.
      ties: active !== "championnat"
        ? (pages.get(norm) ?? [])
            .filter((match) => competitionKeyOf(match.competition) === active)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    };
  });

  return {
    view,
    competitions: keys.map((key) => ({ key, label: competitionLabelFr(key, headings.get(key)) })),
    active,
    teams: isKnockout(active) ? teams.filter((team) => team.ties.length > 0) : teams,
    bracket: isKnockout(active) ? await getCupBracket(active) : null,
  };
}

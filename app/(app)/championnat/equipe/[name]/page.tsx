/**
 * One team of the FSGT, seen from ours (decision 245): his current season, our matches against him —
 * in the app, on the FSGT this season, in the archives — and his archived seasons. The `[name]`
 * segment is his normalized name (`normalizeTeamName`), which is also how the archives find him: past
 * seasons carry no stable id, and the page says that their matching is by name.
 */

import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { PageContainer } from "@/components/ui/page-container";
import { requireTeamContext } from "@/lib/auth/dal";
import { formatDate } from "@/lib/calendar/time";
import { fsgtDayFr, fsgtFetchedFr, fsgtOutcomeFor, fsgtResultFr, fsgtRoundFr, rankFr } from "@/lib/fsgt/labels";
import { normalizeTeamName } from "@/lib/fsgt/normalize";
import { parseScore } from "@/lib/fsgt/parse";
import { type ArchivedMatch, type OpponentView, getFsgtLink, getOpponent } from "@/lib/fsgt/queries";
import type { FsgtMatch } from "@/lib/fsgt/parse";

export async function generateMetadata({ params }: PageProps<"/championnat/equipe/[name]">) {
  const { name } = await params;
  return { title: decodeURIComponent(name) };
}

export default async function OpponentPage({ params }: PageProps<"/championnat/equipe/[name]">) {
  const [{ team }, { name }] = await Promise.all([requireTeamContext(), params]);
  const link = await getFsgtLink(team.id);
  if (!link) notFound();

  const norm = normalizeTeamName(decodeURIComponent(name));
  const view = await getOpponent(team.id, link, norm);
  if (!view) notFound();

  const h2hCount = view.headToHead.app.length + view.headToHead.fsgt.length + view.headToHead.archives.length;

  return (
    <PageContainer width="wide" className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <header className="lg:col-span-2">
        <Link href="/championnat" className="text-sm text-accent">
          ← FSGT
        </Link>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-ink md:text-2xl">{view.name}</h1>
        {view.standing ? (
          <p className="mt-0.5 text-sm text-ink-muted">
            {rankFr(view.standing.rank)} de la poule · {view.standing.points} pts en {view.standing.played} matchs
          </p>
        ) : null}
      </header>

      <Card title="Contre nous" description={h2hCount === 0 ? "Aucun match contre lui, ni dans l’app ni sur le site de la FSGT." : undefined} flush>
        {view.headToHead.app.length > 0 ? (
          <section className="pb-2">
            <h3 className="px-4 text-xs font-semibold text-ink-muted uppercase">Dans l’app</h3>
            <ul className="divide-y divide-border/60">
              {view.headToHead.app.map((match) => (
                <li key={match.matchId}>
                  <Link href={`/match/${match.matchId}?equipe=${encodeURIComponent(view.norm)}`} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2">
                    <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{formatDate(new Date(match.date))}</span>
                    <span className="min-w-0 flex-1">
                      {match.goalsFor === null || match.goalsAgainst === null ? (
                        <span className="text-ink-muted">Rien saisi</span>
                      ) : (
                        <Verdict us={match.goalsFor} them={match.goalsAgainst} opponent={view.name} />
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {view.headToHead.fsgt.length > 0 ? (
          <section className="border-t border-border/60 py-2">
            <h3 className="px-4 text-xs font-semibold text-ink-muted uppercase">Cette saison, sur la FSGT</h3>
            <ul className="divide-y divide-border/60">
              {view.headToHead.fsgt.map((match) => {
                const row = (
                  <>
                    <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(match.date)}</span>
                    <span className="min-w-0 flex-1">
                      <OurSide match={match} opponentNorm={view.norm} opponent={view.name} />
                    </span>
                  </>
                );
                // The same day against him in the app: straight to that match (backlog 7).
                return (
                  <li key={`${match.date}-${match.competition}`}>
                    {match.appMatchId ? (
                      <Link href={`/match/${match.appMatchId}?equipe=${encodeURIComponent(view.norm)}`} className="flex min-h-11 items-start gap-3 px-4 py-2 text-sm hover:bg-surface-2">
                        {row}
                        <span aria-hidden="true" className="shrink-0 self-center text-accent">
                          ›
                        </span>
                      </Link>
                    ) : (
                      <div className="flex items-start gap-3 px-4 py-2 text-sm">{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {view.headToHead.archives.length > 0 ? (
          <section className="border-t border-border/60 py-2">
            <h3 className="px-4 text-xs font-semibold text-ink-muted uppercase">La saison dernière</h3>
            <ArchivedList matches={view.headToHead.archives} norm={view.norm} fromOurSide showSeason />
          </section>
        ) : null}
      </Card>

      <SeasonCard view={view} />

      <Card
        title="La saison dernière"
        description="Les archives de la FSGT, retrouvées par le nom de l’équipe : une équipe qui a changé de nom n’y est pas, deux équipes du même nom y sont mêlées."
        className="lg:col-span-2"
        flush
      >
        {view.archives.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-muted">Aucun match de ce nom dans les archives de la saison dernière.</p>
        ) : (
          view.archives.map((season) => (
            <details key={season.season} className="group/more border-t border-border/60">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="text-accent transition-transform group-open/more:rotate-90">
                  ›
                </span>
                Saison {season.season}
                <span className="text-xs text-ink-subtle">
                  · {season.matches.length} match{season.matches.length > 1 ? "s" : ""}
                </span>
              </summary>
              <ArchivedList matches={season.matches} norm={view.norm} />
            </details>
          ))
        )}
      </Card>

      {view.fetchedAt ? (
        <p className="text-xs text-ink-subtle lg:col-span-2">Données FSGT Île-de-France · {fsgtFetchedFr(view.fetchedAt)}</p>
      ) : null}
    </PageContainer>
  );
}

function ArchivedList({
  matches,
  norm,
  fromOurSide = false,
  showSeason = false,
}: {
  matches: ArchivedMatch[];
  /** The opponent's normalized name: the letter is his result, or ours with `fromOurSide`. */
  norm?: string;
  fromOurSide?: boolean;
  showSeason?: boolean;
}) {
  return (
    <ul className="divide-y divide-border/60">
      {matches.map((match) => {
        const result = match.scoreRaw ? parseScore(match.scoreRaw) : null;
        const his =
          norm && result
            ? fsgtOutcomeFor(
                { competition: match.competition, tieNumber: null, date: match.playedOn, home: { name: match.home, fsgtId: null }, away: { name: match.away, fsgtId: null }, result },
                norm,
                normalizeTeamName,
              )
            : null;
        const letter = fromOurSide ? (his === "V" ? "D" : his === "D" ? "V" : his) : his;
        return (
          <li key={`${match.playedOn}-${match.home}-${match.away}`} className="flex items-start gap-3 px-4 py-2 text-sm">
            <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(match.playedOn)}</span>
            <span className="min-w-0 flex-1">
              {fromOurSide ? null : (
                <span className="block text-xs text-ink-muted">
                  {showSeason ? `${match.season} · ` : null}
                  {match.groupLabel}
                </span>
              )}
              {fromOurSide && norm && result ? (
                <OurSide
                  match={{ competition: match.competition, tieNumber: null, date: match.playedOn, home: { name: match.home, fsgtId: null }, away: { name: match.away, fsgtId: null }, result }}
                  opponentNorm={norm}
                  opponent={normalizeTeamName(match.home) === norm ? match.home : match.away}
                  label={`${match.season} · ${match.groupLabel}`}
                />
              ) : null}
              {norm ? (
                // Only the other side's name (backlog 7), and none in « Contre nous », where it is us.
                fromOurSide ? null : (
                  <span className="block">
                    {normalizeTeamName(match.home) === norm ? `contre ${match.away}` : `à ${match.home}`}
                  </span>
                )
              ) : (
                <span className="block">
                  {match.home} / {match.away}
                </span>
              )}
              <span className={cn("block text-xs text-ink-muted tabular-nums", fromOurSide && "hidden")}>
                {result && norm
                  ? fromSide(
                      { competition: match.competition, tieNumber: null, date: match.playedOn, home: { name: match.home, fsgtId: null }, away: { name: match.away, fsgtId: null }, result },
                      norm,
                      fromOurSide,
                    )
                  : result
                    ? fsgtResultFr(result)
                    : "—"}
              </span>
            </span>
            {letter && !fromOurSide ? (
              <Badge variant={letter === "V" ? "success" : letter === "D" ? "danger" : "neutral"} solid aria-hidden>
                {letter}
              </Badge>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A match as one line from one side: « 3 – 1 · à domicile » for the score, or the ground and time
 * before it is played. With `ourSide` the score is ours (« Contre nous »), else the team's own.
 */
function fromSide(match: FsgtMatch, teamNorm: string, ourSide = false): string {
  const isHome = normalizeTeamName(match.home.name) === teamNorm;
  const where = isHome !== ourSide ? "à domicile" : "à l’extérieur";
  if (match.result.kind === "played") {
    const own = isHome ? match.result.home : match.result.away;
    const other = isHome ? match.result.away : match.result.home;
    const [first, second] = ourSide ? [other, own] : [own, other];
    const marks = [match.result.homeMark, match.result.awayMark].includes("F")
      ? " (forfait)"
      : [match.result.homeMark, match.result.awayMark].includes("P")
        ? " (pénalité)"
        : "";
    return `${first} – ${second}${marks} · ${where}`;
  }
  if (match.result.kind === "exempt") return "Exempt";
  return `${where} · ${match.result.venue ?? "à venir"}`;
}

/**
 * « Sa saison » (backlog 7): his played matches first, newest first, then what is left of his season,
 * next match first. Each line names only his opponent — his own name on every line was noise.
 */
function SeasonCard({ view }: { view: OpponentView }) {
  if (view.season === null) {
    return (
      <Card title="Sa saison" description="Championnat et coupes, sur la FSGT.">
        <p className="text-sm text-ink-muted">La FSGT ne donne pas de page pour cette équipe cette saison.</p>
      </Card>
    );
  }
  const matches = view.season.filter((match) => match.result.kind !== "exempt");
  const played = matches.filter((match) => match.result.kind === "played").sort((a, b) => b.date.localeCompare(a.date));
  const upcoming = matches.filter((match) => match.result.kind === "scheduled").sort((a, b) => a.date.localeCompare(b.date));
  const line = (match: FsgtMatch) => {
    const isHome = normalizeTeamName(match.home.name) === view.norm;
    const opponent = isHome ? match.away.name : match.home.name;
    const letter = fsgtOutcomeFor(match, view.norm, normalizeTeamName);
    return (
      <li key={`${match.date}-${match.competition}-${opponent}`} className="flex items-start gap-3 px-4 py-2.5 text-sm">
        <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(match.date)}</span>
        <span className="min-w-0 flex-1">
          <span className="block">
            {isHome ? "contre" : "à"}{" "}
            <Link href={`/championnat/equipe/${encodeURIComponent(normalizeTeamName(opponent))}`} className="text-ink hover:text-accent">
              {opponent}
            </Link>
          </span>
          <span className="block text-xs text-ink-muted tabular-nums">
            {fsgtRoundFr(match.competition)} · {fromSide(match, view.norm)}
          </span>
        </span>
        {letter ? (
          <Badge variant={letter === "V" ? "success" : letter === "D" ? "danger" : "neutral"} solid aria-hidden>
            {letter}
          </Badge>
        ) : null}
      </li>
    );
  };
  return (
    <Card title="Sa saison" description="Championnat et coupes, sur la FSGT." flush>
      {played.length > 0 ? (
        <section>
          <h3 className="px-4 text-xs font-semibold text-ink-muted uppercase">Matchs joués</h3>
          <ul className="divide-y divide-border/60">{played.map(line)}</ul>
        </section>
      ) : null}
      {upcoming.length > 0 ? (
        <section className="border-t border-border/60 pt-2">
          <h3 className="px-4 text-xs font-semibold text-ink-muted uppercase">À venir</h3>
          <ul className="divide-y divide-border/60">{upcoming.map(line)}</ul>
        </section>
      ) : null}
    </Card>
  );
}

/**
 * « Victoire · Nous 6 – 3 FC Copains du Dimanche » — who won, said in a word and in colour, then the
 * score with both sides named, ours first. The owner: « on ne sait pas clairement qui a gagné ».
 */
function Verdict({ us, them, opponent, note }: { us: number; them: number; opponent: string; note?: string }) {
  const word = us > them ? "Victoire" : us < them ? "Défaite" : "Nul";
  const tone = us > them ? "text-success" : us < them ? "text-danger" : "text-ink-muted";
  return (
    <span className="block">
      <span className={cn("font-semibold", tone)}>{word}</span>
      <span className="text-ink-subtle"> · </span>
      <span className="tabular-nums">
        Nous <span className="font-mono font-semibold">{us} – {them}</span> {opponent}
      </span>
      {note ? <span className="text-ink-subtle"> ({note})</span> : null}
    </span>
  );
}

/** One of our matches against him, from our side: the verdict, or where and when it is to be played. */
function OurSide({
  match,
  opponentNorm,
  opponent,
  label,
}: {
  match: FsgtMatch;
  opponentNorm: string;
  opponent: string;
  /** What the line is about; the round by default. */
  label?: string;
}) {
  const heIsHome = normalizeTeamName(match.home.name) === opponentNorm;
  const where = heIsHome ? "à l’extérieur" : "à domicile";
  const context = `${label ?? fsgtRoundFr(match.competition)} · ${where}`;
  if (match.result.kind !== "played") {
    return (
      <>
        <span className="block text-ink">À venir{match.result.kind === "scheduled" && match.result.venue ? ` · ${match.result.venue}` : ""}</span>
        <span className="block text-xs text-ink-muted">{context}</span>
      </>
    );
  }
  const us = heIsHome ? match.result.away : match.result.home;
  const them = heIsHome ? match.result.home : match.result.away;
  const marks = [match.result.homeMark, match.result.awayMark];
  const penalty = marks.includes("P");
  return (
    <>
      {penalty ? (
        // A penalty the FSGT does not explain: no verdict invented, the score as it stands.
        <span className="block tabular-nums">
          <span className="font-semibold text-ink-muted">Pénalité</span>
          <span className="text-ink-subtle"> · </span>
          Nous <span className="font-mono font-semibold">{us} – {them}</span> {opponent}
        </span>
      ) : (
        <Verdict us={us} them={them} opponent={opponent} note={marks.includes("F") ? "forfait" : undefined} />
      )}
      <span className="block text-xs text-ink-muted">{context}</span>
    </>
  );
}

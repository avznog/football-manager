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
import { PageContainer } from "@/components/ui/page-container";
import { requireTeamContext } from "@/lib/auth/dal";
import { formatDate } from "@/lib/calendar/time";
import { fsgtDayFr, fsgtFetchedFr, fsgtOutcomeFor, fsgtResultFr, fsgtRoundFr, rankFr } from "@/lib/fsgt/labels";
import { normalizeTeamName } from "@/lib/fsgt/normalize";
import { parseScore } from "@/lib/fsgt/parse";
import { type ArchivedMatch, getFsgtLink, getOpponent } from "@/lib/fsgt/queries";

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

  const outcome = (letter: "V" | "N" | "D" | null) =>
    letter ? (
      <Badge variant={letter === "V" ? "success" : letter === "D" ? "danger" : "neutral"} solid aria-hidden>
        {letter}
      </Badge>
    ) : null;

  // The opponent's result read from our side: his win is our defeat.
  const ours = (letter: "V" | "N" | "D" | null) => (letter === "V" ? "D" : letter === "D" ? "V" : letter);

  const h2hCount = view.headToHead.app.length + view.headToHead.fsgt.length + view.headToHead.archives.length;

  return (
    <PageContainer width="wide" className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <header className="lg:col-span-2">
        <Link href="/championnat" className="text-sm text-accent">
          ← Championnat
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
                  <Link href={`/match/${match.matchId}`} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2">
                    <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{formatDate(new Date(match.date))}</span>
                    <span className="flex-1 font-mono tabular-nums">
                      {match.goalsFor === null ? "Rien saisi" : `${match.goalsFor} – ${match.goalsAgainst}`}
                    </span>
                    {match.goalsFor === null || match.goalsAgainst === null
                      ? null
                      : outcome(match.goalsFor > match.goalsAgainst ? "V" : match.goalsFor < match.goalsAgainst ? "D" : "N")}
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
              {view.headToHead.fsgt.map((match) => (
                <li key={`${match.date}-${match.competition}`} className="flex items-start gap-3 px-4 py-2 text-sm">
                  <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(match.date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink-muted">{fsgtRoundFr(match.competition)}</span>
                    <span className="block">
                      {match.home.name} / {match.away.name}
                    </span>
                    <span className="block text-xs text-ink-muted tabular-nums">{fsgtResultFr(match.result)}</span>
                  </span>
                  {outcome(ours(fsgtOutcomeFor(match, view.norm, normalizeTeamName)))}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {view.headToHead.archives.length > 0 ? (
          <section className="border-t border-border/60 py-2">
            <h3 className="px-4 text-xs font-semibold text-ink-muted uppercase">Les saisons passées</h3>
            <ArchivedList matches={view.headToHead.archives} norm={view.norm} fromOurSide showSeason />
          </section>
        ) : null}
      </Card>

      <Card title="Sa saison" description="Championnat et coupes, sur la FSGT." flush>
        {view.season === null ? (
          <p className="px-4 pb-4 text-sm text-ink-muted">La FSGT ne donne pas de page pour cette équipe cette saison.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {[...view.season]
              .filter((match) => match.result.kind !== "exempt")
              .reverse()
              .map((match) => (
                <li key={`${match.date}-${match.competition}-${match.home.name}`} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                  <span className="w-20 shrink-0 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(match.date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink-muted">{fsgtRoundFr(match.competition)}</span>
                    <span className="block">
                      {match.home.name} / {match.away.name}
                    </span>
                    <span className="block text-xs text-ink-muted tabular-nums">{fsgtResultFr(match.result)}</span>
                  </span>
                  {outcome(fsgtOutcomeFor(match, view.norm, normalizeTeamName))}
                </li>
              ))}
          </ul>
        )}
      </Card>

      <Card
        title="Ses saisons passées"
        description="Les archives de la FSGT, retrouvées par le nom de l’équipe : une équipe qui a changé de nom n’y est pas, deux équipes du même nom y sont mêlées."
        className="lg:col-span-2"
        flush
      >
        {view.archives.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ink-muted">Aucun match de ce nom dans les archives.</p>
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
              <span className="block text-xs text-ink-muted">
                {showSeason ? `${match.season} · ` : null}
                {match.groupLabel}
              </span>
              <span className="block">
                {match.home} / {match.away}
              </span>
              <span className="block text-xs text-ink-muted tabular-nums">{result ? fsgtResultFr(result) : "—"}</span>
            </span>
            {letter ? (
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

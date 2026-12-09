/**
 * « Championnat »: our league's table, its results, and our cups, read from the FSGT Île-de-France
 * (decision 245). Every member sees it; nothing on it is the app's own data, and the screen says where
 * it comes from and how old the copy is.
 *
 * The table is the FSGT's own, read and never recomputed: its points carry bonuses and penalties
 * (B/P, AG, UA) the app knows nothing about. Our row is highlighted; every team links to its page,
 * where its season and its history against us are.
 */

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { PageContainer } from "@/components/ui/page-container";
import { requireTeamContext } from "@/lib/auth/dal";
import { fsgtDayFr, fsgtFetchedFr, fsgtOutcomeFor, fsgtResultFr, fsgtRoundFr, rankFr } from "@/lib/fsgt/labels";
import { normalizeTeamName } from "@/lib/fsgt/normalize";
import { tieWinner } from "@/lib/fsgt/bracket";
import type { FsgtMatch } from "@/lib/fsgt/parse";
import { type ChampionshipView, type FsgtOverview, type GroupTeamRow, getFsgtLink, getFsgtOverview } from "@/lib/fsgt/queries";
import { CHIP_STRIP_CLASS, Chip } from "../stats/_components/filters";

export const metadata = { title: "FSGT" };

const opponentHref = (name: string) => `/championnat/equipe/${encodeURIComponent(normalizeTeamName(name))}`;

/** `?competition=` — the chip's key (`lib/fsgt/competitions.ts`); « championnat » by default. */
const COMPETITION_PARAM = "competition";

export default async function ChampionshipPage({ searchParams }: PageProps<"/championnat">) {
  const [{ team }, params] = await Promise.all([requireTeamContext(), searchParams]);
  const link = await getFsgtLink(team.id);

  if (!link) {
    return (
      <PageContainer width="read" className="space-y-6">
        <h1 className="text-xl font-bold tracking-tight text-ink md:text-2xl">Championnat</h1>
        <EmptyState
          title="Pas de championnat FSGT relié"
          description={
            team.isCoach
              ? "Colle les liens FSGT de ton équipe et de ta poule dans « Réglages de l’équipe », sur la page Équipe."
              : "Le coach peut relier l’équipe à son championnat FSGT depuis la page Équipe."
          }
        />
      </PageContainer>
    );
  }

  const raw = params[COMPETITION_PARAM];
  const overview = await getFsgtOverview(link, typeof raw === "string" ? raw : null);
  const view = overview.view;

  return (
    <PageContainer width="wide" className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <header className="space-y-3 lg:col-span-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink md:text-2xl">FSGT</h1>
          <p className="mt-0.5 text-sm text-ink-muted">{view.group?.title ?? "La poule FSGT de l’équipe"}</p>
        </div>
        {/* The same control as the competition filter of /stats (backlog 7): one chip per competition
            the group's teams play, the league and each cup separately. */}
        <nav aria-label="Filtrer par compétition" className={CHIP_STRIP_CLASS}>
          <div className="flex w-max gap-2">
            {overview.competitions.map((competition) => (
              <Chip
                key={competition.key}
                href={competition.key === "championnat" ? "/championnat" : `/championnat?${COMPETITION_PARAM}=${competition.key}`}
                active={competition.key === overview.active}
              >
                {competition.label}
              </Chip>
            ))}
          </div>
        </nav>
      </header>

      {overview.active === "championnat" ? (
        <>
          <div className="space-y-6">
            <Standings view={view} />
            <TeamFigures overview={overview} />
          </div>
          <Rounds view={view} />
        </>
      ) : overview.active === "challenge" ? (
        <Challenge overview={overview} />
      ) : (
        <Knockout overview={overview} />
      )}

      <p className="text-xs text-ink-subtle lg:col-span-2">
        Données FSGT Île-de-France
        {view.fetchedAt ? ` · ${fsgtFetchedFr(view.fetchedAt)}` : null} ·{" "}
        <a href={view.sources.group} className="underline" rel="noreferrer" target="_blank">
          la poule
        </a>{" "}
        ·{" "}
        <a href={view.sources.team} className="underline" rel="noreferrer" target="_blank">
          l’équipe
        </a>
      </p>
    </PageContainer>
  );
}

function Standings({ view }: { view: ChampionshipView }) {
  const rows = view.group?.standings;
  if (!rows) {
    return (
      <Card title="Classement">
        <p className="text-sm text-ink-muted">Le classement n’a pas pu être lu sur le site de la FSGT.</p>
      </Card>
    );
  }
  // The phone keeps rank, team, points, played, won, drawn, lost and difference; the rest from `md:`.
  const extra = rows[0]!.columns.filter((column) => !["PTS", "J", "G", "N", "P", "Diff"].includes(column.label));
  return (
    <Card title="Classement" description="Le classement officiel de la FSGT, bonus et pénalités compris." flush>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-xs text-ink-muted">
            <tr className="border-b border-border/60">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                <span className="sr-only">Rang</span>
              </th>
              <th scope="col" className="py-2 text-left font-medium">Équipe</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold text-ink">Pts</th>
              {["J", "G", "N", "P"].map((label) => (
                <th key={label} scope="col" className="px-1.5 py-2 text-right font-medium">
                  {label}
                </th>
              ))}
              <th scope="col" className="px-2 py-2 text-right font-medium">Diff</th>
              {extra.map((column) => (
                <th key={column.label} scope="col" className="hidden px-1.5 py-2 text-right font-medium md:table-cell">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const ours = normalizeTeamName(row.team) === view.ourNorm;
              return (
                <tr
                  key={row.team}
                  className={cn("border-b border-border/40 last:border-0", ours && "bg-accent/10 font-semibold")}
                  aria-current={ours ? "true" : undefined}
                >
                  <td className="px-3 py-2.5 text-ink-subtle">{row.rank}</td>
                  <td className="py-2.5">
                    {ours ? (
                      <span className="text-ink">{row.team}</span>
                    ) : (
                      <Link href={opponentHref(row.team)} className="inline-flex min-h-11 items-center text-accent">
                        {row.team}
                      </Link>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right font-semibold text-ink">{row.points}</td>
                  {[row.played, row.won, row.drawn, row.lost].map((value, column) => (
                    <td key={column} className="px-1.5 py-2.5 text-right text-ink-muted">
                      {value}
                    </td>
                  ))}
                  <td className="px-2 py-2.5 text-right text-ink-muted">{row.diff}</td>
                  {extra.map((column) => (
                    <td key={column.label} className="hidden px-1.5 py-2.5 text-right text-ink-muted md:table-cell">
                      {rows[index]!.columns.find((candidate) => candidate.label === column.label)?.value}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-3 text-xs text-ink-subtle">
        J joués · G gagnés · N nuls · P perdus. Les colonnes F (forfaits), Pe (pénalités), buts, B/P, AG et
        UA sont sur grand écran.
      </p>
    </Card>
  );
}

/**
 * A match as a little scoreboard (backlog 7: « equipe 1 5 : equipe 2 2 avec en gras le vainqueur »):
 * each team on its line with its goals, the winner in bold. Two lines rather than one, because two FSGT
 * names (« LE CERCLE DES DRIBBLEURS DISPARUS ») never fit side by side on a phone.
 */
function ScoreLines({ match, ourNorm, linked }: { match: FsgtMatch; ourNorm: string | null; linked?: ReadonlySet<string> }) {
  const winner = tieWinner(match);
  const played = match.result.kind === "played" ? match.result : null;
  const side = (which: "home" | "away") => {
    const team = match[which];
    const norm = normalizeTeamName(team.name);
    const goals = played ? played[which] : null;
    const mark = played ? played[which === "home" ? "homeMark" : "awayMark"] : null;
    const name =
      norm === ourNorm || /^EXEMPT$/i.test(team.name) || (linked && !linked.has(norm)) ? (
        team.name
      ) : (
        <Link href={opponentHref(team.name)} className="hover:text-accent">
          {team.name}
        </Link>
      );
    return (
      <span
        className={cn(
          "flex items-baseline justify-between gap-3",
          winner === which ? "font-semibold text-ink" : winner ? "text-ink-muted" : "text-ink",
        )}
      >
        <span className="min-w-0">{name}</span>
        {goals !== null ? (
          <span className="shrink-0 tabular-nums">
            {mark ? <span className="mr-1 text-xs font-normal text-ink-subtle">{mark === "F" ? "forf." : "pén."}</span> : null}
            {goals}
          </span>
        ) : null}
      </span>
    );
  };
  return (
    <span className="block space-y-0.5">
      {side("home")}
      {side("away")}
      {played ? null : <span className="block text-xs text-ink-muted">{fsgtResultFr(match.result)}</span>}
    </span>
  );
}

function MatchLine({ match, ourNorm }: { match: FsgtMatch; ourNorm: string | null }) {
  const outcome = ourNorm ? fsgtOutcomeFor(match, ourNorm, normalizeTeamName) : null;
  return (
    <li className="flex items-start gap-3 px-4 py-2.5 text-sm">
      <span className="w-20 shrink-0 pt-0.5 text-xs text-ink-subtle tabular-nums">{fsgtDayFr(match.date)}</span>
      <span className="min-w-0 flex-1">
        <ScoreLines match={match} ourNorm={ourNorm} />
      </span>
      <span className="w-5 shrink-0 pt-0.5 text-right">
        {outcome ? (
          <Badge variant={outcome === "V" ? "success" : outcome === "D" ? "danger" : "neutral"} solid aria-hidden>
            {outcome}
          </Badge>
        ) : null}
      </span>
    </li>
  );
}

function Rounds({ view }: { view: ChampionshipView }) {
  const rounds = view.group?.rounds ?? [];
  if (rounds.length === 0) return null;
  const [latest, ...rest] = rounds;
  return (
    <Card title="Résultats de la poule" description="La dernière journée jouée, puis les autres." flush>
      <section aria-label={fsgtRoundFr(latest!.competition)}>
        <h3 className="px-4 pt-1 text-xs font-semibold text-ink-muted uppercase">{fsgtRoundFr(latest!.competition)}</h3>
        <ul className="divide-y divide-border/60">
          {latest!.matches.map((match) => (
            <MatchLine key={`${match.date}-${match.home.name}`} match={match} ourNorm={view.ourNorm} />
          ))}
        </ul>
      </section>
      {rest.length > 0 ? (
        <details className="group/more border-t border-border/60">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="transition-transform group-open/more:rotate-90">
              ›
            </span>
            <span className="group-open/more:hidden">Toutes les journées ({rest.length})</span>
            <span className="hidden group-open/more:inline">Masquer les autres journées</span>
          </summary>
          {rest.map((round) => (
            <section key={round.competition} aria-label={fsgtRoundFr(round.competition)} className="border-t border-border/60 py-1">
              <h3 className="px-4 pt-2 text-xs font-semibold text-ink-muted uppercase">{fsgtRoundFr(round.competition)}</h3>
              <ul className="divide-y divide-border/60">
                {round.matches.map((match) => (
                  <MatchLine key={`${match.date}-${match.home.name}`} match={match} ourNorm={view.ourNorm} />
                ))}
              </ul>
            </section>
          ))}
        </details>
      ) : null}
    </Card>
  );
}

const CUP_FR = { OR: "Coupe IDF Or", ARGENT: "Coupe IDF Argent", BRONZE: "Coupe IDF Bronze" } as const;

const perMatch = (goals: number, played: number) =>
  played === 0 ? "—" : (goals / played).toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function FormStrip({ form }: { form: GroupTeamRow["stats"]["form"] }) {
  if (form.length === 0) return <span className="text-ink-subtle">—</span>;
  return (
    <span className="inline-flex gap-0.5" aria-label={`Forme : ${form.join(" ")}`}>
      {form.map((letter, index) => (
        <Badge key={index} variant={letter === "V" ? "success" : letter === "D" ? "danger" : "neutral"} solid aria-hidden>
          {letter}
        </Badge>
      ))}
    </span>
  );
}

function TeamName({ row, ourNorm }: { row: GroupTeamRow; ourNorm: string | null }) {
  return row.norm === ourNorm ? (
    <span className="font-semibold text-ink">{row.name}</span>
  ) : (
    <Link href={opponentHref(row.name)} className="inline-flex min-h-11 items-center text-accent">
      {row.name}
    </Link>
  );
}

/** « Les équipes en chiffres »: goals per match and the last five, for each team of the group. */
function TeamFigures({ overview }: { overview: FsgtOverview }) {
  const rows = [...overview.teams].sort((a, b) => b.stats.goalsFor / Math.max(1, b.stats.played) - a.stats.goalsFor / Math.max(1, a.stats.played));
  return (
    <Card title="Les équipes en chiffres" description="Les cinq derniers résultats, et les buts par match." flush>
      <ul className="divide-y divide-border/60">
        {rows.map((row) => (
          <li key={row.norm} className={cn("px-4 py-2 text-sm", row.norm === overview.view.ourNorm && "bg-accent/10")}>
            {/* Two lines: the name and the form, then the figures. One line squeezed the name into a
                narrow column that ran over the figures on a phone. */}
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <TeamName row={row} ourNorm={overview.view.ourNorm} />
              </span>
              <FormStrip form={row.stats.form} />
            </div>
            <p className="text-xs text-ink-muted tabular-nums">
              {perMatch(row.stats.goalsFor, row.stats.played)} marqués · {perMatch(row.stats.goalsAgainst, row.stats.played)} encaissés par match
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The Challenge d'Automne: each team's four qualifying ties, and its IDF rank. */
function Challenge({ overview }: { overview: FsgtOverview }) {
  const rows = [...overview.teams].sort(
    (a, b) => (a.challenge?.rank ?? Number.MAX_SAFE_INTEGER) - (b.challenge?.rank ?? Number.MAX_SAFE_INTEGER),
  );
  return (
    <Card
      title="Challenge d’automne"
      description="Le tour qualificatif des coupes : le rang en Île-de-France décide de la coupe jouée ensuite."
      className="lg:col-span-2"
      flush
    >
      <ul className="divide-y divide-border/60">
        {rows.map((row) => (
          <li key={row.norm} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm", row.norm === overview.view.ourNorm && "bg-accent/10")}>
            <span className="w-12 shrink-0 text-xs text-ink-subtle tabular-nums">
              {row.challenge ? rankFr(row.challenge.rank) : "—"}
            </span>
            <span className="min-w-0 flex-1">
              <TeamName row={row} ourNorm={overview.view.ourNorm} />
              <span className="block text-xs text-ink-muted tabular-nums">
                {/* Only the count (the owner: the ties below say how many were won), and the cup it led to. */}
                {row.stats.played} match{row.stats.played > 1 ? "s" : ""}
                {row.challenge?.cup ? ` · ${CUP_FR[row.challenge.cup]}` : ""}
              </span>
            </span>
            <FormStrip form={row.stats.form} />
            {/* The ties behind the letters (the owner: « il me faut le détail des confrontations »). */}
            {row.ties.length > 0 ? (
              <ul className="mt-1 w-full space-y-0.5 border-l-2 border-border/60 pl-3">
                {[...row.ties].reverse().map((tie) => (
                  <TieLine key={`${tie.date}-${tie.competition}`} tie={tie} teamNorm={row.norm} />
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** One tie from one team's side: « T2 · 29/09 · contre FC Hexagone · 3 – 2 », with its letter. */
function TieLine({ tie, teamNorm }: { tie: FsgtMatch; teamNorm: string }) {
  const isHome = normalizeTeamName(tie.home.name) === teamNorm;
  const opponent = isHome ? tie.away.name : tie.home.name;
  const letter = fsgtOutcomeFor(tie, teamNorm, normalizeTeamName);
  const round = /\b(T\d+)\s*$/.exec(tie.competition)?.[1] ?? fsgtRoundFr(tie.competition);
  let score: string;
  if (tie.result.kind === "played") {
    const own = isHome ? tie.result.home : tie.result.away;
    const other = isHome ? tie.result.away : tie.result.home;
    const marks = [tie.result.homeMark, tie.result.awayMark];
    score = `${own} – ${other}${marks.includes("F") ? " forf." : marks.includes("P") ? " pén." : ""}`;
  } else {
    score = tie.result.kind === "exempt" ? "exempt" : "à venir";
  }
  return (
    <li className="flex items-center gap-2 text-xs">
      <span className="w-6 shrink-0 font-semibold text-ink-muted">{round}</span>
      <span className="w-11 shrink-0 text-ink-subtle tabular-nums">{fsgtDayFr(tie.date).slice(0, 5)}</span>
      <span className="min-w-0 flex-1 truncate text-ink">
        {isHome ? "contre" : "à"} {opponent}
      </span>
      <span className="shrink-0 font-mono whitespace-nowrap text-ink tabular-nums">{score}</span>
      <span className="w-5 shrink-0 text-right">
        {letter ? (
          <Badge variant={letter === "V" ? "success" : letter === "D" ? "danger" : "neutral"} solid aria-hidden>
            {letter}
          </Badge>
        ) : null}
      </span>
    </li>
  );
}

/**
 * A knockout cup: its whole draw, then the group's teams in it with their ties. The draw is one column
 * per stage, a phone's width each, snapping as it is swiped (the owner: « une colonne pour les 32e, en
 * scrollant vers le bas j'ai tous les matches, si je swipe à droite j'arrive sur la colonne 16e ») —
 * not a canvas to pan around. The next column peeks in at the edge, so the swipe is there to be found.
 */
function Knockout({ overview }: { overview: FsgtOverview }) {
  const linked = new Set(overview.teams.map((row) => row.norm));
  const columns = overview.bracket ?? [];
  // The group's teams still in go first, above the draw (the owner); the knocked-out ones after it.
  const isOut = (row: GroupTeamRow) => row.ties.some((tie) => fsgtOutcomeFor(tie, row.norm, normalizeTeamName) === "D");
  const stillIn = overview.teams.filter((row) => !isOut(row));
  const out = overview.teams.filter(isOut);
  return (
    <>
      {stillIn.length > 0 ? <KnockoutTeams rows={stillIn} ourNorm={overview.view.ourNorm} /> : null}
      <section aria-label="Le tableau" className="space-y-2 lg:col-span-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold text-ink">Le tableau</h2>
          {columns.length > 1 ? <p className="text-xs text-ink-subtle">Glisse vers la droite pour les tours suivants</p> : null}
        </div>
        {columns.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">Le tableau de cette coupe n’a pas pu être lu sur le site de la FSGT.</p>
          </Card>
        ) : (
          <ol className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2">
            {columns.map((column) => (
              <li key={column.label} className="w-[88%] shrink-0 snap-start sm:w-80" aria-label={column.label}>
                <Card
                  title={column.label}
                  description={
                    column.groupId === null
                      ? "Tirage à venir"
                      : `${column.ties.length} match${column.ties.length > 1 ? "s" : ""}`
                  }
                  flush
                >
                  {column.ties.length > 0 ? (
                    <ul className="divide-y divide-border/60">
                      {column.ties.map((tie) => {
                        const ours = [tie.home.name, tie.away.name].some((name) => normalizeTeamName(name) === overview.view.ourNorm);
                        return (
                          <li
                            key={`${tie.tieNumber}-${tie.home.name}`}
                            className={cn("px-4 py-2.5 text-sm", ours && "bg-accent/10")}
                            aria-current={ours ? "true" : undefined}
                          >
                            <p className="mb-1 text-xs text-ink-subtle tabular-nums">
                              {tie.tieNumber ?? null}
                              {tie.tieNumber ? " · " : null}
                              {fsgtDayFr(tie.date)}
                            </p>
                            <ScoreLines match={tie} ourNorm={overview.view.ourNorm} linked={linked} />
                          </li>
                        );
                      })}
                    </ul>
                  ) : column.groupId !== null ? (
                    <p className="px-4 pb-4 text-sm text-ink-muted">Aucun match lu sur cette page.</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ol>
        )}
      </section>
      {out.length > 0 ? <KnockoutTeams rows={out} ourNorm={overview.view.ourNorm} /> : null}
      {overview.teams.length === 0 ? (
        <Card title="Les équipes de la poule" className="lg:col-span-2">
          <p className="text-sm text-ink-muted">Aucune équipe de la poule n’y joue.</p>
        </Card>
      ) : null}
    </>
  );
}

/** Some of the group's teams in a knockout, each with its ties, and whether it is still in. */
function KnockoutTeams({ rows, ourNorm }: { rows: GroupTeamRow[]; ourNorm: string | null }) {
  return (
    <div className="space-y-6 lg:col-span-2 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
      {rows.map((row) => {
        const out = row.ties.some((tie) => fsgtOutcomeFor(tie, row.norm, normalizeTeamName) === "D");
        return (
          <Card key={row.norm} title={<TeamName row={row} ourNorm={ourNorm} />} description={out ? "Éliminé" : "Encore en course"} flush>
            <ul className="divide-y divide-border/60">
              {row.ties.map((match) => (
                <li key={`${match.date}-${match.competition}`} className="py-0.5">
                  <p className="px-4 pt-2 text-xs font-semibold text-ink-muted">{fsgtRoundFr(match.competition)}</p>
                  <ul>
                    <MatchLine match={match} ourNorm={ourNorm} />
                  </ul>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

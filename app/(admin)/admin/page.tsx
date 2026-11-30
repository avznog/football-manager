/**
 * `/admin` — every team of the instance, and « Nouvelle équipe » (decision 235).
 *
 * Each team says how alive it is (members, matches, the last one played) and carries the three
 * things the super admin does to a team: **open** it (the active-team cookie, through `switchTeam`,
 * with the administrator banner if he is not a member), **archive** it or bring it back, and
 * **delete** it, behind its own confirmation page.
 */

import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageContainer } from "@/components/ui/page-container";
import { setTeamArchived } from "@/lib/admin/actions";
import { teamSummaryFr } from "@/lib/admin/labels";
import { type AdminTeam, listTeamsForAdmin } from "@/lib/admin/queries";
import { switchTeam } from "@/lib/auth/actions";
import { pluralize } from "@/lib/calendar/labels";
import { CreateTeamForm } from "./_components/create-team-form";
import { requireSuperAdmin } from "@/lib/auth/dal";

export const metadata = { title: "Administration — équipes" };

export default async function AdminTeamsPage() {
  await requireSuperAdmin();
  const teams = await listTeamsForAdmin();
  const archived = teams.filter((team) => team.archivedOn !== null).length;

  return (
    <PageContainer
      width="wide"
      className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-6 lg:space-y-0"
    >
      <header className="space-y-1 lg:col-span-2">
        <h1 className="text-xl font-bold tracking-tight text-ink md:text-2xl md:leading-tight">
          Équipes
        </h1>
        <p className="text-sm text-ink-muted">
          {pluralize(teams.length, "équipe")}
          {archived > 0 ? `, dont ${pluralize(archived, "archivée")}` : ""}.
        </p>
      </header>

      <div className="lg:col-start-2 lg:row-start-2">
        <CreateTeamForm />
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        {teams.length === 0 ? (
          <Card>
            <p className="text-sm text-ink-muted">
              Aucune équipe pour l’instant. Crée la première : tu recevras un code à envoyer à son
              coach.
            </p>
          </Card>
        ) : (
          <Card flush>
            <ul className="divide-y divide-border/60">
              {teams.map((team) => (
                <TeamRow key={team.id} team={team} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}

function TeamRow({ team }: { team: AdminTeam }) {
  const isArchived = team.archivedOn !== null;

  return (
    <li
      aria-label={team.name}
      className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:gap-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {team.crestUrl ? (
          // A `data:` URL re-encoded in the browser (decision 054): nothing for `next/image` to do.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={team.crestUrl}
            alt=""
            width={40}
            height={40}
            className="size-10 shrink-0 rounded-md object-contain"
          />
        ) : (
          <Avatar name={team.name} color={team.primaryColor} />
        )}
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-base font-semibold text-ink">
            <span className="truncate">{team.name}</span>
            {isArchived ? <Badge variant="warning">Archivée le {team.archivedOn}</Badge> : null}
          </p>
          <p className="truncate font-mono text-xs text-ink-subtle">{team.slug}</p>
          <p className="text-sm text-ink-muted">
            {teamSummaryFr(team.activeMembers, team.matches)}
            {team.lastMatchOn ? ` · dernier match le ${team.lastMatchOn}` : ""}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 md:shrink-0">
        <form action={switchTeam}>
          <input type="hidden" name="teamId" value={team.id} />
          <Button type="submit" variant="secondary" size="sm">
            Ouvrir
          </Button>
        </form>
        <form action={setTeamArchived}>
          <input type="hidden" name="teamId" value={team.id} />
          <input type="hidden" name="archived" value={isArchived ? "false" : "true"} />
          <Button type="submit" variant="ghost" size="sm">
            {isArchived ? "Désarchiver" : "Archiver"}
          </Button>
        </form>
        <Link
          href={`/admin/equipes/${team.id}/supprimer`}
          className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-danger hover:bg-danger/10"
        >
          Supprimer
        </Link>
      </div>
    </li>
  );
}

/**
 * « Supprimer l’équipe » — the confirmation, after « Supprimer le match » (decision 191).
 *
 * Same three rules: it **names what goes, counted** (`teamDeletionWarningFr`), because a quantity
 * makes somebody stop where a category does not; it is a **plain form**, so it works without
 * JavaScript and the way out is a plain link; and it is behind the `/admin` layout's guard, with
 * `deleteTeam` checking `team:delete` again (invariant 4).
 *
 * Archiving is offered next to it on purpose: it is what the super admin usually means, and it can
 * be undone.
 */

import Link from "next/link";
import { notFound } from "next/navigation";

import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageContainer } from "@/components/ui/page-container";
import { deleteTeam } from "@/lib/admin/actions";
import { teamDeletionWarningFr } from "@/lib/admin/labels";
import { getTeamDeletionHolds, getTeamForAdmin } from "@/lib/admin/queries";
import { requireSuperAdmin } from "@/lib/auth/dal";

export const metadata = { title: "Supprimer l’équipe" };

export default async function DeleteTeamPage({
  params,
}: PageProps<"/admin/equipes/[id]/supprimer">) {
  await requireSuperAdmin();
  const { id } = await params;
  // Not a uuid is not a team: say 404 rather than let Postgres refuse the cast.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const team = await getTeamForAdmin(id);
  if (!team) notFound();
  const holds = await getTeamDeletionHolds(team.id);

  return (
    <PageContainer width="form" className="space-y-4">
      <header className="space-y-1">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          ← Équipes
        </Link>
        <h1 className="text-xl font-bold tracking-tight text-ink md:text-2xl md:leading-tight">
          Supprimer l’équipe
        </h1>
        <p className="text-sm text-ink-muted">
          {team.name} · <span className="font-mono">{team.slug}</span>
        </p>
      </header>

      <Card title="Ce qui disparaît" description={teamDeletionWarningFr(holds)}>
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">
            Il n’y a pas de retour en arrière. Pour la mettre de côté sans rien perdre, archive-la
            plutôt depuis la liste.
          </p>
          <form action={deleteTeam}>
            <input type="hidden" name="teamId" value={team.id} />
            <Button type="submit" variant="danger" fullWidth className="lg:w-auto">
              Supprimer définitivement
            </Button>
          </form>
          <ButtonLink href="/admin" variant="ghost" fullWidth className="lg:w-auto">
            Annuler
          </ButtonLink>
        </div>
      </Card>
    </PageContainer>
  );
}

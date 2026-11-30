/**
 * The guard and the shell of `/admin`, the super admin's area (decision 235).
 *
 * **Outside the team guard on purpose.** Every other screen goes through `requireTeamContext`, which
 * sends a user with no team to `/rejoindre` (invariant 5). The super admin is the one exception: the
 * instance he administers is not one team, and a freshly bootstrapped one has none at all — which is
 * exactly when he needs this screen. So this layout asks only for an actor, and then for
 * `platform:read`, which nobody else passes.
 *
 * `notFound()` rather than a refusal, like every coach-only route (decision 026): a 403 would tell a
 * curious player that the page exists.
 *
 * Its own shell rather than `AppShell`: the tabs down there are a team's (calendrier, équipe…), and
 * there may be no team to show them for. The way back into one is « Revenir à … » below the content.
 */

import Link from "next/link";
import { notFound } from "next/navigation";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth/actions";
import { can } from "@/lib/auth/can";
import { getActiveTeam, requireActor } from "@/lib/auth/dal";
import { AdminNav } from "./admin/_components/admin-nav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  if (!can(actor, "platform:read", { teamId: "" })) notFound();

  const team = await getActiveTeam();

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:ring-1 focus:ring-border"
      >
        Aller au contenu
      </a>

      <header className="safe-pt sticky top-0 z-40 border-b border-border/60 bg-surface">
        <div className="mx-auto flex w-full max-w-wide flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 md:px-6">
          <p className="flex min-h-11 flex-1 items-center text-base font-semibold text-ink md:flex-none">
            Administration
          </p>
          <div className="md:order-last md:ml-auto">
            <ThemeToggle compact />
          </div>
          <AdminNav />
        </div>
      </header>

      <main
        id="contenu"
        className="mx-auto w-full max-w-wide flex-1 px-4 pt-4 pb-10 md:px-6 md:pt-6"
      >
        {children}

        <footer className="mt-10 flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
          {team ? (
            <Link
              href="/calendrier"
              className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
            >
              ← Revenir à {team.name}
            </Link>
          ) : null}
          <form action={logout} className="ml-auto">
            <Button type="submit" variant="ghost" size="sm">
              Se déconnecter
            </Button>
          </form>
        </footer>
      </main>
    </div>
  );
}

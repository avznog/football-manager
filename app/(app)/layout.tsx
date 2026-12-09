/**
 * The guard for everything inside the application.
 *
 * `requireTeamContext()` is the real check (`proxy.ts` only sniffs a cookie): it redirects to
 * `/connexion` without a session and to `/rejoindre` without a team, which is invariant 5 in
 * `CLAUDE.md` — a user with no team sees nothing but the join screen.
 *
 * Every page under this layout can therefore assume a signed-in member of a real team. It
 * still has to call `can()` before mutating anything (invariant 4): being here proves
 * membership, not permission.
 *
 * The one reader who is here without a membership is the super admin who opened a team from
 * `/admin` (decision 235); the shell says so on every screen.
 */

import { AppShell } from "@/components/nav/app-shell";
import { requireTeamContext, requireUser } from "@/lib/auth/dal";
import { getFsgtLink } from "@/lib/fsgt/queries";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Both are `cache()`d and share the same session lookup, so this is one round trip.
  const [{ team }, user] = await Promise.all([requireTeamContext(), requireUser()]);
  const fsgt = await getFsgtLink(team.id);

  return (
    <AppShell
      team={{ name: team.name, crestUrl: team.crestUrl, primaryColor: team.primaryColor }}
      user={{ displayName: user.displayName }}
      isCoach={team.isCoach}
      isSuperAdmin={user.isSuperAdmin}
      // A super admin opened this team from `/admin` without belonging to it (decision 235).
      adminView={team.membershipId === null}
      hasFsgt={fsgt !== null}
    >
      {children}
    </AppShell>
  );
}

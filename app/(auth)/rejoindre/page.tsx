import Link from "next/link";

import { getCurrentUser } from "@/lib/auth/dal";
import { hasArchivedMembership } from "@/lib/team/queries";
import { JoinWithExistingAccountForm, JoinWithNewAccountForm } from "./join-form";

export const metadata = { title: "Rejoindre une équipe" };

/**
 * Two situations land here (decision 008):
 *  - a stranger with an invite code, who creates their account and joins in one step;
 *  - a signed-in player with no team, or joining a second one — they only type the code.
 *
 * It used to carry a third: the super admin of a brand-new instance created the first team here and
 * became its coach (decision 052). Creating a team is `/admin`'s now, without making him a member
 * (decision 235), and a super admin with no team is sent there rather than here — so this screen
 * offers creation to nobody. He can still reach it to join a team with a code like anybody else.
 *
 * A member whose only team was archived lands here too, through invariant 5, and is told so: being
 * greeted like a stranger, the morning after his team disappeared, says nothing true.
 *
 * The code can also come from the invite link the coach shares on WhatsApp, as `?code=`.
 */
export default async function JoinPage({ searchParams }: PageProps<"/rejoindre">) {
  const [user, { code }] = await Promise.all([getCurrentUser(), searchParams]);
  const prefilledCode = typeof code === "string" ? code : "";
  const archived = user ? await hasArchivedMembership(user.id) : false;

  return (
    <div className="rounded-2xl border border-border/60 bg-surface p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-ink">Rejoindre une équipe</h2>

      {user ? (
        <>
          {archived ? (
            <p className="mt-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
              Ton équipe a été archivée.
            </p>
          ) : null}
          <p className="mt-3 mb-6 text-sm text-ink-muted">
            Salut {user.displayName} ! Entre le code d’invitation envoyé par ton coach.
          </p>
          <JoinWithExistingAccountForm prefilledCode={prefilledCode} />
          {user.isSuperAdmin ? (
            <p className="mt-6 border-t border-border/60 pt-4 text-sm text-ink-muted">
              Les équipes se créent depuis{" "}
              <Link href="/admin" className="font-medium text-accent underline">
                l’administration
              </Link>
              .
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-1 mb-6 text-sm text-ink-muted">
            Ton coach t’a envoyé un code d’invitation. Choisis tes identifiants, et c’est parti.
          </p>
          <JoinWithNewAccountForm prefilledCode={prefilledCode} />

          <p className="mt-6 border-t border-border/60 pt-4 text-sm text-ink-muted">
            Tu as déjà un compte ?{" "}
            <Link href="/connexion" className="font-medium text-accent underline">
              Se connecter
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

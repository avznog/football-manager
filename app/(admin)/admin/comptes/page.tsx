/**
 * `/admin/comptes` — every account of the instance, its teams and roles, and a password reset for any
 * of them (decision 235). The search is a plain GET form, so it works without JavaScript and the
 * address says what is being looked at.
 *
 * Never a hash: `listUsersForAdmin` names its columns one by one.
 */

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageContainer } from "@/components/ui/page-container";
import { roleLabelFr } from "@/lib/admin/labels";
import { ADMIN_USERS_LIMIT, type AdminUser, listUsersForAdmin } from "@/lib/admin/queries";
import { pluralize } from "@/lib/calendar/labels";
import { ResetPasswordForm } from "../_components/reset-password-form";
import { requireSuperAdmin } from "@/lib/auth/dal";

export const metadata = { title: "Administration — comptes" };

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/comptes">) {
  await requireSuperAdmin();
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const accounts = await listUsersForAdmin(search);

  return (
    <PageContainer width="wide" className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight text-ink md:text-2xl md:leading-tight">
          Comptes
        </h1>
        <p className="text-sm text-ink-muted">
          {search
            ? `${pluralize(accounts.length, "compte")} pour « ${search} ».`
            : `${pluralize(accounts.length, "compte")}.`}
          {accounts.length === ADMIN_USERS_LIMIT ? ` Seuls les ${ADMIN_USERS_LIMIT} premiers sont affichés.` : ""}
        </p>
      </header>

      <form role="search" action="/admin/comptes" className="flex gap-2 md:max-w-lg">
        <label htmlFor="admin-search" className="sr-only">
          Chercher un compte
        </label>
        <Input
          id="admin-search"
          type="search"
          name="q"
          defaultValue={search}
          placeholder="Nom ou identifiant"
          autoComplete="off"
        />
        <Button type="submit" variant="secondary">
          Chercher
        </Button>
      </form>

      {accounts.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">Aucun compte ne correspond.</p>
        </Card>
      ) : (
        <Card flush>
          <ul className="divide-y divide-border/60">
            {accounts.map((account) => (
              <UserRow key={account.id} account={account} />
            ))}
          </ul>
        </Card>
      )}
    </PageContainer>
  );
}

function UserRow({ account }: { account: AdminUser }) {
  return (
    <li
      aria-label={account.displayName}
      className="flex flex-col gap-3 px-4 py-4 lg:flex-row lg:items-start lg:gap-6"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Avatar name={account.displayName} size="sm" />
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-1.5 text-base font-semibold text-ink">
            <span className="truncate">{account.displayName}</span>
            {account.isSuperAdmin ? <Badge variant="accent">Super admin</Badge> : null}
          </p>
          <p className="truncate text-sm text-ink-subtle">@{account.username}</p>
          {account.teams.length === 0 ? (
            <p className="text-sm text-ink-muted">Dans aucune équipe.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5" aria-label="Équipes">
              {account.teams.map((team) => (
                <li key={team.teamId}>
                  <Badge variant={team.archived ? "warning" : "neutral"}>
                    {team.name} · {roleLabelFr(team.role)}
                    {team.archived ? " · archivée" : ""}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <details className="group rounded-xl border border-border bg-surface-2/50 px-4 py-1 lg:w-96 lg:shrink-0">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-accent">
          <span aria-hidden="true" className="transition-transform group-open:rotate-90">
            ›
          </span>
          Réinitialiser le mot de passe
        </summary>
        <div className="pt-1 pb-3">
          <ResetPasswordForm userId={account.id} displayName={account.displayName} />
        </div>
      </details>
    </li>
  );
}

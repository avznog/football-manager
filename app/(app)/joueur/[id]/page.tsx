/**
 * A player's profile: identity, preferred positions, jersey number, injuries.
 *
 * Readable by every member of the team (`team:read`), editable by the player themselves and by a
 * coach. Every decision below is taken by `can()` — the page only chooses what to render from it,
 * and the Server Actions re-check it anyway (`CLAUDE.md`, invariant 4).
 *
 * `params` is a Promise in Next 16 and `PageProps<"/joueur/[id]">` comes from `next typegen`
 * (`docs/NEXTJS16.md`). A membership id from another team, or one that does not exist, is a 404:
 * `getPlayerProfile` scopes its query by team, so nothing leaks.
 */

import { notFound } from "next/navigation";
import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageContainer } from "@/components/ui/page-container";
import { can } from "@/lib/auth/can";
import { requireTeamContext } from "@/lib/auth/dal";
import { formatDateFr, injuryStatus, parisDate } from "@/lib/player/injury";
import { noPlayerSheetTitleFr, removeMemberCardFr } from "@/lib/player/labels";
import { positionsSignature } from "@/lib/player/positions";
import { getTeamFormation } from "@/lib/formation/queries";
import { getPlayerProfile } from "@/lib/player/queries";
import { shirtNameValueFr } from "@/lib/player/shirt";
import { removeMember, setMemberRole } from "@/lib/team/actions";
import { coachPasswordResetRefusalFr } from "@/lib/team/password-reset";
import { getPasswordResetTarget } from "@/lib/team/queries";
import { InjuriesCard } from "../_components/injuries-card";
import { JerseyForm } from "../_components/jersey-form";
import { ResetPasswordCard } from "../_components/reset-password-card";
import { ShirtNameForm } from "../_components/shirt-name-form";
import { PositionsEditor } from "../_components/positions-editor";
import { PlayerStatsCard } from "../_components/stats-card";

export async function generateMetadata({ params }: PageProps<"/joueur/[id]">) {
  const [{ team }, { id }] = await Promise.all([requireTeamContext(), params]);
  // `getPlayerProfile` is `cache()`d, so this costs nothing extra: the page reuses the result.
  const profile = await getPlayerProfile(team.id, id);
  return { title: profile ? profile.displayName : "Joueur introuvable" };
}

export default async function PlayerPage({ params }: PageProps<"/joueur/[id]">) {
  const [{ actor, team }, { id }] = await Promise.all([requireTeamContext(), params]);
  const [profile, formation] = await Promise.all([
    getPlayerProfile(team.id, id),
    getTeamFormation(team.id),
  ]);
  if (!profile) notFound();

  const isSelf = team.membershipId === profile.membershipId;
  const context = { teamId: team.id, targetMemberId: profile.membershipId };
  // The coach's, and only the coach's (decision 163): `profile:editPositions` is a coach action, so a
  // coach edits any player's card and everybody else — the player himself included — reads it.
  const canEditPositions = can(actor, "profile:editPositions", context);
  const canEditJersey = can(actor, "member:update", context);
  // The flocage is not the number: « MOMO » agrees with nothing and nobody, so the player owns his
  // own, and the coach may still type one for a teammate.
  const canEditShirtName =
    can(actor, "profile:editShirtName", context) || can(actor, "member:update", context);
  const canManageInjuries = can(actor, "injury:declare", context);
  // The two squad-administration controls. They used to sit on every row of `/equipe`, where
  // « Nommer coach » + « Retirer » took 200 px of a 390 px row and pushed the names to « Tho… ».
  // They belong to one member, so they live on that member's page and the list is left to reading.
  const canAppointCoach = can(actor, "team:appointCoach", context);
  const canRemove = can(actor, "member:remove", context);
  // A teammate's password (decision 247): `can()` already refuses it on himself. Whether the account
  // is only this team's is a fact about the target (decision 233), so it is read only when `can()`
  // says yes. The super admin's account gets no card at all; one shared with another team gets the
  // sentence saying who can change it, rather than a form that would be refused.
  const passwordTarget =
    !isSelf && can(actor, "member:resetPassword", context)
    ? await getPasswordResetTarget(team.id, profile.membershipId)
    : null;
  const passwordRefusal =
    passwordTarget && !passwordTarget.isSuperAdmin
      ? coachPasswordResetRefusalFr(actor.isSuperAdmin, passwordTarget)
      : null;
  const showPassword = passwordTarget !== null && !passwordTarget.isSuperAdmin;
  const showRemoval = canRemove && !isSelf && !profile.isLastCoach;

  const today = parisDate(new Date());
  const status = injuryStatus(profile.injuries, today);
  // The card below used to be one string promising « le joueur » would lose his availabilities and
  // his convocations — neither of which a member of the encadrement has ever had, and the demo team
  // has such a member. What the removal actually takes away is now derived (decision NNN).
  const removal = removeMemberCardFr(profile.displayName, profile.isPlayer);

  /*
   * Desktop (decision 230), `lg:`/`2xl:` only. A player's page is three things a reader looks at
   * together — where he plays (the pitch), who he is (fiche, injuries) and what he has done (stats) —
   * so from `lg:` the pitch is a column of its own beside the fiche, and from `2xl:` the stats take a
   * third column instead of sitting under everything. Not `xl:`: at 1440 px the content is ~1 100 px
   * wide, and a third column folded the fiche's labels onto three lines. Rows are explicit so the
   * phone order stands.
   * A member of the encadrement has no pitch and no stats: his two cards simply sit side by side.
   */
  const layout = profile.isPlayer
    ? {
        page: "lg:grid-cols-[26rem_minmax(0,1fr)] 2xl:grid-cols-[26rem_minmax(0,1fr)_minmax(0,1fr)]",
        positions: "lg:col-start-1 lg:row-span-4 lg:row-start-3",
        fiche: "lg:col-start-2 lg:row-start-3",
        injuries: "lg:col-start-2 lg:row-start-4",
        stats: "lg:col-start-2 lg:row-start-5 2xl:col-start-3 2xl:row-span-3 2xl:row-start-3",
        removal: "lg:col-start-2 lg:row-start-6 2xl:row-start-5",
      }
    : {
        page: "lg:grid-cols-2",
        positions: "",
        fiche: "lg:col-start-1 lg:row-start-3",
        injuries: "lg:col-start-2 lg:row-start-3",
        stats: "",
        removal: "lg:col-start-1 lg:row-start-4",
      };

  return (
    <PageContainer
      width="wide"
      className={`space-y-6 lg:grid lg:items-start lg:gap-6 lg:space-y-0 ${layout.page}`}
    >
      <p className="text-sm lg:col-span-full">
        <Link
          href="/equipe"
          className="inline-flex min-h-11 items-center text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          ← Effectif
        </Link>
      </p>

      <header className="flex items-center gap-4 lg:col-span-full">
        <Avatar name={profile.displayName} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold tracking-tight text-ink md:text-2xl md:leading-tight">
            {profile.jerseyNumber !== null ? (
              <span className="mr-2 font-mono text-lg text-ink-subtle tabular-nums">
                {profile.jerseyNumber}
              </span>
            ) : null}
            {profile.displayName}
          </h1>
          <p className="truncate text-sm text-ink-subtle">@{profile.username}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {profile.role === "coach" ? <Badge variant="accent">coach</Badge> : null}
            {profile.isPlayer ? (
              <Badge variant="neutral">joueur</Badge>
            ) : (
              <Badge variant="neutral">encadrement</Badge>
            )}
            {status.injured ? <Badge variant="danger">blessé</Badge> : null}
            {isSelf ? <Badge variant="neutral">c’est toi</Badge> : null}
          </div>
        </div>
      </header>

      {profile.isPlayer ? (
        // A wrapper carrying the desktop placement only; on the phone it is a block around one card.
        <div className={layout.positions}>
          <PositionsEditor
            // Remounted when the stored positions change, so a save (or somebody else's) resets the
            // local selection instead of leaving a stale « non enregistré ».
            key={positionsSignature(profile.positions)}
            teamId={team.id}
            slots={formation?.slots ?? []}
            memberId={profile.membershipId}
            positions={profile.positions}
            canEdit={canEditPositions}
          />
        </div>
      ) : null}

      <Card title="Fiche" className={layout.fiche}>
        {/* The maillot, as two fields and two permissions: the coach hands out the number, which has
            to be unique in the squad, and the flocage belongs to the man whose back it is printed on
            (decision 104). Hence two forms rather than one — whoever may change only one of them
            sees the other as a sentence. */}
        <div className="space-y-4">
          {canEditJersey ? (
            <JerseyForm
              teamId={team.id}
              memberId={profile.membershipId}
              jerseyNumber={profile.jerseyNumber}
              isPlayer={profile.isPlayer}
            />
          ) : (
            <p className="text-sm text-ink">
              Numéro de maillot&nbsp;:{" "}
              <strong className="font-mono tabular-nums">
                {profile.jerseyNumber ?? "non attribué"}
              </strong>
              {isSelf ? (
                <span className="block text-sm text-ink-muted">
                  Les numéros sont attribués par le coach&nbsp;: demande-lui si tu veux changer.
                </span>
              ) : null}
            </p>
          )}

          {canEditShirtName ? (
            <ShirtNameForm
              teamId={team.id}
              memberId={profile.membershipId}
              shirtName={profile.shirtName}
              isPlayer={profile.isPlayer}
              isSelf={isSelf}
            />
          ) : (
            /* « aucun », never a dash: most members have no flocage and that is not a gap in the
               data. The value is uppercased for display only — `shirtNameValueFr`. */
            <p className="text-sm text-ink">
              Nom sur le maillot&nbsp;:{" "}
              <strong className="font-mono">{shirtNameValueFr(profile.shirtName)}</strong>
            </p>
          )}
        </div>

        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-2">
            <dt className="text-ink-muted">Rôle</dt>
            <dd className="flex items-center gap-2 text-ink">
              {/* Not simply « Coach » or « Joueur »: demoting a member of the encadrement would
                  otherwise label them « Joueur » next to their own « encadrement » badge. */}
              {profile.role === "coach" ? "Coach" : profile.isPlayer ? "Joueur" : "Encadrement"}
              {canAppointCoach && !profile.isLastCoach ? (
                /* A plain form, like the rest of this page: it works with no JavaScript, and there
                   is no client state to hold — the button's own label is the whole question. */
                <form action={setMemberRole}>
                  <input type="hidden" name="teamId" value={team.id} />
                  <input type="hidden" name="memberId" value={profile.membershipId} />
                  <input
                    type="hidden"
                    name="role"
                    value={profile.role === "coach" ? "player" : "coach"}
                  />
                  <Button type="submit" variant="ghost" size="sm">
                    {profile.role === "coach" ? "Retirer coach" : "Nommer coach"}
                  </Button>
                </form>
              ) : null}
            </dd>
          </div>
          <div className="flex justify-between gap-3 sm:justify-start sm:gap-2">
            <dt className="text-ink-muted">Dans l’équipe depuis</dt>
            <dd className="text-ink">{formatDateFr(profile.joinedOn)}</dd>
          </div>
        </dl>

        {canAppointCoach && profile.isLastCoach ? (
          <p className="mt-2 text-xs text-ink-subtle">
            Seul coach de l’équipe&nbsp;: nomme quelqu’un d’autre avant de changer son rôle ou de le
            retirer de l’effectif.
          </p>
        ) : null}
      </Card>

      {profile.isPlayer ? (
        <div className={layout.injuries}>
          <InjuriesCard
            teamId={team.id}
            memberId={profile.membershipId}
            injuries={profile.injuries}
            today={today}
            canManage={canManageInjuries}
            isSelf={isSelf}
          />
        </div>
      ) : (
        /* Not « Fiche joueur »: the one sentence under that heading says this member is not one. */
        <Card title={noPlayerSheetTitleFr()} className={layout.injuries}>
          <p className="text-sm text-ink-muted">
            Ce membre fait partie de l’encadrement&nbsp;: pas de postes ni de blessures à suivre.
          </p>
        </Card>
      )}

      {profile.isPlayer ? (
        <div className={layout.stats}>
          <PlayerStatsCard teamId={team.id} memberId={profile.membershipId} isSelf={isSelf} />
        </div>
      ) : null}

      {showPassword || showRemoval ? (
        // One grid cell for the two administrative cards, so the desktop placement stays one class.
        <div className={`space-y-6 ${layout.removal}`}>
          {showPassword ? (
            passwordRefusal ? (
              <Card title="Mot de passe">
                <p className="text-sm text-ink-muted">{passwordRefusal}</p>
              </Card>
            ) : (
              <ResetPasswordCard
                teamId={team.id}
                memberId={profile.membershipId}
                displayName={profile.displayName}
              />
            )
          ) : null}
          {showRemoval ? (
            <Card title={removal.titleFr} description={removal.descriptionFr}>
              {/* A plain form: no confirmation dialog to get wrong, and it works without JavaScript.
                  `removeMember` sets `left_at` and sends the coach back to the squad list — this page
                  would be a 404 on the next render.
    
                  It used to say « as with « Supprimer ce match » », and that is no longer the shape of
                  the other one: deleting a match destroys a déroulé and a dozen people's notes, so it
                  got a confirmation screen of its own (decision 191). Removing a member keeps every row
                  he is in — it is reversible in a way a deletion is not — so it stays one tap. */}
              <form action={removeMember}>
                <input type="hidden" name="teamId" value={team.id} />
                <input type="hidden" name="memberId" value={profile.membershipId} />
                <Button
                  type="submit"
                  variant="danger"
                  fullWidth
                  aria-label={removal.buttonFr}
                  className="lg:w-auto"
                >
                  {removal.buttonFr}
                </Button>
              </form>
            </Card>
          ) : null}
        </div>
      ) : null}
    </PageContainer>
  );
}

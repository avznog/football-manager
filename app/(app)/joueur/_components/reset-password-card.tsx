"use client";

/**
 * « Réinitialiser le mot de passe », on a teammate's profile — the coach's, never on himself
 * (decision 247).
 *
 * Closed by default: it is used a few times a season, and an open form with two password fields on
 * every player's page reads as something the coach is expected to fill in. One tap opens it.
 *
 * Both fields are `type="text"`, like the super admin's form in `/admin/comptes`: there is no email
 * (decision 008), so the coach dictates or sends what he typed, and he has to be able to read it back.
 * The second field is there for the same reason — nobody can log in to check it, and a typo would
 * lock the player out until he asks again.
 *
 * Success keeps the card open on a sentence saying what happened and what is left to do, because
 * the app sends the password to nobody: the coach has to.
 */

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/validation";
import { resetMemberPassword } from "@/lib/team/actions";

export type ResetPasswordCardProps = {
  teamId: string;
  memberId: string;
  displayName: string;
  className?: string;
};

export function ResetPasswordCard({
  teamId,
  memberId,
  displayName,
  className,
}: ResetPasswordCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <Card
      title="Mot de passe"
      description={`Si ${displayName} a oublié le sien, tu peux lui en donner un nouveau.`}
      className={className}
    >
      {!open ? (
        <Button
          type="button"
          variant="secondary"
          fullWidth
          className="lg:w-auto"
          onClick={() => setOpen(true)}
        >
          Réinitialiser le mot de passe
        </Button>
      ) : (
        // Unmounted on close, so reopening starts from empty fields and no stale « changé ».
        <ResetPasswordForm
          teamId={teamId}
          memberId={memberId}
          displayName={displayName}
          onClose={() => setOpen(false)}
        />
      )}
    </Card>
  );
}

function ResetPasswordForm({
  teamId,
  memberId,
  displayName,
  onClose,
}: Omit<ResetPasswordCardProps, "className"> & { onClose: () => void }) {
  const [state, action, pending] = useActionState(resetMemberPassword, undefined);
  const done = state !== undefined && "done" in state;
  const failed = state !== undefined && !("done" in state) ? state : undefined;

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="teamId" value={teamId} />
      <input type="hidden" name="memberId" value={memberId} />

      <Field
        htmlFor="reset-password"
        label="Nouveau mot de passe"
        hint={`${PASSWORD_MIN_LENGTH} caractères au moins. Ses sessions ouvertes seront fermées.`}
        error={failed?.fieldErrors?.password}
      >
        {(wiring) => (
          <Input
            id={wiring.id}
            aria-describedby={wiring.describedBy}
            invalid={wiring.invalid}
            name="password"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        )}
      </Field>

      <Field
        htmlFor="reset-password-confirmation"
        label="Confirme le mot de passe"
        error={failed?.fieldErrors?.confirmation}
      >
        {(wiring) => (
          <Input
            id={wiring.id}
            aria-describedby={wiring.describedBy}
            invalid={wiring.invalid}
            name="confirmation"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        )}
      </Field>

      {failed?.error ? (
        <p role="alert" className="text-sm text-danger">
          {failed.error}
        </p>
      ) : null}

      {done ? (
        <p role="status" className="text-sm text-success">
          Mot de passe de {displayName} changé, et ses sessions sont fermées. Transmets-lui le
          nouveau toi-même&nbsp;: l’application ne l’envoie à personne.
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" disabled={pending} fullWidth className="sm:w-auto">
          {pending ? "Enregistrement…" : "Changer le mot de passe"}
        </Button>
        <Button type="button" variant="ghost" fullWidth className="sm:w-auto" onClick={onClose}>
          {done ? "Fermer" : "Annuler"}
        </Button>
      </div>
    </form>
  );
}

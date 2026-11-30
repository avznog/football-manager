"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { resetUserPassword } from "@/lib/admin/actions";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/validation";

/**
 * Sets an account's password. There is no email (decision 008), so the super admin types one and
 * passes it on — which is why the field is `type="text"`: he has to be able to read back what he is
 * about to dictate. Every session of that account is dropped.
 */
export function ResetPasswordForm({ userId, displayName }: { userId: string; displayName: string }) {
  const [state, action] = useActionState(resetUserPassword, undefined);
  const done = state && "done" in state;
  const failed = state && !("done" in state) ? state : undefined;
  const fieldId = `password-${userId}`;

  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="userId" value={userId} />
      <Field
        htmlFor={fieldId}
        label={`Nouveau mot de passe de ${displayName}`}
        hint={`${PASSWORD_MIN_LENGTH} caractères au moins. Ses sessions ouvertes sont fermées.`}
        error={failed?.fieldErrors?.password ?? failed?.error}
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
      {done ? (
        <p role="status" className="text-sm text-success">
          Mot de passe changé. Donne-le-lui.
        </p>
      ) : null}
      <SubmitButton />
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" size="sm" disabled={pending}>
      {pending ? "Enregistrement…" : "Changer le mot de passe"}
    </Button>
  );
}

"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setTeamFsgt } from "@/lib/team/actions";

/**
 * Links the team to its FSGT Île-de-France championship (decision 245), for the « Championnat » page.
 * Coach only; `setTeamFsgt` re-checks (invariant 4). The coach pastes two links from
 * footfsgtidf.org; only their ids are kept. Both empty unlinks the team.
 */
export function FsgtSettings({
  teamId,
  teamLink,
  groupLink,
}: {
  teamId: string;
  teamLink: string | null;
  groupLink: string | null;
}) {
  const [state, action] = useActionState(setTeamFsgt, undefined);
  return (
    <Card
      title="Championnat FSGT"
      description="Pour la page Championnat : le classement et l’historique des adversaires, lus sur footfsgtidf.org."
    >
      {/* Keyed on what was typed: after a refusal React has reset the form, and the new default values
          only apply to freshly mounted inputs. */}
      <form
        key={`${state?.values?.fsgtTeam ?? teamLink}|${state?.values?.fsgtGroup ?? groupLink}`}
        action={action}
        className="space-y-4 md:max-w-form"
      >
        <input type="hidden" name="teamId" value={teamId} />
        {state?.error ? (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        ) : null}
        <Field htmlFor="fsgt-team" label="Le calendrier de ton équipe" error={state?.fieldErrors?.fsgtTeam}>
          {(wiring) => (
            <Input
              id={wiring.id}
              aria-describedby={wiring.describedBy}
              invalid={wiring.invalid}
              name="fsgtTeam"
              type="url"
              inputMode="url"
              defaultValue={state?.values?.fsgtTeam ?? teamLink ?? ""}
              placeholder="https://www.footfsgtidf.org/calendriers.php?e=…"
            />
          )}
        </Field>
        <Field htmlFor="fsgt-group" label="Ta poule de championnat" error={state?.fieldErrors?.fsgtGroup}>
          {(wiring) => (
            <Input
              id={wiring.id}
              aria-describedby={wiring.describedBy}
              invalid={wiring.invalid}
              name="fsgtGroup"
              type="url"
              inputMode="url"
              defaultValue={state?.values?.fsgtGroup ?? groupLink ?? ""}
              placeholder="https://www.footfsgtidf.org/calendriers.php?g=…"
            />
          )}
        </Field>
        <SaveButton />
      </form>
    </Card>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" disabled={pending} fullWidth className="md:w-auto md:min-w-40">
      {pending ? "Enregistrement…" : "Enregistrer les liens"}
    </Button>
  );
}

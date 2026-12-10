"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { updateTeam } from "@/lib/team/actions";
import { CrestField } from "./crest-field";

/**
 * Renaming the team, setting its two kit colours, and choosing its crest. Coach only; `updateTeam`
 * re-checks that (invariant 4) and takes the `teamId` from this form rather than from the active-team
 * cookie.
 *
 * None of the three is decoration: the discs on the pitch are drawn in the colours, the team header
 * carries the primary one (decision 011), and it shows the crest in place of the coloured disc as soon
 * as there is one. Until this card existed the colours could only be set at the moment the team was
 * created — which meant in practice never — and the crest could not be set at all.
 *
 * « Commentaires sur les notes » (decision 248) is here too: one team-wide switch, off by default. A
 * hidden `ratingCommentsField` says the form carried it, because an unticked checkbox posts nothing
 * and a tab opened before the switch existed must not turn it off.
 */
export function TeamSettings({
  teamId,
  name,
  crestUrl,
  primaryColor,
  secondaryColor,
  ratingCommentsEnabled,
}: {
  teamId: string;
  name: string;
  crestUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  ratingCommentsEnabled: boolean;
}) {
  const [state, action] = useActionState(updateTeam, undefined);

  return (
    <Card
      title="Réglages de l’équipe"
      description="Le nom, le blason, les couleurs du maillot — celles des joueurs sur le terrain — et les commentaires sur les notes."
    >
      {/* A form inside the 720 px « read » page: on desktop it keeps the 32rem of every form page
          (decision 227) rather than stretching a team name across the card. The phone is unchanged. */}
      <form action={action} className="space-y-4 md:max-w-form">
        <input type="hidden" name="teamId" value={teamId} />

        {state?.error ? (
          <p
            role="alert"
            className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {state.error}
          </p>
        ) : null}

        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Nom de l’équipe
          <input
            name="name"
            type="text"
            defaultValue={name}
            required
            maxLength={60}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          {state?.fieldErrors?.name ? (
            <span className="text-sm font-normal text-danger">{state.fieldErrors.name[0]}</span>
          ) : null}
        </label>

        <CrestField name={name} crestUrl={crestUrl} primaryColor={primaryColor} />
        {state?.fieldErrors?.crest ? (
          <p className="text-sm text-danger">{state.fieldErrors.crest[0]}</p>
        ) : null}

        <div className="flex flex-wrap gap-4">
          <ColorField
            label="Couleur principale"
            name="primaryColor"
            value={primaryColor}
            error={state?.fieldErrors?.primaryColor?.[0]}
          />
          <ColorField
            label="Couleur secondaire"
            name="secondaryColor"
            value={secondaryColor}
            error={state?.fieldErrors?.secondaryColor?.[0]}
          />
        </div>

        <label className="flex items-start gap-3 text-sm text-ink">
          <input type="hidden" name="ratingCommentsField" value="1" />
          <input
            name="ratingComments"
            type="checkbox"
            defaultChecked={ratingCommentsEnabled}
            className="mt-0.5 size-5 shrink-0 accent-accent"
          />
          <span className="space-y-0.5">
            <span className="block font-medium">Commentaires sur les notes</span>
            <span className="block text-ink-muted">
              Chaque joueur peut ajouter quelques mots à chaque note qu’il donne. Quand les moyennes
              sortent, toute l’équipe lit les commentaires et qui les a écrits, jamais la note.
            </span>
          </span>
        </label>

        <SaveButton />
      </form>
    </Card>
  );
}

/**
 * `<input type="color">` ignores padding and sizing rules in several mobile browsers, so it gets a
 * fixed square of its own rather than the full-width treatment the text inputs use.
 */
function ColorField({
  label,
  name,
  value,
  error,
}: {
  label: string;
  name: string;
  value: string;
  error?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
      {label}
      <input
        name={name}
        type="color"
        defaultValue={value}
        className="h-11 w-20 cursor-pointer rounded-lg border border-border bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      {error ? <span className="text-sm font-normal text-danger">{error}</span> : null}
    </label>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} fullWidth className="md:w-auto md:min-w-40">
      {pending ? "Enregistrement…" : "Enregistrer"}
    </Button>
  );
}

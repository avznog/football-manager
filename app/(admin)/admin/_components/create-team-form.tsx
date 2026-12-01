"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  BUILTIN_FORMATIONS,
  DEFAULT_FORMATION_LABEL,
  formationShortLabelFr,
} from "@/db/reference";
import { createTeamAsAdmin } from "@/lib/admin/actions";
import { INVITE_TTL_DAYS, formatInviteCode } from "@/lib/team/invite-code";

/**
 * « Nouvelle équipe ». The super admin is **not** made a member (decision 235): what he gets back is a
 * one-use coach code, to send to whoever will run the team. That person creates his account with it
 * — or types it in with the one he has — and arrives as its coach.
 */
export function CreateTeamForm() {
  const [state, action] = useActionState(createTeamAsAdmin, undefined);
  const created = state && "created" in state ? state.created : undefined;
  const failed = state && !("created" in state) ? state : undefined;

  return (
    <Card
      title="Nouvelle équipe"
      description="Tu n’en deviens pas membre : un code coach est créé pour celui qui la gérera."
    >
      {created ? (
        <div
          role="status"
          className="mb-4 space-y-1 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-success"
        >
          <p>
            <strong className="font-semibold">{created.name}</strong> est créée. Envoie ce code à son
            coach :
          </p>
          <p className="font-mono text-lg font-semibold tracking-widest">
            {formatInviteCode(created.code)}
          </p>
          <p>
            Une seule utilisation, valable {INVITE_TTL_DAYS} jours. Il se saisit sur « Rejoindre une
            équipe ».
          </p>
        </div>
      ) : null}

      <form action={action} className="space-y-4" noValidate>
        {failed?.error ? (
          <p role="alert" className="text-sm text-danger">
            {failed.error}
          </p>
        ) : null}

        <Field htmlFor="team-name" label="Nom de l’équipe" error={failed?.fieldErrors?.name}>
          {(wiring) => (
            <Input
              id={wiring.id}
              aria-describedby={wiring.describedBy}
              invalid={wiring.invalid}
              name="name"
              autoComplete="off"
              placeholder="FC des Deux-Ponts"
              required
            />
          )}
        </Field>

        <Field
          htmlFor="team-slug"
          label="Identifiant"
          optional
          hint="En minuscules et tirets. Laisse vide : il est tiré du nom."
          error={failed?.fieldErrors?.slug}
        >
          {(wiring) => (
            <Input
              id={wiring.id}
              aria-describedby={wiring.describedBy}
              invalid={wiring.invalid}
              name="slug"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="fc-deux-ponts"
            />
          )}
        </Field>

        <Field htmlFor="team-formation" label="Formation" error={failed?.fieldErrors?.formationLabel}>
          {(wiring) => (
            <Select
              id={wiring.id}
              aria-describedby={wiring.describedBy}
              invalid={wiring.invalid}
              name="formationLabel"
              defaultValue={DEFAULT_FORMATION_LABEL}
            >
              {BUILTIN_FORMATIONS.map((formation) => (
                <option key={formation.label} value={formation.label}>
                  {formationShortLabelFr(formation.label)}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <div className="flex flex-wrap gap-6">
          <ColorField label="Couleur principale" name="primaryColor" value="#1f6feb" />
          <ColorField label="Couleur secondaire" name="secondaryColor" value="#ffffff" />
        </div>

        <CreateButton />
      </form>
    </Card>
  );
}

/** The same square swatch as the team settings on `/equipe`. */
function ColorField({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
      {label}
      <input
        name={name}
        type="color"
        defaultValue={value}
        className="h-11 w-20 cursor-pointer rounded-lg border border-border bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
    </label>
  );
}

function CreateButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} fullWidth className="lg:w-auto">
      {pending ? "Création…" : "Créer l’équipe"}
    </Button>
  );
}

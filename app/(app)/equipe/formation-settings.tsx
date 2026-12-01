"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { formationShortLabelFr, positionLabelFr } from "@/db/reference";
import { Pitch, PitchPoint } from "@/components/pitch";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { setTeamFormation } from "@/lib/team/actions";

export type FormationOption = {
  id: string;
  label: string;
  descriptionFr: string | null;
  slots: { id: string; positionCode: string; x: number; y: number; sort: number }[];
};

/**
 * The team's formation, chosen among the four built-ins (decision 239). Coach only; `setTeamFormation`
 * re-checks that (invariant 4).
 *
 * Choosing is two steps on purpose: tapping a shape only selects it and says what will follow — the
 * upcoming compositions move, the played matches do not — and « Passer en … » is what changes it.
 * Shapes are named as the team names them, without the goalkeeper: « 3-2-1 ».
 */
export function FormationSettings({
  teamId,
  currentId,
  options,
  upcomingMatches,
}: {
  teamId: string;
  currentId: string;
  options: readonly FormationOption[];
  /** Upcoming matches with a composition, which a change would move to the new shape. */
  upcomingMatches: number;
}) {
  const [state, action] = useActionState(setTeamFormation, undefined);
  const [selected, setSelected] = useState(currentId);
  const chosen = options.find((option) => option.id === selected);
  const changing = selected !== currentId && chosen !== undefined;

  return (
    <Card
      title="Formation"
      description="La forme de jeu de l’équipe : toutes ses compositions sont dessinées dessus."
    >
      <form
        action={action}
        className="space-y-4"
        // A successful change makes the chosen shape the current one: start again from it.
        key={currentId}
      >
        <input type="hidden" name="teamId" value={teamId} />
        <input type="hidden" name="formationId" value={selected} />

        {state && "error" in state && state.error ? (
          <p
            role="alert"
            className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {state.error}
          </p>
        ) : null}
        {state && "done" in state ? (
          <p role="status" className="rounded-xl bg-accent/10 px-3 py-2 text-sm text-ink">
            L’équipe joue maintenant en {state.labelFr}.
            {state.matchesMoved > 0
              ? ` Les compositions de ${matchesFr(state.matchesMoved)} à venir ont suivi.`
              : null}
          </p>
        ) : null}

        <fieldset>
          <legend className="sr-only">Choisis la formation</legend>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {options.map((option) => {
              const isCurrent = option.id === currentId;
              const isSelected = option.id === selected;
              return (
                <label
                  key={option.id}
                  className={cn(
                    "flex cursor-pointer flex-col gap-2 rounded-xl border p-2 transition-colors",
                    isSelected ? "border-accent ring-2 ring-accent/40" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="formationChoice"
                    value={option.id}
                    checked={isSelected}
                    onChange={() => setSelected(option.id)}
                    className="sr-only"
                  />
                  <Pitch className="w-full" stripes={6}>
                    {option.slots.map((slot) => (
                      <PitchPoint key={slot.id} x={slot.x} y={slot.y}>
                        <span
                          aria-hidden="true"
                          className="block size-3 rounded-full border border-line bg-surface"
                        />
                      </PitchPoint>
                    ))}
                  </Pitch>
                  <span className="flex items-baseline justify-between gap-1 text-sm">
                    <span className="font-semibold text-ink">
                      {formationShortLabelFr(option.label)}
                    </span>
                    {isCurrent ? <span className="text-xs text-ink-muted">actuelle</span> : null}
                  </span>
                  <span className="sr-only">{shapeFr(option)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {changing ? (
          <div className="space-y-3">
            <p className="text-sm text-ink-muted">
              {chosen.descriptionFr ? `${chosen.descriptionFr} ` : null}
              {upcomingMatches > 0
                ? `Les compositions de ${matchesFr(upcomingMatches)} à venir passent en ${formationShortLabelFr(chosen.label)}, chaque joueur à son poste quand il existe. `
                : null}
              Les matchs joués ne changent pas.
            </p>
            <ChangeButton labelFr={formationShortLabelFr(chosen.label)} />
          </div>
        ) : null}
      </form>
    </Card>
  );
}

function ChangeButton({ labelFr }: { labelFr: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} fullWidth className="md:w-auto md:min-w-40">
      {pending ? "Changement…" : `Passer en ${labelFr}`}
    </Button>
  );
}

function matchesFr(count: number): string {
  return count === 1 ? "1 match" : `${count} matchs`;
}

/** « Gardien de but, Latéral, Défenseur central… », for a screen reader in place of the drawing. */
function shapeFr(option: FormationOption): string {
  return [...option.slots]
    .sort((a, b) => a.sort - b.sort)
    .map((slot) => positionLabelFr(slot.positionCode))
    .join(", ");
}

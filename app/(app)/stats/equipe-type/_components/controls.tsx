"use client";

/**
 * The controls of `/stats/equipe-type` — which seven, and the competition — and neither of them is
 * state. There used to be a criterion, a direction (« la pire ») and a shape; decision 157 removed the
 * shape and decision 171 replaced the other two with the cahier's four sevens.
 *
 * ## Why they are selects, and why they are under the pitch
 *
 * They were four rows of `min-h-11` chips in the page `<header>`: about 216 px of controls above the
 * thing they control, so the reader met every way of asking the question before he ever saw an answer.
 * Now they are labelled `<select>`s in a two-column grid **below** the pitch — rows of ~74 px holding
 * two each, and a 48 px tap target instead of 44 px.
 *
 * « Smaller » is bought by layout and never by type size. The select keeps `components/ui`'s
 * `text-base`, which `input.tsx` sets deliberately: anything under 16 px makes iOS Safari zoom the page
 * the moment the picker opens, and a screen that zooms when you filter it is not smaller, it is broken.
 *
 * ## Still a view of the URL, still working with JavaScript off
 *
 * `app/(app)/stats/_components/filters.tsx` records why the chips were `<Link>`s: the filter is a *view
 * of the URL*, so `?critere=ratings` is shareable, survives a reload, and works with no JavaScript. Both
 * properties are kept, by two paths to the same query string:
 *
 * - **with JavaScript**, `onChange` pushes `equipeTypeHref(next)` — the one place that knows the
 *   parameter names and that omits whatever is at its default;
 * - **without**, the surrounding `<form method="get">` submits the four selects itself, with the
 *   `<noscript>` button as the only thing that can trigger it. That path sends `?critere=` for a select
 *   left at its default, which `equipeTypeHref` never writes, so the page's parsers have to tolerate
 *   an empty value — pinned in `best-seven-copy.test.ts`, not hoped for.
 *
 * `scroll={false}` (decision 100) still matters and now means the opposite thing: the controls sit
 * *below* the pitch, so a navigation that jumped to the top of the document would put the reader above
 * the select he just used and above the answer it changed. Measured at 393 px, that answer is the **list**
 * of the seven and not the pitch: the SVG ends at 780 and this form starts at 1217, so the drawing and a
 * select can never be on screen together, while the list of seven names and figures sits directly above
 * them. Decision 116 carries the numbers.
 *
 * Data in, URL out. No fetching, no derived sentence of its own: this is the second client component on
 * the screen and it is kept the smaller of the two.
 *
 * ## `defaultValue` with a `key`, and not `value`
 *
 * The selects are deliberately **not** controlled. A controlled `value` comes from the server render, so
 * between the tap and the new screen — the two seconds COORDINATION.md is about — the picker would snap
 * back to the option the reader had just abandoned. `defaultValue` leaves the choice on screen while the
 * navigation runs. The `key` is what keeps that honest in the other direction: a URL that changes without
 * this form (the back button) remounts the select so it
 * never shows a choice the pitch above it has stopped obeying.
 */

import { useRef } from "react";
import { useRouter } from "next/navigation";

import { Field, Select, buttonClassName } from "@/components/ui";
import type { CompetitionOption } from "@/lib/competition/options";
import {
  ALL_COMPETITIONS_FR,
  CRITERION_PARAM,
  SEVEN_CONTROLS_SUBMIT_FR,
  SEVEN_CONTROL_LABEL_FR,
  SEVEN_OPTION_FR,
  equipeTypeHref,
  parseSeven,
  showsCompetitionSelect,
  type BestSevenQuery,
} from "@/lib/stats/best-seven-copy";
import { SEVEN_KINDS } from "@/lib/stats/sevens";

/** `?competition=` means « no filter », and a select says that with `""`. */
const NONE = "";

export function SevenControls({
  query,
  competitions,
  competitionParam,
}: {
  query: BestSevenQuery;
  competitions: readonly CompetitionOption[];
  /**
   * The competition key, `/stats`'s own — passed in rather than imported so this client bundle does not
   * pull `filters.tsx` and its `<Link>` chips along with it. It is the `name` the no-JavaScript form
   * submits *and* the one `equipeTypeHref` writes, so the two paths cannot drift.
   */
  competitionParam: string;
}) {
  const router = useRouter();

  const go = (next: BestSevenQuery) => {
    router.push(equipeTypeHref(next, competitionParam), { scroll: false });
  };
  const sevenSelect = useSettledSelect((value) => go({ ...query, seven: parseSeven(value) }));
  const competitionSelect = useSettledSelect((value) =>
    go({ ...query, competitionId: value === NONE ? null : value }),
  );

  return (
    <form method="get" action="/stats/equipe-type" className="space-y-3">
      {/* Two columns at 390 px: the labelled selects two by two, where four chip rows took four.
          `sm:grid-cols-3` only because the labels are short enough to sit on one line on a tablet. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {/* The cahier's four sevens (decision 171). The option values are the URL's own words, because
            the no-JavaScript form submits them verbatim. */}
        <Field htmlFor="equipe-type-critere" label={SEVEN_CONTROL_LABEL_FR.seven}>
          {({ id }) => (
            <Select
              id={id}
              name={CRITERION_PARAM}
              key={query.seven}
              defaultValue={query.seven}
              {...sevenSelect}
            >
              {SEVEN_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {SEVEN_OPTION_FR[kind]}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {/* Kept working across this screen, as on `/stats`: a seven of the championship is a different
            claim from a seven of the season, and decision 107 keys it by id so a rename cannot break a
            bookmark. With a single competition there is nothing to choose between — *unless* the reader
            arrived already filtered on it, in which case the select is his only way back to « Toutes »
            and the empty state says so out loud. `showsCompetitionSelect` carries that rule and its
            test. */}
        {showsCompetitionSelect({
          competitionCount: competitions.length,
          competitionId: query.competitionId,
        }) ? (
          <Field htmlFor="equipe-type-competition" label={SEVEN_CONTROL_LABEL_FR.competition}>
            {({ id }) => (
              <Select
                id={id}
                name={competitionParam}
                key={query.competitionId ?? NONE}
                defaultValue={query.competitionId ?? NONE}
                {...competitionSelect}
              >
                <option value={NONE}>{ALL_COMPETITIONS_FR}</option>
                {competitions.map((competition) => (
                  <option key={competition.id} value={competition.id}>
                    {competition.labelFr}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
      </div>

      {/* The only way to submit the form, and only a reader without JavaScript has to: with it, the
          `onChange` above has already navigated by the time a thumb could reach a button. */}
      <noscript>
        <button type="submit" className={buttonClassName({ variant: "secondary", fullWidth: true })}>
          {SEVEN_CONTROLS_SUBMIT_FR}
        </button>
      </noscript>
    </form>
  );
}

/**
 * A `<select>` that navigates once, not once per arrow key (the backlog's desktop-keyboard item). On a
 * desktop a closed select changes value on ArrowUp/ArrowDown and fires `change` each time, so stepping
 * from the first criterion to the third loaded two sevens nobody asked for. A choice made with the
 * pointer, or the OS picker on a phone, still applies at once; arrow steps are held and applied on
 * Enter or when the field loses focus.
 */
function useSettledSelect(commit: (value: string) => void) {
  const stepping = useRef(false);
  const pending = useRef<string | null>(null);
  const flush = () => {
    if (pending.current !== null) commit(pending.current);
    pending.current = null;
    stepping.current = false;
  };
  return {
    onKeyDown: (event: React.KeyboardEvent<HTMLSelectElement>) => {
      if (STEP_KEYS.has(event.key)) stepping.current = true;
      else if (event.key === "Enter") flush();
    },
    onPointerDown: () => {
      stepping.current = false;
    },
    onChange: (event: React.ChangeEvent<HTMLSelectElement>) => {
      if (stepping.current) pending.current = event.target.value;
      else commit(event.target.value);
    },
    onBlur: flush,
  };
}

const STEP_KEYS = new Set(["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

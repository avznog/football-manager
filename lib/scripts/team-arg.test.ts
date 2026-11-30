import { describe, expect, it } from "vitest";

import { teamSlugFrom } from "./team-arg";

describe("teamSlugFrom", () => {
  it("reads --team <slug> and --team=<slug>", () => {
    expect(teamSlugFrom(["--commit", "--team", "les-7-orteils"], {})).toEqual({
      ok: true,
      slug: "les-7-orteils",
      source: "--team",
    });
    expect(teamSlugFrom(["--team=as-dimanche"], {})).toEqual({
      ok: true,
      slug: "as-dimanche",
      source: "--team",
    });
  });

  it("reads TEAM_SLUG when there is no flag, and ignores an empty one", () => {
    expect(teamSlugFrom([], { TEAM_SLUG: "les-7-orteils" })).toMatchObject({
      ok: true,
      slug: "les-7-orteils",
      source: "TEAM_SLUG",
    });
    // An unset GitHub variable arrives as an empty string, and must count as missing.
    expect(teamSlugFrom([], { TEAM_SLUG: "  " }).ok).toBe(false);
  });

  it("refuses when nothing names a team and there is no default", () => {
    const choice = teamSlugFrom(["--commit"], {});
    expect(choice.ok).toBe(false);
    if (!choice.ok) expect(choice.message).toContain("--team");
  });

  it("uses the documented default only when nothing else is given", () => {
    expect(teamSlugFrom([], {}, "as-dimanche")).toMatchObject({ slug: "as-dimanche", source: "défaut" });
    expect(teamSlugFrom(["--team", "autre"], {}, "as-dimanche")).toMatchObject({ slug: "autre" });
    expect(teamSlugFrom([], { TEAM_SLUG: "autre" }, "as-dimanche")).toMatchObject({ slug: "autre" });
  });

  it("refuses a --team with no value rather than falling back", () => {
    expect(teamSlugFrom(["--team"], {}, "as-dimanche").ok).toBe(false);
    expect(teamSlugFrom(["--team", "--commit"], {}, "as-dimanche").ok).toBe(false);
    expect(teamSlugFrom(["--team="], {}, "as-dimanche").ok).toBe(false);
  });

  it("refuses a flag and a variable that disagree, and two different flags", () => {
    expect(teamSlugFrom(["--team", "a"], { TEAM_SLUG: "b" }).ok).toBe(false);
    expect(teamSlugFrom(["--team", "a", "--team", "b"], {}).ok).toBe(false);
    expect(teamSlugFrom(["--team", "a"], { TEAM_SLUG: "a" })).toMatchObject({ ok: true, slug: "a" });
  });
});

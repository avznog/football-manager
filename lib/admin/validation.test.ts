import { describe, expect, it } from "vitest";

import { adminCreateTeamSchema, setTeamArchivedSchema, slugFieldSchema } from "./validation";

describe("slugFieldSchema", () => {
  it("leaves an empty field to the action, which derives one from the name", () => {
    expect(slugFieldSchema.parse("")).toBeUndefined();
    expect(slugFieldSchema.parse("   ")).toBeUndefined();
  });

  it("takes a slug as typed, lowercased", () => {
    expect(slugFieldSchema.parse("FC-Deux-Ponts")).toBe("fc-deux-ponts");
    expect(slugFieldSchema.parse("us7")).toBe("us7");
  });

  it("refuses what `slugify` would never produce", () => {
    for (const bad of ["fc deux ponts", "-fc", "fc-", "fc--ponts", "étoile", "fc_ponts"]) {
      expect(slugFieldSchema.safeParse(bad).success).toBe(false);
    }
    expect(slugFieldSchema.safeParse("a".repeat(51)).success).toBe(false);
  });
});

describe("adminCreateTeamSchema", () => {
  it("defaults the colours, like the team settings do", () => {
    expect(adminCreateTeamSchema.parse({ name: "FC des Deux-Ponts", slug: "" })).toEqual({
      name: "FC des Deux-Ponts",
      slug: undefined,
      primaryColor: "#1f6feb",
      secondaryColor: "#ffffff",
    });
  });

  it("refuses a colour that is not #rrggbb", () => {
    expect(
      adminCreateTeamSchema.safeParse({ name: "FC", slug: "", primaryColor: "red" }).success,
    ).toBe(false);
  });
});

describe("setTeamArchivedSchema", () => {
  it("reads the hidden field both ways, and nothing else", () => {
    const teamId = "6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d";
    expect(setTeamArchivedSchema.parse({ teamId, archived: "true" }).archived).toBe(true);
    expect(setTeamArchivedSchema.parse({ teamId, archived: "false" }).archived).toBe(false);
    expect(setTeamArchivedSchema.safeParse({ teamId, archived: "yes" }).success).toBe(false);
  });
});

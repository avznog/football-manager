import { describe, expect, it } from "vitest";

import { BUILTIN_FORMATIONS } from "@/db/reference";
import { remapLineup, type RemapSlot } from "./remap";

/** A template's slots with readable ids: `1-2-3-1#3` is its third post. */
function slotsOf(label: string): RemapSlot[] {
  const template = BUILTIN_FORMATIONS.find((formation) => formation.label === label)!;
  return template.slots.map((slot) => ({
    id: `${label}#${slot.sort}`,
    positionCode: slot.positionCode,
    sort: slot.sort,
  }));
}

/** Seven players, `p1`…`p7`, standing in the shape's posts in sort order. */
function fullSeven(label: string) {
  return slotsOf(label).map((slot) => ({ slotId: slot.id, memberId: `p${slot.sort}` }));
}

function codeOf(slots: RemapSlot[], slotId: string) {
  return slots.find((slot) => slot.id === slotId)!.positionCode;
}

describe("remapLineup", () => {
  const from = slotsOf("1-2-3-1"); // GB DC DC AIL MC AIL AT
  const to = slotsOf("1-3-2-1"); // GB LAT DC LAT MC MC AT

  it("keeps a full seven a full seven, each player in one post", () => {
    const { assignments } = remapLineup(from, to, fullSeven("1-2-3-1"));
    expect(assignments).toHaveLength(7);
    expect(new Set(assignments.map((a) => a.slotId)).size).toBe(7);
    expect(new Set(assignments.map((a) => a.memberId)).size).toBe(7);
  });

  it("keeps the goalkeeper in goal and every post the new shape still has", () => {
    const { assignments } = remapLineup(from, to, fullSeven("1-2-3-1"));
    const at = (memberId: string) => codeOf(to, assignments.find((a) => a.memberId === memberId)!.slotId);
    expect(at("p1")).toBe("GB");
    expect(at("p2")).toBe("DC"); // the left centre-back keeps the one DC post
    expect(at("p5")).toBe("MC");
    expect(at("p7")).toBe("AT");
  });

  it("moves the rest back to front and says who moved", () => {
    const { assignments, moved } = remapLineup(from, to, fullSeven("1-2-3-1"));
    const at = (memberId: string) => codeOf(to, assignments.find((a) => a.memberId === memberId)!.slotId);
    // The second centre-back has no DC left: he becomes the first Latéral, the nearest defender.
    expect(at("p3")).toBe("LAT");
    expect(moved.map((m) => m.memberId).sort()).toEqual(["p3", "p4", "p6"]);
    expect(moved.find((m) => m.memberId === "p3")).toEqual({ memberId: "p3", fromCode: "DC", toCode: "LAT" });
  });

  it("is the identity onto the same shape", () => {
    const { assignments, moved } = remapLineup(from, from, fullSeven("1-2-3-1"));
    expect(assignments).toEqual(fullSeven("1-2-3-1"));
    expect(moved).toEqual([]);
  });

  it("never puts an outfield player in goal while an outfield post is free", () => {
    // A seven with nobody in goal (an old, odd plan): nobody is pushed between the posts.
    const noKeeper = fullSeven("1-2-3-1").filter((a) => a.memberId !== "p1");
    const { assignments } = remapLineup(from, slotsOf("1-2-2-2"), noKeeper);
    expect(assignments.map((a) => codeOf(slotsOf("1-2-2-2"), a.slotId))).not.toContain("GB");
  });

  it("works between every pair of the four shapes", () => {
    const labels = BUILTIN_FORMATIONS.map((formation) => formation.label);
    for (const a of labels) {
      for (const b of labels) {
        const { assignments } = remapLineup(slotsOf(a), slotsOf(b), fullSeven(a));
        expect(assignments, `${a} → ${b}`).toHaveLength(7);
        const keeper = assignments.find((x) => x.memberId === "p1")!;
        expect(codeOf(slotsOf(b), keeper.slotId), `${a} → ${b}`).toBe("GB");
      }
    }
  });
});

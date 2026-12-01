/**
 * A composition moved from one formation onto another (decision 239): when a team changes shape, the
 * planned compositions of its matches still to play follow it.
 *
 * Pure. The rule, in the order it is applied:
 *
 * 1. **the goalkeeper stays in goal** — every shape has exactly one `GB`;
 * 2. **a player keeps his post where the new shape has it**: a DC stays a DC, a midfielder a
 *    midfielder. Twins (two `DC`, two `AT`…) are matched in `sort` order, so the left one stays left;
 * 3. **the others fill the posts left over, back to front**, in the order they stood in the old shape
 *    (also back to front), so a centre-back with no DC post left becomes the defender nearest his old
 *    spot rather than the striker.
 *
 * A full seven therefore stays a full seven: the two shapes have seven posts each and one goalkeeper,
 * so everyone lands somewhere. Who changed post is returned so the screen can say so.
 */

export type RemapSlot = { id: string; positionCode: string; sort: number };
export type RemapAssignment = { slotId: string; memberId: string };

export type RemapResult = {
  assignments: RemapAssignment[];
  /** Members whose post code differs between the two shapes. */
  moved: { memberId: string; fromCode: string; toCode: string }[];
};

export function remapLineup(
  fromSlots: readonly RemapSlot[],
  toSlots: readonly RemapSlot[],
  assignments: readonly RemapAssignment[],
): RemapResult {
  const bySort = (a: RemapSlot, b: RemapSlot) => a.sort - b.sort;
  const fromById = new Map(fromSlots.map((slot) => [slot.id, slot]));
  const placed = assignments
    .flatMap((assignment) => {
      const slot = fromById.get(assignment.slotId);
      return slot ? [{ ...assignment, slot }] : [];
    })
    .sort((a, b) => bySort(a.slot, b.slot));

  const free = [...toSlots].sort(bySort);
  const result: RemapAssignment[] = [];
  const moved: RemapResult["moved"] = [];
  const pending: typeof placed = [];

  const take = (index: number) => free.splice(index, 1)[0]!;

  // 1 and 2: same code, in sort order — the goalkeeper's `GB` is just the first such code.
  for (const entry of placed) {
    const index = free.findIndex((slot) => slot.positionCode === entry.slot.positionCode);
    if (index === -1) {
      pending.push(entry);
      continue;
    }
    result.push({ slotId: take(index).id, memberId: entry.memberId });
  }

  // 3: the rest, back to front, never into goal unless only the goal is left.
  for (const entry of pending) {
    const outfield = free.findIndex((slot) => slot.positionCode !== "GB");
    const index = outfield === -1 ? 0 : outfield;
    if (free.length === 0) break;
    const slot = take(index);
    result.push({ slotId: slot.id, memberId: entry.memberId });
    moved.push({ memberId: entry.memberId, fromCode: entry.slot.positionCode, toCode: slot.positionCode });
  }

  return { assignments: result, moved };
}

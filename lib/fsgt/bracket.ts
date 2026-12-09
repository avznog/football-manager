/**
 * A knockout cup's draw, stage by stage (backlog 7): the owner wants « une colonne pour les 32e, en
 * scrollant vers le bas j'ai tous les matches, si je swipe à droite j'arrive sur la colonne 16e ». Pure.
 *
 * The FSGT gives each stage a page of its own (`calendriers.php?g=…`), listed on the cups' indexes
 * (`parseRegionalCupIndex`, `parseDepartmentalCupIndex`). This picks one competition's stages out of
 * them, orders them from the first round to the final, and names each in French. A stage is listed
 * there only once it is drawn, so the stages still to come are returned too, empty, down to the final.
 */

import { type CompetitionKey, departmentalKeyOf } from "./competitions";
import type { FsgtCupStageLink, FsgtMatch } from "./parse";

export type CupStage = {
  /** Teams left divided by two: 32 for the « 32e de finale », 1 for the final; Infinity for a cadrage. */
  size: number;
  label: string;
};

/** The stage a label names, or null: « 32e DE FINALE - OR », « COUPE 75 - Conso 16es de finale ». */
export function stageOf(label: string): CupStage | null {
  const upper = label.toUpperCase();
  let size: number | null = null;
  if (/CADRAGE/.test(upper)) size = Number.POSITIVE_INFINITY;
  else if (/DEMI/.test(upper)) size = 2;
  else if (/QUART/.test(upper)) size = 4;
  else if (/HUITI/.test(upper)) size = 8;
  else {
    const fraction = /(?:1\/)?(\d+)\s*E?S?\s*(?:DE\s+)?FINALE/.exec(upper);
    if (fraction) size = Number(fraction[1]);
    else if (/FINALE/.test(upper)) size = 1;
  }
  return size === null ? null : { size, label: stageLabelFr(size) };
}

export function stageLabelFr(size: number): string {
  if (size === Number.POSITIVE_INFINITY) return "Tour de cadrage";
  if (size === 1) return "Finale";
  if (size === 2) return "Demi-finales";
  if (size === 4) return "Quarts de finale";
  return `${size}es de finale`;
}

/** Which competition a stage link belongs to, by the same keys as the chips. */
export function competitionOfStage(link: FsgtCupStageLink): CompetitionKey | null {
  if (link.committee === null) {
    const level = /\b(OR|ARGENT|BRONZE)\s*$/i.exec(link.label.trim());
    return level ? `coupe-${level[1]!.toLowerCase()}` : null;
  }
  return departmentalKeyOf(link.label);
}

export type BracketColumn = CupStage & {
  /** The stage's FSGT page, null for a stage not yet drawn. */
  groupId: number | null;
};

/** One competition's columns, from the first stage to the final, the undrawn ones included. */
export function bracketColumns(links: readonly FsgtCupStageLink[], key: CompetitionKey): BracketColumn[] {
  const drawn = new Map<number, BracketColumn>();
  for (const link of links) {
    if (competitionOfStage(link) !== key) continue;
    const stage = stageOf(link.label);
    if (stage && !drawn.has(stage.size)) drawn.set(stage.size, { ...stage, groupId: link.groupId });
  }
  if (drawn.size === 0) return [];
  const finite = [...drawn.keys()].filter(Number.isFinite);
  for (let size = finite.length > 0 ? Math.min(...finite) / 2 : 0; size >= 1; size /= 2) {
    if (!drawn.has(size)) drawn.set(size, { size, label: stageLabelFr(size), groupId: null });
  }
  return [...drawn.values()].sort((a, b) => b.size - a.size);
}

/** « n° 31 » → 31, so a column reads in the draw's order. */
export const tieOrder = (match: FsgtMatch) => Number(/\d+/.exec(match.tieNumber ?? "")?.[0] ?? Number.MAX_SAFE_INTEGER);

/** Who went through, or null while it is not played (or not decided by the score alone). */
export function tieWinner(match: FsgtMatch): "home" | "away" | null {
  if (match.result.kind !== "played") return null;
  const { home, away, homeMark, awayMark } = match.result;
  if (homeMark === "F" && awayMark !== "F") return "away";
  if (awayMark === "F" && homeMark !== "F") return "home";
  return home > away ? "home" : away > home ? "away" : null;
}

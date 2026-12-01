/**
 * Validation for the super admin's area (decision 235). Pure, French messages (`CLAUDE.md`).
 */

import { BUILTIN_FORMATIONS, DEFAULT_FORMATION_LABEL } from "@/db/reference";
import { z } from "zod";

import { passwordSchema } from "@/lib/auth/validation";
import { hexColorSchema, teamNameSchema } from "@/lib/team/validation";

/** What `slugify` produces: lowercase letters and digits, single hyphens, none at either end. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The slug field of « Nouvelle équipe ». Optional: left empty, the action derives one from the name
 * and makes it unique (`uniqueSlug`). Typed, it is taken as is — and refused if taken, because a slug
 * somebody chose and then silently got with `-2` on the end is not the one he chose.
 */
export const slugFieldSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(50, "Ce slug est trop long : 50 caractères au plus.")
  .refine((value) => value === "" || SLUG_PATTERN.test(value), {
    message: "Que des minuscules, des chiffres et des tirets, comme « fc-deux-ponts ».",
  })
  .transform((value) => (value === "" ? undefined : value));

export const adminCreateTeamSchema = z.object({
  name: teamNameSchema,
  slug: slugFieldSchema,
  primaryColor: hexColorSchema.default("#1f6feb"),
  secondaryColor: hexColorSchema.default("#ffffff"),
  /** One of the four built-ins, by label (decision 239). The default is the 1-2-3-1. */
  formationLabel: z
    .enum(BUILTIN_FORMATIONS.map((formation) => formation.label) as [string, ...string[]], {
      message: "Cette formation n’est pas proposée.",
    })
    .default(DEFAULT_FORMATION_LABEL),
});

export const teamTargetSchema = z.object({ teamId: z.uuid() });

export const setTeamArchivedSchema = teamTargetSchema.extend({
  archived: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export const resetUserPasswordSchema = z.object({
  userId: z.uuid(),
  password: passwordSchema,
});

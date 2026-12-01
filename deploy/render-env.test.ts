/**
 * deploy/render-env.sh (decision 241): only the env.keys names of the right prefix reach the VPS
 * `.env`, values survive any character Compose could misread, newlines are refused, the file is
 * mode 600 and no value is ever printed. Needs bash and jq (both on GitHub's Ubuntu runners).
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SCRIPT = join(__dirname, "render-env.sh");

function render(
  prefix: string,
  secrets: Record<string, unknown>,
  vars: Record<string, unknown> = {},
  keys = "DATABASE_URL\n# a comment\nTRACE_SECRET  # trailing comment\nOPENROUTER_API_KEY\n",
) {
  const dir = mkdtempSync(join(tmpdir(), "render-env-"));
  const keysFile = join(dir, "env.keys");
  writeFileSync(keysFile, keys);
  const out = join(dir, ".env");
  try {
    const stdout = execFileSync("bash", [SCRIPT, prefix, out, keysFile], {
      env: {
        PATH: process.env.PATH,
        SECRETS_JSON: JSON.stringify(secrets),
        VARS_JSON: JSON.stringify(vars),
      } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true as const, stdout, out, text: readFileSync(out, "utf8") };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string };
    return { ok: false as const, stdout: e.stdout ?? "", stderr: e.stderr ?? "", out };
  }
}

/** The values as Compose would read them: double-quoted, `\\` `\"` `\$` unescaped. */
function parse(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split("\n").filter(Boolean)) {
    const match = /^([A-Z][A-Z0-9_]*)="((?:[^"\\]|\\.)*)"$/.exec(line);
    if (!match) throw new Error(`unexpected line shape: ${line.split("=")[0]}`);
    result[match[1]!] = match[2]!.replace(/\\(.)/g, "$1");
  }
  return result;
}

describe("render-env.sh", () => {
  it("keeps only the listed keys of the given prefix, prefix stripped", () => {
    const r = render(
      "DEV",
      {
        DEV_DATABASE_URL: "postgres://football_dev_app:pw@pg-shared:5432/football_dev",
        PROD_DATABASE_URL: "postgres://prod",
        DEV_NOT_LISTED: "x",
        VPS_SSH_KEY: "key",
        github_token: "ghs_x",
      },
      { DEV_DB_POOL_MAX: "5", PROD_OPENROUTER_API_KEY: "prod-only" },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parse(r.text)).toEqual({
      APP_ENV: "preview",
      DATABASE_URL: "postgres://football_dev_app:pw@pg-shared:5432/football_dev",
    });
    expect(r.text.split("\n")[0]).toBe('APP_ENV="preview"');
    expect(statSync(r.out).mode & 0o777).toBe(0o600);
  });

  it("round-trips spaces, quotes, $, #, backslashes and = without printing them", () => {
    const tricky = `a$b \${C} x\\'y #z "q" \\n end\\ = 'single' \`tick\` $$`;
    const r = render("PROD", { PROD_TRACE_SECRET: tricky, PROD_OPENROUTER_API_KEY: " lead" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parse(r.text)).toEqual({
      APP_ENV: "production",
      TRACE_SECRET: tricky,
      OPENROUTER_API_KEY: " lead",
    });
    // No unescaped `$`: Compose would interpolate it.
    expect(r.text).not.toMatch(/(^|[^\\])\$/m);
    expect(r.stdout).toContain("TRACE_SECRET");
    expect(r.stdout).not.toContain("lead");
    expect(r.stdout).not.toContain("x\\'y");
  });

  it("refuses a newline and names the key, not the value", () => {
    const r = render("DEV", { DEV_OPENROUTER_API_KEY: "line1\nline2-secret" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.stderr).toContain("DEV_OPENROUTER_API_KEY");
    expect(r.stderr).not.toContain("line2-secret");
    expect(existsSync(r.out)).toBe(false);
  });

  it("refuses a key set as both a secret and a variable", () => {
    const r = render("DEV", { DEV_OPENROUTER_API_KEY: "a" }, { DEV_OPENROUTER_API_KEY: "b" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.stderr).toContain("both a secret and a variable");
  });

  it("refuses an unknown prefix and an invalid key name", () => {
    expect(render("STAGING", {}).ok).toBe(false);
    expect(render("DEV", {}, {}, "lower_case\n").ok).toBe(false);
    // APP_ENV comes from the prefix: a secret can never turn the dev server into production.
    expect(render("DEV", { DEV_APP_ENV: "production" }, {}, "APP_ENV\n").ok).toBe(false);
  });

  it("the real env.keys parses and lists the database keys", () => {
    const keys = readFileSync(join(__dirname, "env.keys"), "utf8");
    const r = render("DEV", { DEV_DATABASE_URL: "x", DEV_MIGRATE_DATABASE_URL: "y" }, {}, keys);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parse(r.text)).toEqual({
      APP_ENV: "preview",
      DATABASE_URL: "x",
      MIGRATE_DATABASE_URL: "y",
    });
    for (const key of ["DATABASE_URL", "DB_POOL_MAX", "OPENROUTER_API_KEY", "MIGRATE_DATABASE_URL"]) {
      expect(keys).toMatch(new RegExp(`^${key}$`, "m"));
    }
    // Test-only stub URLs never reach a deployed .env.
    for (const key of [
      "GRAPH_BASE_URL",
      "MISTRAL_BASE_URL",
      "E2E_LOOPBACK_STUBS",
      "EMAIL_PROVIDER",
    ]) {
      expect(keys).not.toMatch(new RegExp(`^${key}$`, "m"));
    }
  });
});

/**
 * scripts/apply-promotion-migration.mjs
 *
 * One step for the promotion-process release: apply the pending Prisma
 * migration, then re-seed roles so the new "Flight Commander" role
 * exists.
 *
 * Run it yourself:
 *
 *     node scripts/apply-promotion-migration.mjs
 *
 * It uses DATABASE_URL / DIRECT_URL from .env exactly as the app does —
 * there is no token to paste and nothing new to authorise.
 *
 * Seeding runs only if the migration succeeded, because seeding against
 * a half-migrated schema produces a confusing second error that hides
 * the first one.
 */

import { spawnSync } from "node:child_process";

const steps = [
  {
    label: "Applying pending migrations",
    cmd: "npx",
    args: ["prisma", "migrate", "deploy"]
  },
  {
    label: "Seeding roles (adds Flight Commander)",
    cmd: "npm",
    args: ["run", "seed"]
  }
];

for (const step of steps) {
  console.log(`\n=== ${step.label} ===`);
  const result = spawnSync(step.cmd, step.args, {
    stdio: "inherit",
    // npx/npm are .cmd shims on Windows and are not directly executable.
    shell: process.platform === "win32"
  });

  if (result.error) {
    console.error(`\nCould not start "${step.cmd}": ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`\n"${step.label}" failed with exit code ${result.status}. Stopping.`);
    process.exit(result.status ?? 1);
  }
}

console.log("\nDone. The five new tables and the Flight Commander role are in place.");
console.log("The dev server picks these up without a restart — just reload the page.");

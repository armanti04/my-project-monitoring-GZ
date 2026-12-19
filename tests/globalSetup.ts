import { execSync } from "node:child_process";

/** Отдельная тестовая база: схема создаётся заново перед прогоном. */
export default function setup() {
  execSync("npx prisma db push --skip-generate --force-reset", {
    env: { ...process.env, DATABASE_URL: "file:../data/test.db", PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION: "yes" },
    stdio: "pipe",
  });
}

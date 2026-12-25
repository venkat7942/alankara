/**
 * npm run dev:hosted: both apps against the database named in apps/api/.env.local, which is your REAL one.
 * For everyday work use npm run dev, which has its own private database.
 */
import { spawn } from "node:child_process";
console.log("\nThis uses the real database from apps/api/.env.local. What you change is changed for real.\n");
for (const app of ["api", "web"])
  spawn("npm", ["run", "dev", "-w", `@alankara/${app}`], {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, USE_HOSTED_DATABASE: "yes" },
  });

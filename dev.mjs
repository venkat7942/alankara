/** Runs both apps: the screens on port 3000 and the API on port 4000. */
import { spawn } from "node:child_process";
for (const app of ["api", "web"])
  spawn("npm", ["run", "dev", "-w", `@alankara/${app}`], { stdio: "inherit", shell: true });

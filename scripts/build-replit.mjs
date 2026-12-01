import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
function run(args, env = {}) {
  const result = spawnSync("pnpm", args, {
    cwd, stdio: "inherit", env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
// This is dependency installation and compilation ONLY. No database migrations,
// seeds, or production schema changes are allowed in the publishing build.
run(["install", "--frozen-lockfile"], { NODE_ENV: "development", CI: "true" });
run(["exec", "esbuild", "server/classroom/src/replit-main.ts", "--bundle",
  "--platform=node", "--target=node24", "--format=esm", "--external:pg",
  "--banner:js=import { createRequire as __molvaCreateRequire } from 'node:module'; const require = __molvaCreateRequire(import.meta.url);",
  "--outfile=server/classroom/dist/replit-main.mjs"]);
run(["exec", "esbuild", "server/classroom/src/replit-demo.ts", "--bundle",
  "--platform=node", "--target=node24", "--format=esm", "--external:pg",
  "--banner:js=import { createRequire as __molvaCreateRequire } from 'node:module'; const require = __molvaCreateRequire(import.meta.url);",
  "--outfile=server/classroom/dist/replit-demo.mjs"]);
run(["--filter", "@saitory/classroom", "run", "build"], {
  NODE_ENV: "production", VITE_DEMO_MODE: "0",
});

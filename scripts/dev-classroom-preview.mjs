import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const children = new Set();
let stopping = false;

function launch(entrypoint, args, env = {}) {
  const child = spawn(process.execPath, [entrypoint, ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  children.add(child);
  child.once("error", (error) => {
    console.error(`Preview process failed: ${error.message}`);
    void stop(1);
  });
  child.once("exit", (code, signal) => {
    children.delete(child);
    if (!stopping) {
      if (code) console.error(`Preview process exited with code ${code}.`);
      else if (signal) console.log(`Preview process stopped by ${signal}.`);
      void stop(code ?? 1);
    }
  });
  return child;
}

async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  const forced = setTimeout(() => {
    for (const child of children) child.kill("SIGKILL");
  }, 2500);
  forced.unref();
  await Promise.all([...children].map((child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode) resolve();
    else child.once("exit", resolve);
  })));
  clearTimeout(forced);
  process.exitCode = code;
}

process.once("SIGINT", () => void stop(0));
process.once("SIGTERM", () => void stop(0));

launch(`${root}node_modules/tsx/dist/cli.mjs`, [`${root}server/classroom/src/demo.ts`], {
  NODE_ENV: "development",
  DATABASE_URL: "",
  DEMO_MODE: "1",
  HOST: "127.0.0.1",
  PORT: process.env.CLASSROOM_API_PORT ?? "8787",
});
launch(`${root}node_modules/vite/bin/vite.js`, [`${root}apps/classroom`, ...process.argv.slice(2)]);

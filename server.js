// Entry shim: some Render services are configured with `node server.js` (dashboard Start Command
// overrides render.yaml). Keep this file so both `node server.js` and `node server/index.js` work.
//
// Self-heal: if the dashboard Build Command skipped `npm install` (Error: Cannot find package 'express'),
// run render-build.sh once at boot (installs deps + builds dist/), then start the real server.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
if (!existsSync(path.join(ROOT, "node_modules", "express"))) {
  console.warn("[boot] node_modules missing - running render-build.sh (fix Render Build Command to avoid this delay)");
  try {
    execFileSync("bash", ["render-build.sh"], { cwd: ROOT, stdio: "inherit" });
  } catch (e) {
    console.error("[boot] render-build.sh failed:", e && e.message);
    process.exit(1);
  }
}
await import("./server/index.js");

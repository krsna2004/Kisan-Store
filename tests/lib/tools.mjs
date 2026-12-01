// Loads test-only tools without adding dependencies to the website.
//   - playwright: the pre-installed copy (resolved via require / NODE_PATH)
//   - axe-core, lighthouse: from TEST_TOOLS_DIR (a folder with its own node_modules),
//     e.g.  mkdir /tmp/tools && cd /tmp/tools && npm i lighthouse@12 axe-core@4
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

export function loadPlaywright() {
  return require("playwright");
}

function toolsDir() {
  const dir = process.env.TEST_TOOLS_DIR;
  if (!dir) throw new Error("Set TEST_TOOLS_DIR to a folder where lighthouse and axe-core are installed.");
  return dir;
}

export function axeSource() {
  const req = createRequire(path.join(toolsDir(), "package.json"));
  return require("node:fs").readFileSync(req.resolve("axe-core/axe.min.js"), "utf8");
}

export async function loadLighthouse() {
  const req = createRequire(path.join(toolsDir(), "package.json"));
  const lighthouse = await import(pathToFileURL(req.resolve("lighthouse")).href);
  const chromeLauncher = await import(pathToFileURL(req.resolve("chrome-launcher")).href);
  return { lighthouse: lighthouse.default, chromeLauncher };
}

export const CHROME_PATH = process.env.CHROME_PATH || "/opt/pw-browsers/chromium";

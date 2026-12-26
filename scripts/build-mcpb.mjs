#!/usr/bin/env node
// Build art-mcp.mcpb, the one-click Claude Desktop bundle.
//
// The bundle holds the compiled server, its production dependencies and
// manifest.json. It is a build output, not source: it is git-ignored and
// attached to releases. manifest.json is checked against the code by
// test/manifest.test.ts, which this script runs first.
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const staging = join(root, "mcpb-build");
const output = join(root, "art-mcp.mcpb");

const run = (cmd, cwd = root) => {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
};

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

// Fails if manifest.json has drifted from the code (version, tools, keys).
run("npm test");
run("npm run build");

rmSync(staging, { recursive: true, force: true });
rmSync(output, { force: true });
mkdirSync(staging);

cpSync(join(root, "dist"), join(staging, "dist"), {
  recursive: true,
  // The smoke test is a development tool; source maps and type declarations
  // are only useful to developers.
  filter: (src) =>
    !src.includes(join("dist", "scripts")) && !/\.(map|d\.ts)$/.test(src),
});
for (const file of ["manifest.json", "README.md", "RIGHTS.md", "LICENSE"]) {
  cpSync(join(root, file), join(staging, file));
}

// Only what the server needs at run time. dist/version.js reads `version`
// from this file, so it must stay beside dist/.
const runtimePkg = {
  name: pkg.name,
  version: pkg.version,
  type: pkg.type,
  bin: pkg.bin,
  dependencies: pkg.dependencies,
  engines: pkg.engines,
};
writeFileSync(join(staging, "package.json"), `${JSON.stringify(runtimePkg, null, 2)}\n`);

run("npm install --omit=dev --no-package-lock --no-audit --no-fund", staging);
// `pack` validates the manifest against the MCPB schema before packing.
run(`npx -y @anthropic-ai/mcpb@2 pack "${staging}" "${output}"`);

rmSync(staging, { recursive: true, force: true });
console.log(`\nBuilt ${output}`);

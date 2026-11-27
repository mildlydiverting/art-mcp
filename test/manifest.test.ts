// Keeps manifest.json (the Claude Desktop bundle) in step with the code. When
// a tool, an API key or the version changes, this fails until the manifest is
// updated too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

interface UserConfigEntry {
  type: string;
  sensitive?: boolean;
  required?: boolean;
}
const manifest = JSON.parse(read("manifest.json")) as {
  name: string;
  version: string;
  server: { entry_point: string; mcp_config: { args: string[]; env: Record<string, string> } };
  tools: { name: string; description: string }[];
  user_config: Record<string, UserConfigEntry>;
  compatibility: { runtimes: { node: string } };
  repository: { url: string };
  privacy_policies: string[];
};
const readme = read("README.md");

const pkg = JSON.parse(read("package.json")) as {
  name: string;
  version: string;
  bin: Record<string, string>;
  engines: { node: string };
};

describe("manifest.json", () => {
  it("matches package.json", () => {
    assert.equal(manifest.version, pkg.version, "bump manifest.json version");
    assert.equal(manifest.name, pkg.name);
    assert.equal(manifest.compatibility.runtimes.node, pkg.engines.node);
  });

  it("starts the same entry point as the npm package", () => {
    const entry = pkg.bin[pkg.name];
    assert.equal(manifest.server.entry_point, entry);
    assert.deepEqual(manifest.server.mcp_config.args, [`\${__dirname}/${entry}`]);
  });

  it("lists exactly the tools the server registers", () => {
    const registered = [...read("src/index.ts").matchAll(/registerTool\(\s*"([^"]+)"/g)].map(
      (m) => m[1],
    );
    assert.ok(registered.length > 0, "found no registerTool calls");
    assert.deepEqual(manifest.tools.map((t) => t.name).sort(), registered.sort());
    for (const tool of manifest.tools) assert.ok(tool.description.trim(), tool.name);
  });

  it("passes every API key the providers read, and no others", () => {
    const dir = new URL("../src/providers/", import.meta.url);
    const keys = new Set<string>();
    for (const file of readdirSync(dir)) {
      const text = readFileSync(new URL(file, dir), "utf8");
      for (const m of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) keys.add(m[1]);
    }
    assert.deepEqual(Object.keys(manifest.server.mcp_config.env).sort(), [...keys].sort());
  });

  it("maps each key to an optional, sensitive setting, with none left over", () => {
    const used = new Set<string>();
    for (const [name, value] of Object.entries(manifest.server.mcp_config.env)) {
      const ref = value.match(/^\$\{user_config\.([a-z0-9_]+)\}$/)?.[1];
      assert.ok(ref, `${name} should be \${user_config.<key>}`);
      const entry = manifest.user_config[ref];
      assert.ok(entry, `${name} refers to missing user_config.${ref}`);
      assert.equal(entry.type, "string");
      assert.equal(entry.sensitive, true, `${ref} must be sensitive`);
      assert.equal(entry.required, false, `${ref} must be optional`);
      used.add(ref);
    }
    assert.deepEqual(Object.keys(manifest.user_config).sort(), [...used].sort());
  });

  it("points its privacy policy at the README's Privacy section", () => {
    assert.deepEqual(manifest.privacy_policies, [`${manifest.repository.url}#privacy`]);
    assert.match(readme, /^## Privacy$/m);
  });

  it("lists a privacy policy for every source in the README", () => {
    // Source ids come from the Sources table: | Name | `id` | ... |
    const ids = [...readme.matchAll(/^\| [^|]+ \| `([a-z0-9-]+)` \|/gm)].map((m) => m[1]);
    assert.ok(ids.length > 0, "found no sources in the README table");
    const privacy = readme.slice(readme.indexOf("## Privacy"));
    const section = privacy.slice(0, privacy.indexOf("\n## ", 1));
    const headed = [...section.matchAll(/^### `([a-z0-9-]+)`$/gm)].map((m) => m[1]);
    assert.deepEqual(headed.sort(), ids.sort());
  });
});

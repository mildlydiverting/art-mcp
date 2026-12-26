// Keeps RIGHTS.md, the public record of each source's terms, complete.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SOURCES } from "../src/types.js";

const rights = readFileSync(new URL("../RIGHTS.md", import.meta.url), "utf8");
const rows = rights
  .split("\n")
  .filter((line) => /^\| `[a-z0-9-]+` \|/.test(line))
  .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));

describe("RIGHTS.md", () => {
  it("has exactly one row for every source", () => {
    const ids = rows.map(([id]) => id.replaceAll("`", ""));
    assert.deepEqual(ids.sort(), [...SOURCES].sort());
  });

  it("links to official terms and gives a date for each", () => {
    for (const cells of rows) {
      const id = cells[0];
      assert.equal(cells.length, 6, `${id} should have six columns`);
      assert.ok(cells.every(Boolean), `${id} has an empty cell`);
      assert.match(cells[3], /\]\(https:\/\/[^)]+\)/, `${id} needs a link to its terms`);
      assert.match(cells[5], /^\d{4}-\d{2}-\d{2}$/, `${id} needs a checked date`);
    }
  });
});

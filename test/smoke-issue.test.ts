// When the live museum check raises, changes and closes its one GitHub issue.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decide, list, updateIssue, type Pass } from "../src/scripts/smoke-issue.js";

const ALL = ["getty", "met", "smk"];

describe("decide", () => {
  it("only suspects a museum the first time it fails", () => {
    assert.deepEqual(decide("first", { tested: ALL, failed: ["getty"], known: [] }), {
      failing: [], added: [], recovered: [], suspects: ["getty"],
    });
  });
  it("reports it when the second check fails too, and keeps what it did not test", () => {
    assert.deepEqual(decide("second", { tested: ["getty"], failed: ["getty"], known: ["met"] }), {
      failing: ["getty", "met"], added: ["getty"], recovered: [], suspects: [],
    });
  });
  it("does not suspect a museum already reported", () => {
    assert.deepEqual(decide("first", { tested: ALL, failed: ["met"], known: ["met"] }).suspects, []);
  });
  it("never raises an alert from a manual run", () => {
    assert.deepEqual(decide("manual", { tested: ALL, failed: ["met"], known: [] }).added, []);
  });
});

describe("updateIssue", () => {
  async function run(pass: Pass, failed: string, title?: string) {
    const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
    const api = async <T>(method: string, path: string, body?: unknown) => {
      if (method === "GET") return (title ? [{ number: 7, title }] : []) as T;
      calls.push({ method, path, body: body as Record<string, unknown> });
      return {} as T;
    };
    await updateIssue(api, pass, { tested: ALL, failed: list(failed), report: "r", runUrl: "u" });
    return calls;
  }

  it("says nothing on a first failure, or when nothing has changed", async () => {
    assert.deepEqual(await run("first", "getty"), []);
    assert.deepEqual(await run("first", "met", "Museum sources failing: met"), []);
    assert.deepEqual(await run("first", ""), []);
  });
  it("opens one issue for a confirmed failure", async () => {
    const [call, ...rest] = await run("second", "getty,met");
    assert.equal(call.path, "/issues");
    assert.equal(call.body?.title, "Museum sources failing: getty, met");
    assert.equal(rest.length, 0);
  });
  it("updates the title when one of two recovers", async () => {
    const calls = await run("first", "met", "Museum sources failing: getty, met");
    assert.match(String(calls[0].body?.body), /Working again: \*\*getty\*\*/);
    assert.deepEqual(calls[1].body, { title: "Museum sources failing: met" });
  });
  it("closes the issue when all recover", async () => {
    const calls = await run("manual", "", "Museum sources failing: met");
    assert.deepEqual(calls.map((c) => c.method), ["POST", "PATCH"]);
    assert.deepEqual(calls[1].body, { state: "closed" });
  });
});

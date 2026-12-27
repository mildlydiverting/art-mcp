// The polite-client queue, on its own and through src/lib/http.ts against a
// real local server.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { getJson, HttpError } from "../src/lib/http.js";
import { pauseAsked, queueFor, ServerQueue } from "../src/lib/throttle.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("ServerQueue", () => {
  it("caps requests in flight and spaces their starts", async () => {
    const queue = new ServerQueue({ concurrent: 2, gapMs: 30 });
    const starts: number[] = [];
    let active = 0;
    let most = 0;
    await Promise.all(
      Array.from({ length: 6 }, () =>
        queue.run(async () => {
          starts.push(performance.now());
          most = Math.max(most, ++active);
          await sleep(100);
          active--;
        }),
      ),
    );
    assert.equal(starts.length, 6);
    assert.equal(most, 2);
    starts.slice(1).forEach((t, i) => assert.ok(t - starts[i] >= 29, `gap ${t - starts[i]}ms`));
  });

  it("keeps going after a request fails", async () => {
    const queue = new ServerQueue({ concurrent: 1, gapMs: 0 });
    await assert.rejects(queue.run(() => Promise.reject(new Error("no"))), /no/);
    assert.equal(await queue.run(async () => "ok"), "ok");
  });

  it("waits out a short pause, and refuses at once during a long one", async () => {
    const queue = new ServerQueue({ concurrent: 1, gapMs: 0 });
    queue.pause(80);
    const from = performance.now();
    await queue.run(async () => {});
    assert.ok(performance.now() - from >= 79);

    let sent = false;
    const inFlight = queue.run(() => sleep(50));
    const queued = queue.run(async () => {
      sent = true;
    });
    queue.pause(30_000);
    await assert.rejects(queued, /slow down; try again in 30 seconds/);
    assert.equal(sent, false);
    await inFlight;
  });
});

describe("queueFor", () => {
  it("shares a queue within a museum, not between museums", () => {
    assert.equal(queueFor("https://id.rijksmuseum.nl/1"), queueFor("https://data.rijksmuseum.nl/search"));
    assert.equal(queueFor("https://api.vam.ac.uk/a"), queueFor("https://api.vam.ac.uk/b"));
    assert.notEqual(queueFor("https://api.vam.ac.uk/a"), queueFor("https://api.smk.dk/a"));
  });
});

describe("pauseAsked", () => {
  const res = (status: number, retryAfter?: string) =>
    new Response(null, { status, headers: retryAfter ? { "Retry-After": retryAfter } : {} });

  it("reads Retry-After as seconds or a date", () => {
    assert.equal(pauseAsked(res(429, "7"), false), 7_000);
    assert.equal(pauseAsked(res(503, "7"), false), 7_000);
    const ms = pauseAsked(res(429, new Date(Date.now() + 20_000).toUTCString()), false) ?? 0;
    assert.ok(ms > 18_000 && ms <= 20_000, `${ms}`);
  });

  it("backs off further on a repeat, and ignores ordinary errors", () => {
    assert.equal(pauseAsked(res(429), false), 2_000);
    assert.equal(pauseAsked(res(429), true), 60_000);
    assert.equal(pauseAsked(res(503), false), undefined);
    assert.equal(pauseAsked(res(500, "7"), false), undefined);
  });
});

describe("requests that are asked to slow down", () => {
  const hits: Record<string, number> = {};
  const server = createServer((req, res) => {
    const path = req.url ?? "";
    hits[path] = (hits[path] ?? 0) + 1;
    if (path === "/once" && hits[path] === 1) res.writeHead(429, { "Retry-After": "1" });
    if (path.startsWith("/long")) res.writeHead(429, { "Retry-After": "3600" });
    res.end("{}");
  });
  let base = "";
  before(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => server.close());

  it("waits as long as asked, then tries once more", async () => {
    const from = performance.now();
    await getJson(`${base}/once`);
    assert.ok(performance.now() - from >= 990);
    assert.equal(hits["/once"], 2);
  });

  it("stops sending when the pause is long, and hides the key", async () => {
    const isPause = (err: unknown) =>
      err instanceof HttpError && err.status === 429 && /try again in 3600 seconds/.test(err.message) && !/k3y/.test(err.url ?? "");
    await assert.rejects(getJson(`${base}/long?key=k3y`, { secret: "k3y" }), isPause);
    await assert.rejects(getJson(`${base}/other?key=k3y`, { secret: "k3y" }), isPause);
    assert.equal(hits["/long?key=k3y"], 1);
    assert.equal(hits["/other?key=k3y"], undefined);
  });
});

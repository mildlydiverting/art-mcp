// Tests for the key-safety behaviour of src/lib/http.ts. They run against real
// local HTTP servers, not a mocked fetch, so they check what Node's fetch
// actually does with redirects and headers.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { getJson, HttpError, postJson, redact } from "../src/lib/http.js";

const KEY = "s3cret-key/with+chars";

/** Start a server on a free port; returns its base URL. */
async function serve(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** The "other host": records the requests that reach it. */
const seen: IncomingMessage[] = [];
const other = createServer((req, res) => {
  seen.push(req);
  res.setHeader("Content-Type", "application/json");
  res.end('{"ok":true}');
});

/** The museum API stand-in. Each path is one scenario. */
let otherUrl = "";
const museum = createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://x").pathname;
  if (path === "/redirect") {
    res.writeHead(302, { Location: `${otherUrl}/landing` });
    res.end();
  } else if (path === "/not-json") {
    // A 200 whose body starts with the key: V8's JSON error would quote it.
    res.end(`${KEY} is not JSON`);
  } else if (path === "/error") {
    res.writeHead(500, "Internal Server Error");
    res.end();
  } else {
    res.setHeader("Content-Type", "application/json");
    res.end('{"ok":true}');
  }
});

let base = "";
before(async () => {
  otherUrl = await serve(other);
  base = await serve(museum);
});
after(() => {
  museum.close();
  other.close();
});

async function rejection(promise: Promise<unknown>): Promise<HttpError> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpError, `expected HttpError, got ${err}`);
    return err;
  }
  assert.fail("expected the request to fail");
}

describe("redirects", () => {
  it("without a secret, fetch forwards a custom key header to the new host", async () => {
    // Not a test of our code: it shows the risk the `secret` option closes.
    seen.length = 0;
    await getJson(`${base}/redirect`, { headers: { "x-api-key": KEY } });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].headers["x-api-key"], KEY);
  });

  it("refuses a redirect when the request carries a secret (GET)", async () => {
    seen.length = 0;
    const err = await rejection(
      getJson(`${base}/redirect`, { headers: { "x-api-key": KEY }, secret: KEY }),
    );
    assert.match(err.message, /Refused a redirect/);
    assert.equal(seen.length, 0, "the other host must not be contacted");
  });

  it("refuses a redirect when the request carries a secret (POST)", async () => {
    seen.length = 0;
    const err = await rejection(
      postJson(`${base}/redirect`, {}, { headers: { "auth-token": KEY }, secret: KEY }),
    );
    assert.match(err.message, /Refused a redirect/);
    assert.equal(seen.length, 0);
  });

  it("still follows redirects for keyless requests", async () => {
    seen.length = 0;
    assert.deepEqual(await getJson(`${base}/redirect`), { ok: true });
    assert.equal(seen.length, 1);
  });
});

describe("error text", () => {
  it("a non-JSON 200 fails with a fixed message that does not quote the body", async () => {
    const err = await rejection(getJson(`${base}/not-json`, { secret: KEY }));
    assert.equal(err.message, "Response was not valid JSON");
    assert.ok(!err.message.includes(KEY.slice(0, 6)));
  });

  it("the fixed message applies to keyless requests too", async () => {
    const err = await rejection(getJson(`${base}/not-json`));
    assert.equal(err.message, "Response was not valid JSON");
  });

  it("redacts a key carried in the URL from the error's url", async () => {
    const url = `${base}/error?api_key=${encodeURIComponent(KEY)}`;
    const err = await rejection(getJson(url, { secret: KEY }));
    assert.equal(err.status, 500);
    assert.ok(!err.url?.includes(encodeURIComponent(KEY)));
    assert.ok(err.url?.includes("[redacted]"));
  });

  it("redacts a key from a network failure message", async () => {
    // Nothing listens on port 9 here, so the connection is refused.
    const err = await rejection(
      getJson(`http://127.0.0.1:9/?k=${KEY}`, { secret: KEY, timeoutMs: 2_000 }),
    );
    assert.ok(!err.message.includes(KEY));
    assert.ok(!err.url?.includes(KEY));
  });

  it("a normal keyed request still works", async () => {
    assert.deepEqual(
      await getJson(`${base}/ok`, { headers: { "x-api-key": KEY }, secret: KEY }),
      { ok: true },
    );
  });
});

describe("redact", () => {
  it("replaces raw and URL-encoded forms", () => {
    const text = `a ${KEY} b ${encodeURIComponent(KEY)} c`;
    assert.equal(redact(text, KEY), "a [redacted] b [redacted] c");
  });

  it("leaves text alone when there is no secret", () => {
    assert.equal(redact("nothing here", undefined), "nothing here");
    assert.equal(redact("nothing here", ""), "nothing here");
  });

  it("is fast on long input", () => {
    const long = " ".repeat(100_000) + KEY;
    const start = performance.now();
    assert.ok(redact(long, KEY).endsWith("[redacted]"));
    assert.ok(performance.now() - start < 100);
  });
});

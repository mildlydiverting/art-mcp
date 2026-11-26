// Paris Musées reports GraphQL failures in a 200 body. This checks that the
// key never reaches the error message, using a local stand-in for the API.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const KEY = "pm-test-key-0123456789";
let errorText = "";

const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ errors: [{ message: errorText }] }));
  });
});

let parismusees: typeof import("../src/providers/parismusees.js").parisMuseesProvider;
const realFetch = globalThis.fetch;

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // Send the provider's requests to the local server instead of the real API.
  globalThis.fetch = (input, init) =>
    realFetch(String(input).replace("https://apicollections.parismusees.paris.fr", local), init);
  process.env.PARISMUSEES_API_KEY = KEY;
  ({ parisMuseesProvider: parismusees } = await import("../src/providers/parismusees.js"));
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

describe("Paris Musées GraphQL errors", () => {
  it("redacts the key and caps the text", async () => {
    errorText = `Invalid token ${KEY} ` + "x".repeat(1_000);
    await assert.rejects(parismusees.search("monet", 5), (err: Error) => {
      assert.ok(!err.message.includes(KEY));
      assert.ok(!err.message.includes(KEY.slice(0, 10)));
      assert.ok(err.message.includes("[redacted]"));
      assert.ok(err.message.length <= "Paris Musées API error: ".length + 200);
      return true;
    });
  });
});

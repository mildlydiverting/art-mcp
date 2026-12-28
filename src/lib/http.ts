import { VERSION } from "../version.js";
import { MAX_WAIT_MS, PausedError, pauseAsked, queueFor } from "./throttle.js";

const DEFAULT_TIMEOUT_MS = 15_000;

// Sent on every museum request, so it should say which version is calling.
const USER_AGENT = `art-mcp/${VERSION} (+https://github.com/mildlydiverting/art-mcp; MCP server)`;

/**
 * The Art Institute of Chicago asks API clients to identify themselves in an
 * `AIC-User-Agent` header (https://api.artic.edu/docs/#user-agent). Without it,
 * Cloudflare serves a bot challenge (403, `cf-mitigated: challenge`) on both
 * the API and the IIIF image host, which share the artic.edu domain.
 */
function hostHeaders(url: string): Record<string, string> {
  try {
    const host = new URL(url).hostname;
    if (host === "artic.edu" || host.endsWith(".artic.edu")) {
      return { "AIC-User-Agent": USER_AGENT };
    }
  } catch {
    // An unparseable URL fails in fetch with a clearer message.
  }
  return {};
}

const REDACTED = "[redacted]";

/**
 * Replace every occurrence of `secret` in `text`, raw or URL-encoded, with
 * `[redacted]`. Plain string search, not a regular expression, so a key full
 * of punctuation needs no escaping and long input cannot slow it down.
 */
export function redact(text: string, secret: string | undefined): string {
  if (!secret) return text;
  let out = text;
  for (const form of new Set([secret, encodeURIComponent(secret)])) {
    out = out.split(form).join(REDACTED);
  }
  return out;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly url?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** A refusal for asking too often, with the pause the server wants. */
class TooManyRequests extends HttpError {
  constructor(
    cause: HttpError,
    readonly pauseMs: number,
  ) {
    super(cause.message, cause.status, cause.url);
  }
}

/**
 * Send a request when its server's queue allows. If the server says it is too
 * busy, pause that queue, then try once more if the pause is short.
 */
async function request<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number | undefined,
  read: (res: Response) => Promise<T>,
  secret?: string,
): Promise<T> {
  const queue = queueFor(url);
  for (let repeat = false; ; repeat = true) {
    try {
      // The timeout starts inside, so time spent queueing does not use it up.
      return await queue.run(() => send(url, init, timeoutMs, read, secret, repeat));
    } catch (err) {
      if (err instanceof PausedError) throw new HttpError(err.message, 429, redact(url, secret));
      if (!(err instanceof TooManyRequests)) throw err;
      queue.pause(err.pauseMs);
      if (repeat || err.pauseMs > MAX_WAIT_MS) {
        throw new HttpError(new PausedError(err.pauseMs).message, err.status, err.url);
      }
    }
  }
}

/**
 * Fetch with a timeout that covers the whole exchange, body included. `read`
 * consumes the response while the timer is still running; the timer used to
 * be cleared as soon as headers arrived, so a stalled body hung forever.
 */
async function send<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number | undefined,
  read: (res: Response) => Promise<T>,
  secret: string | undefined,
  repeat: boolean,
): Promise<T> {
  timeoutMs ??= DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Errors keep the URL for debugging, so a key in the query string goes too.
  const fail = (message: string, status?: number) =>
    new HttpError(redact(message, secret), status, redact(url, secret));
  try {
    const res = await fetch(url, {
      ...init,
      // A request that carries a key never follows a redirect. On a
      // cross-origin redirect fetch drops only `Authorization` and cookies, so
      // a custom header such as `x-api-key` would go to the new host.
      ...(secret ? { redirect: "error" as const } : {}),
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        ...hostHeaders(url),
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      if (res.status === 403) await logRefusal(res, url, secret);
      const error = fail(`Request failed with status ${res.status} ${res.statusText}`, res.status);
      const pauseMs = pauseAsked(res, repeat);
      throw pauseMs === undefined ? error : new TooManyRequests(error, pauseMs);
    }
    return await read(res);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw fail(`Request timed out after ${timeoutMs}ms`);
    }
    if (secret && isRedirectRefusal(err)) {
      throw fail("Refused a redirect on a request that carries an API key");
    }
    throw fail(`Request failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}

/** Headers that help show who refused a request: the museum or a filter in front. */
const REFUSAL_HEADERS = ["server", "via", "cf-ray", "cf-mitigated", "x-cache", "retry-after"];

/**
 * Note on stderr what came with a 403. It goes to the server's log, not into
 * the error: the body is a stranger's text and need not reach the model.
 */
async function logRefusal(res: Response, url: string, secret: string | undefined): Promise<void> {
  const headers = REFUSAL_HEADERS.flatMap((name) => {
    const value = res.headers.get(name);
    return value ? [`${name}: ${value}`] : [];
  });
  // A body that cannot be read must not replace the 403 with another error.
  const body = await res.text().catch(() => "");
  // Redact before cutting, so a cut cannot leave part of a key behind.
  const start = redact(body, secret).replace(/\s+/g, " ").trim().slice(0, 300);
  console.error(
    redact(`[art-mcp] 403 from ${url} | ${headers.join("; ")} | ${start}`, secret),
  );
}

/** Node's fetch (undici) reports `redirect: "error"` as "unexpected redirect". */
function isRedirectRefusal(err: unknown): boolean {
  const cause = err instanceof Error ? err.cause : undefined;
  return cause instanceof Error && /redirect/i.test(cause.message);
}

/**
 * Parse a body as JSON with a fixed error message. `res.json()` throws V8's
 * SyntaxError, which quotes the start of the body: if an upstream echoed the
 * key back, the key would end up in the error shown to the user.
 */
async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError("Response was not valid JSON", res.status);
  }
}

export interface JsonOptions {
  timeoutMs?: number;
  /** Extra request headers, e.g. an `x-api-key` or a non-default `Accept`. */
  headers?: Record<string, string>;
  /**
   * The API key or token this request carries, in a header or in the URL.
   * When set, redirects are refused and the key is redacted from errors.
   */
  secret?: string;
}

/** Fetch a URL and parse the body as JSON. */
export async function getJson<T = unknown>(
  url: string,
  options?: number | JsonOptions,
): Promise<T> {
  // The second argument used to be a bare timeout; keep that call shape working.
  const { timeoutMs, headers, secret }: JsonOptions =
    typeof options === "number" ? { timeoutMs: options } : (options ?? {});
  return request(
    url,
    { headers: { Accept: "application/json", ...headers } },
    timeoutMs,
    readJson<T>,
    secret,
  );
}

/** POST a JSON body and parse the response as JSON. */
export async function postJson<T = unknown>(
  url: string,
  body: unknown,
  options: JsonOptions = {},
): Promise<T> {
  return request(
    url,
    {
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...options.headers,
      },
    },
    options.timeoutMs,
    readJson<T>,
    options.secret,
  );
}

/** Fetch a URL and return the raw bytes plus content type. */
export async function getBytes(
  url: string,
  timeoutMs?: number,
): Promise<{ bytes: Uint8Array; contentType: string | null }> {
  return request(url, {}, timeoutMs, async (res) => ({
    bytes: new Uint8Array(await res.arrayBuffer()),
    contentType: res.headers.get("content-type"),
  }));
}

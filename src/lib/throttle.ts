// Be a polite client. Every museum request passes through here, so no search,
// however large, and no run of searches can flood a museum's server.
//
// Each server has a queue: a few requests at a time, with a short gap between
// starts. When a server says it is too busy, its whole queue pauses.

interface Limits {
  /** Requests in flight at once. */
  concurrent: number;
  /** Shortest time between two requests starting. */
  gapMs: number;
}

/** For servers that publish no limit, or one well above this (5 a second). */
const DEFAULT: Limits = { concurrent: 3, gapMs: 200 };

/**
 * Servers that need their own limits, checked 2026-12-27. Hosts on one line
 * share a queue. Hourly and daily quotas (Harvard, Smithsonian, Paris Musées)
 * are not counted here: a museum that enforces one answers 429, handled below.
 */
const SERVERS: { hosts: string[]; limits: Limits }[] = [
  // Asks for at most 80 a second. A search needs one request per result.
  // https://metmuseum.github.io/
  { hosts: ["collectionapi.metmuseum.org"], limits: { concurrent: 6, gapMs: 50 } },
  // 60 a minute without an account; images one at a time, a second apart.
  // https://api.artic.edu/docs/
  { hosts: ["api.artic.edu"], limits: { concurrent: 1, gapMs: 1_000 } },
  { hosts: ["www.artic.edu"], limits: { concurrent: 1, gapMs: 1_000 } },
  // robots.txt asks for five seconds between requests (Crawl-delay: 5). The API
  // and the images are on the same host. Its docs list 429 but give no number.
  // https://kokoelma.kansallisgalleria.fi/robots.txt
  { hosts: ["kokoelma.kansallisgalleria.fi"], limits: { concurrent: 1, gapMs: 5_000 } },
  // No published limit, but a search needs several requests per result.
  { hosts: ["data.rijksmuseum.nl", "id.rijksmuseum.nl"], limits: { concurrent: 6, gapMs: 100 } },
  // No published limit; the search service struggles at times.
  { hosts: ["data.getty.edu"], limits: { concurrent: 2, gapMs: 250 } },
  // Counts processing time per client, so one query at a time.
  // https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual
  { hosts: ["query.wikidata.org"], limits: { concurrent: 1, gapMs: 500 } },
  // One connection for most users, with a small delay.
  // https://wikitech.wikimedia.org/wiki/Robot_policy
  {
    hosts: ["www.wikidata.org", "commons.wikimedia.org", "upload.wikimedia.org"],
    limits: { concurrent: 1, gapMs: 200 },
  },
];

/** Longest pause worth waiting out; past this, tell the user instead. */
export const MAX_WAIT_MS = 10_000;

/** Pauses for a server that says "too many requests" but not for how long. */
const FIRST_PAUSE_MS = 2_000;
const REPEAT_PAUSE_MS = 60_000;

/** The server has asked for a longer pause than we will wait out. */
export class PausedError extends Error {
  constructor(waitMs: number) {
    super(`This museum has asked us to slow down; try again in ${Math.ceil(waitMs / 1000)} seconds`);
    this.name = "PausedError";
  }
}

export class ServerQueue {
  private active = 0;
  private nextStart = 0;
  private pausedUntil = 0;
  private timer: NodeJS.Timeout | undefined;
  private waiting: { start: () => void; refuse: (err: Error) => void }[] = [];

  constructor(private readonly limits: Limits) {}

  /** Run `task` when it is this request's turn. */
  async run<T>(task: () => Promise<T>): Promise<T> {
    await new Promise<void>((start, refuse) => {
      this.waiting.push({ start, refuse });
      this.pump();
    });
    try {
      return await task();
    } finally {
      this.active--;
      this.pump();
    }
  }

  /** Send nothing for `ms`. Never shortens a pause already in force. */
  pause(ms: number): void {
    this.pausedUntil = Math.max(this.pausedUntil, performance.now() + ms);
    this.pump();
  }

  private pump(): void {
    const pause = this.pausedUntil - performance.now();
    if (pause > MAX_WAIT_MS) {
      for (const { refuse } of this.waiting.splice(0)) refuse(new PausedError(pause));
      return;
    }
    while (this.waiting.length && this.active < this.limits.concurrent && !this.timer) {
      const now = performance.now();
      const delay = Math.max(this.nextStart, this.pausedUntil) - now;
      if (delay > 0) {
        this.timer = setTimeout(() => {
          this.timer = undefined;
          this.pump();
        }, Math.ceil(delay));
        return;
      }
      this.active++;
      this.nextStart = now + this.limits.gapMs;
      this.waiting.shift()?.start();
    }
  }
}

const queues = new Map<string, ServerQueue>();

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    // An unparseable URL fails in fetch with a clearer message.
    return "";
  }
}

/** The queue for this URL's server. */
export function queueFor(url: string): ServerQueue {
  const host = hostOf(url);
  const server = SERVERS.find((s) => s.hosts.includes(host));
  const key = server?.hosts[0] ?? host;
  let queue = queues.get(key);
  if (!queue) queues.set(key, (queue = new ServerQueue(server?.limits ?? DEFAULT)));
  return queue;
}

/**
 * How long a response asks us to stay away, or undefined if it does not ask.
 * 429 always does; 503 only with a `Retry-After` header (seconds, or a date).
 */
export function pauseAsked(res: Response, repeat: boolean): number | undefined {
  if (res.status !== 429 && res.status !== 503) return undefined;
  const header = res.headers.get("retry-after")?.trim();
  if (header) {
    const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
    if (Number.isFinite(ms)) return Math.max(ms, 1_000);
  }
  if (res.status === 503) return undefined;
  return repeat ? REPEAT_PAUSE_MS : FIRST_PAUSE_MS;
}

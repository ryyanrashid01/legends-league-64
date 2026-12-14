/**
 * A deliberately slow Lichess client.
 *
 * Lichess asks for one request at a time and publishes no per-endpoint limits,
 * so politeness is the contract rather than a number to optimise against. Every
 * call here goes through one queue: there is no concurrency to tune, and a 429
 * backs off for a full minute before retrying. They have said outright that they
 * would rather add an endpoint than have anyone scrape, so if this ever needs to
 * go faster, the answer is to ask them, not to parallelise.
 *
 * A token is optional — the broadcast read endpoints are public — but free, and
 * it makes the traffic identifiable rather than anonymous.
 */

const BASE = "https://lichess.org";
const RETRY_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 4;
/**
 * A gap between calls, on top of being strictly serial. One second drew a 429
 * after roughly forty requests, so this is deliberately slower than it needs to
 * be: the jobs are nightly and nobody is waiting on them.
 */
const POLITE_GAP_MS = 2_500;

export interface LichessClientOptions {
  token?: string;
  userAgent?: string;
  /** Called before each wait, so a long job can report why it is idle. */
  onWait?: (ms: number, reason: string) => void;
}

export class LichessClient {
  private readonly token?: string;
  private readonly userAgent: string;
  private readonly onWait: (ms: number, reason: string) => void;
  /** The single-file queue. Every request awaits the previous one. */
  private chain: Promise<unknown> = Promise.resolve();
  private requestCount = 0;

  constructor(options: LichessClientOptions = {}) {
    this.token = options.token ?? process.env.LICHESS_TOKEN ?? undefined;
    this.userAgent =
      options.userAgent ??
      process.env.LICHESS_USER_AGENT ??
      "legends-league-64/0.1";
    this.onWait = options.onWait ?? (() => {});
  }

  get requests(): number {
    return this.requestCount;
  }

  private headers(accept: string): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: accept,
      "User-Agent": this.userAgent,
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    return headers;
  }

  private sleep(ms: number, reason: string): Promise<void> {
    this.onWait(ms, reason);
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** Queue a request so that only ever one is in flight. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.chain.then(task, task);
    // Keep the chain alive even when a request rejects.
    this.chain = next.catch(() => {});
    return next;
  }

  private async request(path: string, accept: string): Promise<Response> {
    return this.enqueue(async () => {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        if (this.requestCount > 0) await this.sleep(POLITE_GAP_MS, "polite gap");
        this.requestCount += 1;

        const response = await fetch(`${BASE}${path}`, {
          headers: this.headers(accept),
        });

        if (response.status === 429) {
          const retryAfter = Number(response.headers.get("retry-after"));
          const wait = Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : RETRY_AFTER_MS;
          await this.sleep(Math.max(wait, RETRY_AFTER_MS), "rate limited (429)");
          continue;
        }

        if (response.status >= 500) {
          await this.sleep(5_000 * attempt, `server error ${response.status}`);
          continue;
        }

        if (!response.ok) {
          throw new Error(`Lichess ${response.status} for ${path}`);
        }
        return response;
      }
      throw new Error(`Lichess gave up after ${MAX_ATTEMPTS} attempts: ${path}`);
    });
  }

  /** Newline-delimited JSON, which is what the broadcast list returns. */
  async getNdjson<T>(path: string): Promise<T[]> {
    const response = await this.request(path, "application/x-ndjson");
    const body = await response.text();
    return body
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as T);
  }

  async getJson<T>(path: string): Promise<T> {
    const response = await this.request(path, "application/json");
    return (await response.json()) as T;
  }

  async getPgn(path: string): Promise<string> {
    const response = await this.request(path, "application/x-chess-pgn");
    return response.text();
  }
}

// --- Response shapes, as the live API actually returns them -----------------

export interface BroadcastRound {
  id: string;
  name: string;
  slug: string;
  startsAt?: number;
  finishedAt?: number;
  finished?: boolean;
  ongoing?: boolean;
  url?: string;
}

export interface BroadcastTour {
  id: string;
  name: string;
  slug: string;
  tier?: number;
  createdAt?: number;
  dates?: number[];
  url?: string;
  info?: {
    format?: string;
    /** Free text, as typed by the organiser: "90 min / 40 moves + 30 min". */
    tc?: string;
    /**
     * Lichess's own classification: "standard", "rapid" or "blitz". Far more
     * reliable than parsing `tc`, and preferred wherever it is present.
     */
    fideTC?: string;
    location?: string;
    timeZone?: string;
    website?: string;
  };
}

export interface BroadcastListEntry {
  tour: BroadcastTour;
  /** Absent on the `top` archive, which lists tournaments without rounds. */
  rounds?: BroadcastRound[];
}

/**
 * `/api/broadcast/top` wraps its `past` list in a page object. This is the
 * endpoint to use for a historical walk: `/api/broadcast?page=N` is ordered by
 * creation, not by date, and returns the same recent window however deep you
 * page — sixty pages of it reach no further back than two weeks.
 */
export interface BroadcastTopResponse {
  active: BroadcastListEntry[];
  upcoming: BroadcastListEntry[];
  past: {
    currentPage: number;
    maxPerPage: number;
    currentPageResults: BroadcastListEntry[];
    previousPage: number | null;
    nextPage: number | null;
  };
}

/**
 * `/api/broadcast/search?q=` — the only endpoint that reaches historical
 * broadcasts.
 *
 * Neither list endpoint can: `/api/broadcast?page=N` ignores its page
 * parameter outright (pages 1, 40, 100 and 200 return identical bytes), and
 * `/api/broadcast/top` caps at five pages of recent, mostly amateur events.
 * Search takes a name and returns tournaments across every year, each with the
 * id needed to fetch its rounds.
 */
export interface BroadcastSearchPage {
  currentPage: number;
  maxPerPage: number;
  currentPageResults: { tour: BroadcastTour }[];
  previousPage: number | null;
  nextPage: number | null;
}

/** Map Lichess's fideTC onto our format enum. */
export function formatFromFideTc(
  fideTc: string | undefined | null,
): "classical" | "rapid" | "blitz" | null {
  if (!fideTc) return null;
  const value = fideTc.trim().toLowerCase();
  if (value === "standard" || value === "classical") return "classical";
  if (value === "rapid") return "rapid";
  if (value === "blitz") return "blitz";
  return null;
}

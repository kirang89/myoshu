// How long online-go.com takes to answer, so the app on the fake OGS feels the way it does on OGS:
// skeletons and spinners show for as long, and calls made one after another add up the same.
//
// Measured on 2026-12-09 from a home connection, three tries each: connecting takes ~15 ms, and
// the rest is OGS working, 400-900 ms depending on the call. Calls that need a token (overview,
// challenges, OAuth) weren't measured; they're set like the ones that were. The socket's net/ping
// round trip was 310-410 ms, so a message takes ~180 ms each way.

export interface Latency {
  /** How long to wait before answering this request, ms. */
  request(method: string, path: string, search: string): number;
  /** How long a socket message takes to arrive, either way, ms. */
  oneWay(): number;
}

export const NO_LATENCY: Latency = { request: () => 0, oneWay: () => 0 };

/** Median server times per call, ms; the first that matches wins. */
const REQUESTS: ReadonlyArray<readonly [method: string, path: RegExp, ms: number]> = [
  ['OPTIONS', /./, 150],
  ['POST', /^\/oauth2\//, 500],
  ['GET', /^\/api\/v1\/ui\/config$/, 600],
  ['GET', /^\/api\/v1\/ui\/overview$/, 650],
  ['GET', /^\/api\/v1\/players\/\d+$/, 400],
  // The page of finished games; the one-game tally (page_size=1, below) is slower, at 830.
  ['GET', /^\/api\/v1\/players\/\d+\/games\/?$/, 600],
  ['GET', /^\/termination-api\//, 900],
  ['POST', /^\/api\/v1\/challenges/, 600],
  ['DELETE', /^\/api\/v1\/challenges/, 500],
];
const OTHER_MS = 500;
const TALLY_MS = 830;
const ONE_WAY_MS = 180;

/**
 * OGS's timings times [scale] (0 turns them off, 2 is a slow connection). Each wait varies ±25%
 * around the median, and one in twenty takes two to three times as long, as some of OGS's do.
 */
export function prodLatency(scale = 1, random: () => number = Math.random): Latency {
  if (scale <= 0) {
    return NO_LATENCY;
  }
  const vary = (ms: number): number => {
    const spread = ms * (0.75 + random() * 0.5);
    const slow = random() < 0.05 ? 2 + random() : 1;
    return Math.round(spread * slow * scale);
  };
  return {
    request(method, path, search) {
      const tally = /[?&]page_size=1(&|$)/.test(search);
      const median = tally ? TALLY_MS : (REQUESTS.find(([m, pattern]) => m === method && pattern.test(path))?.[2] ?? OTHER_MS);
      return vary(median);
    },
    // No slow tail here: a late message would hold up every one after it.
    oneWay: () => Math.round(ONE_WAY_MS * (0.75 + random() * 0.5) * scale),
  };
}

/**
 * Delivers messages after their latency, in the order they were sent, as one connection does:
 * each waits at least as long as the one before it. One queue and one timer, so two messages due
 * in the same millisecond can't swap.
 */
export function inOrder(latency: Latency, timers: Set<ReturnType<typeof setTimeout>>): (deliver: () => void) => void {
  const queue: Array<{ readonly at: number; readonly deliver: () => void }> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pump = (): void => {
    if (timer) {
      timers.delete(timer);
      timer = null;
    }
    while (queue.length > 0 && (queue[0]?.at ?? 0) <= Date.now()) {
      queue.shift()?.deliver();
    }
    const next = queue[0];
    if (next) {
      timer = setTimeout(pump, next.at - Date.now());
      timers.add(timer);
    }
  };
  return deliver => {
    const at = Math.max(Date.now() + latency.oneWay(), queue.at(-1)?.at ?? 0);
    queue.push({ at, deliver });
    if (!timer) {
      pump();
    }
  };
}

/**
 * Stops password guessing and request floods: at most `max` tries per key in a time window.
 *
 * Counts are kept in memory, so they start again when the backend restarts and each server counts
 * on its own. That is enough to slow an attacker right down, but it is not a hard guarantee;
 * a shared store such as Redis would be needed for that.
 */
const MAX_KEYS = 20_000; // a flood of made-up keys must not eat all the memory

export class AttemptLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = 0;

  constructor(private max: number, private windowMs: number) {}

  /** Records a try. Returns false when the key has used up its tries. */
  hit(key: string, now = Date.now()): boolean {
    return this.allowed(key, this.max, now);
  }

  /** Same as hit, with the allowance given at the call. Lets one limiter serve several limits. */
  allowed(key: string, max: number, now = Date.now()): boolean {
    this.maybeSweep(now);
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= max) {
      this.hits.set(key, recent); // keep the window honest, but do not count a refused try
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  /** How many tries are left, for a message to the person. */
  remaining(key: string, max = this.max, now = Date.now()): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    return Math.max(0, max - recent.length);
  }

  reset(key: string) {
    this.hits.delete(key);
  }

  /** Number of keys being tracked. Used by the tests. */
  get size() {
    return this.hits.size;
  }

  /**
   * Drops keys whose window has passed. Runs at most once a second, and always when the map is too big.
   * If sweeping is not enough, the oldest keys go, so memory stays bounded whatever an attacker sends.
   */
  private maybeSweep(now: number) {
    const tooBig = this.hits.size > MAX_KEYS;
    if (!tooBig && now - this.lastSweep < 1000) return;
    this.lastSweep = now;
    for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    if (this.hits.size <= MAX_KEYS) return;
    // Still too big: the oldest entries go first (a Map keeps insertion order).
    const over = this.hits.size - MAX_KEYS;
    let dropped = 0;
    for (const k of this.hits.keys()) {
      this.hits.delete(k);
      if (++dropped >= over) break;
    }
  }
}

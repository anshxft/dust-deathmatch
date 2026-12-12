/**
 * Anti-farming rules for the chain server. Kill counts come from the browser, so these cannot prove a match was
 * played; they make a script spend about as long as a player would, and cap how much one address can take.
 *
 * The server never learns the game mode, so the rules hold for all of them: the fastest real end of any match is
 * well over MIN_MATCH_SEC, and nobody kills faster than one bot per MIN_SEC_PER_KILL over a whole match.
 */

/** Earliest a match can be settled, seconds after it was started. */
export const MIN_MATCH_SEC = 45;
export const MIN_SEC_PER_KILL = 3;
/** Crates sit far apart: two may be close to the spawn, then at most one more every CRATE_GAP_SEC. */
export const CRATE_GAP_SEC = 5;
const FIRST_CRATES = 2;
const HOUR_MS = 3_600_000;

/** What one IP address may do in an hour. */
export const IP_LIMITS = { matches: 12, crates: 96, kills: 300 } as const;
export type LimitKind = keyof typeof IP_LIMITS;

export type MatchInfo = {
  crates: number;
  /** ms since epoch, taken when the start request arrived */
  startedAt: number;
  /** the one address this match belongs to, once it has signed something */
  player?: string;
  /** kills of an accepted settle: a retry of it is not judged again */
  acceptedKills?: number;
  /** crate indices asked for, to pace them (memory only) */
  asked?: Set<number>;
};

/** Why this settle cannot be real yet, or null. */
export function settleRefusal(startedAt: number, kills: number, now: number): string | null {
  const need = Math.max(MIN_MATCH_SEC, kills * MIN_SEC_PER_KILL);
  const elapsed = (now - startedAt) / 1000;
  return elapsed >= need ? null : `too soon for ${kills} kills: try again in ${Math.ceil(need - elapsed)} s`;
}

/** Why this crate cannot have been reached yet, or null. Asking again for the same crate is always fine. */
export function crateRefusal(match: MatchInfo, index: number, now: number): string | null {
  const asked = (match.asked ??= new Set());
  if (asked.has(index)) return null;
  const allowed = FIRST_CRATES + Math.floor((now - match.startedAt) / 1000 / CRATE_GAP_SEC);
  return asked.size < allowed ? null : "crates opened faster than they can be reached: try again shortly";
}

/** Sliding one-hour budgets per IP. In memory: they reset on restart, which is fine for one instance. */
export function createIpLimits(now: () => number = Date.now) {
  const used = new Map<string, { at: number; n: number }[]>();
  return {
    /** Takes `n` from the budget; false (and nothing taken) when it would exceed the limit. */
    take(kind: LimitKind, ip: string, n = 1): boolean {
      const key = `${kind}/${ip}`;
      const recent = (used.get(key) ?? []).filter((e) => now() - e.at < HOUR_MS);
      if (recent.reduce((sum, e) => sum + e.n, 0) + n > IP_LIMITS[kind]) return false;
      if (used.size > 10_000) used.clear();
      used.set(key, [...recent, { at: now(), n }]);
      return true;
    },
  };
}
export type IpLimits = ReturnType<typeof createIpLimits>;

/**
 * The caller's address. Render sits behind Cloudflare, which overwrites cf-connecting-ip; the first entry of
 * x-forwarded-for can be written by the caller, so it is only the fallback for a host without that header.
 */
export function clientIp(headers: Record<string, string | string[] | undefined>, remote: string | undefined): string {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(",")[0].trim();
  return one(headers["cf-connecting-ip"]) || one(headers["x-forwarded-for"]) || remote || "";
}

/** The matches saved on disk. Entries from before start times were kept count as starting now. */
export function parseMatches(raw: string, now: number): Map<number, MatchInfo> {
  const { matches = [] } = JSON.parse(raw) as { matches?: [number, number | MatchInfo][] };
  const out = new Map<number, MatchInfo>();
  for (const [id, saved] of matches) {
    const info = typeof saved === "number" ? { crates: saved, startedAt: now } : saved;
    if (Number.isInteger(id) && Number.isInteger(info?.crates) && Number.isFinite(info.startedAt)) out.set(id, info);
  }
  return out;
}

export function serializeMatches(matches: Map<number, MatchInfo>): string {
  // keep the newest 200: older matches are long over
  return JSON.stringify({ matches: [...matches].slice(-200).map(([id, { asked: _, ...info }]) => [id, info]) });
}

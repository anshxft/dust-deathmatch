/**
 * Chain-server routes for BlackMarket (sealed offers for cosmetic badges). The server relays the player's sealed
 * offer, pays the gas and publishes the sold / not sold result with its KMS proof. It never sees an amount.
 *
 *   GET  /market/player/:address   -> badges, and whether an offer awaits its result
 *   POST /market/offer {player,item,offer,inputProof,offerSignature,deadline,claimSignature}
 *   GET  /market/offer/:player     -> the job started by that POST
 */
import type { BlackMarket } from "../types";

type Job = { status: "pending" | "done" | "error"; [k: string]: unknown };
type Reply = { code: number; body: unknown };

export type MarketDeps = {
  market: BlackMarket;
  serial: <T>(fn: () => Promise<T>) => Promise<T>;
  publicDecrypt: (handles: string[]) => Promise<{ abiEncodedClearValues: string; decryptionProof: string }>;
  readBody: () => Promise<Record<string, unknown>>;
  intIn: (v: unknown, min: number, max: number, name: string) => number;
  address: (v: unknown) => string;
  signature: (v: unknown) => string;
  deadline: (v: unknown) => number;
  errorText: (e: unknown) => string;
  /** The player's encrypted GULCH balance handle; all zero until they have earned a coin. */
  balanceHandle: (player: string) => Promise<string>;
  /** Pause between retries while the RPC node catches up. */
  retryMs?: number;
};

/** Every offer costs the gas wallet two transactions. */
const MAX_OFFERS_PER_HOUR = 30;
/** How far back to look for a player's latest offer. */
const LOOKBACK = 100;
/** Public RPC nodes can lag a block or two behind the node that mined our transaction. */
const RETRIES = 20;
let offerTimes: number[] = [];
const jobs = new Map<string, Job>();

const ok = (body: unknown): Reply => ({ code: 200, body });
const fail = (code: number, error: string): Reply => ({ code, body: { error } });

const hex = (v: unknown, pattern: RegExp, name: string) => {
  if (typeof v !== "string" || !pattern.test(v)) throw new Error(`invalid ${name}`);
  return v;
};

export function createMarket(d: MarketDeps) {
  const { market } = d;

  const latest = async (player: string) => {
    const count = Number(await market.offerCount());
    for (let id = count - 1; id >= Math.max(0, count - LOOKBACK); id--) {
      const o = await market.getOffer(id);
      if (o.player === player) return { id, offer: o };
    }
    return null;
  };

  const caughtUp = async <T>(read: () => Promise<T>): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await read();
      } catch (e) {
        if (attempt >= RETRIES) throw e;
        await new Promise((r) => setTimeout(r, d.retryMs ?? 1500));
      }
    }
  };

  /** Reads a value out of our own transaction's receipt, which cannot be out of date. */
  const emitted = (receipt: { logs: readonly unknown[] } | null, name: string, index: number): unknown => {
    for (const log of receipt?.logs ?? []) {
      const parsed = market.interface.parseLog(log as { topics: string[]; data: string });
      if (parsed?.name === name) return parsed.args[index];
    }
    throw new Error(`${name} event missing from the receipt`);
  };

  /** Publishes sold / not sold for one offer and fills in the job. */
  const settle = async (id: number, job: Job) => {
    const offer = await caughtUp(() => market.getOffer(id));
    let sold = offer.sold;
    if (!offer.settled) {
      const dec = await d.publicDecrypt([offer.won]);
      sold = await d.serial(async () => {
        const tx = await caughtUp(() => market.settleOffer(id, dec.abiEncodedClearValues, dec.decryptionProof));
        job.settleTx = tx.hash;
        return Boolean(emitted(await tx.wait(), "OfferSettled", 3));
      });
    }
    Object.assign(job, { id, item: Number(offer.item), sold, reserveHandle: offer.reserve, paidHandle: offer.paid });
  };

  const start = (player: string, work: (job: Job) => Promise<void>): Reply => {
    const job: Job = { status: "pending" };
    jobs.set(player, job);
    void work(job)
      .then(() => {
        job.status = "done";
      })
      .catch((e) => {
        job.status = "error";
        job.error = d.errorText(e);
      });
    return ok(job);
  };

  const offer = async (b: Record<string, unknown>): Promise<Reply> => {
    const player = d.address(b.player);
    if (jobs.get(player)?.status === "pending") return ok(jobs.get(player));
    // an earlier offer is still waiting for its result: finish that one first
    if (await market.pending(player)) {
      return start(player, async (job) => {
        const found = await latest(player);
        if (!found) throw new Error("offer not found");
        await settle(found.id, job);
        // the offer in this request was not sent, so do not hand back the old result as if it were
        throw new Error("Your earlier offer has now been settled. Send the new one.");
      });
    }
    if (/^0x0{64}$/.test(await d.balanceHandle(player))) return fail(400, "You have no coins yet. Finish a match first.");
    const request = {
      player,
      item: d.intIn(b.item, 0, 2, "item"),
      offer: hex(b.offer, /^0x[0-9a-fA-F]{64}$/, "offer"),
      inputProof: hex(b.inputProof, /^0x[0-9a-fA-F]{2,8000}$/, "inputProof"),
      offerSignature: d.signature(b.offerSignature),
      deadline: d.deadline(b.deadline),
      claimSignature: d.signature(b.claimSignature),
    };
    // refuses a bad signature, an owned badge or an empty balance before any gas is spent
    await market.makeOffer.staticCall(request);
    offerTimes = offerTimes.filter((t) => Date.now() - t < 3_600_000);
    if (offerTimes.length >= MAX_OFFERS_PER_HOUR) return fail(429, "offer limit reached for this hour, try later");
    offerTimes.push(Date.now());
    return start(player, async (job) => {
      const id = await d.serial(async () => {
        const tx = await market.makeOffer(request);
        job.tx = tx.hash;
        return Number(emitted(await tx.wait(), "OfferMade", 1));
      });
      await settle(id, job);
    });
  };

  const playerInfo = async (player: string): Promise<Reply> => {
    const [badges, pending] = await Promise.all([market.badges(player), market.pending(player)]);
    return ok({ badges: Number(badges), pending });
  };

  /** Handles every path under /market. */
  return async (method: string, parts: string[]): Promise<Reply> => {
    const [, what, a] = parts;
    if (method === "POST" && what === "offer") return offer(await d.readBody());
    if (method === "GET" && what === "player" && a) return playerInfo(d.address(a));
    if (method === "GET" && what === "offer" && a) return ok(jobs.get(d.address(a)) ?? { status: "unknown" });
    return fail(404, "not found");
  };
}

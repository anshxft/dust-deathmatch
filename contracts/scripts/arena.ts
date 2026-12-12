/**
 * Chain-server routes for DustArena (sealed crates, match rewards, claim to wallet, leaderboard).
 * The server only relays what the player signed and pays the gas: crate contents and coin amounts are
 * encrypted to the player, so the server never learns them.
 *
 *   GET  /arena/player/:address                       -> public stats + the player's encrypted handles
 *   GET  /arena/leaderboard                           -> { entries: [{ address, kills }] }  (top 10)
 *   POST /arena/crate  {player,matchId,index,signature}       then GET /arena/crate/:player/:matchId/:index
 *   POST /arena/settle {player,matchId,kills,headshots,bountyKills,signature}  then GET /arena/settle/:player/:matchId
 *        (a waiting bounty is paid by POST /match/end, once the targets are revealed)
 *   POST /arena/claim  {player,to,deadline,signature}         then GET /arena/claim/:player
 */
import { ethers } from "hardhat";

import type { DustArena } from "../types";
import { crateRefusal, IpLimits, MatchInfo, settleRefusal } from "./limits";

type Job = { status: "pending" | "done" | "error"; [k: string]: unknown };
type Reply = { code: number; body: unknown };

export type ArenaDeps = {
  arena: DustArena;
  /** the matches this server started */
  matches: Map<number, MatchInfo>;
  saveMatches: () => void;
  ip: string;
  limits: IpLimits;
  now?: () => number;
  serial: <T>(fn: () => Promise<T>) => Promise<T>;
  publicDecrypt: (handles: string[]) => Promise<{ abiEncodedClearValues: string; decryptionProof: string }>;
  readBody: () => Promise<Record<string, unknown>>;
  intIn: (v: unknown, min: number, max: number, name: string) => number;
  address: (v: unknown) => string;
  signature: (v: unknown) => string;
  deadline: (v: unknown) => number;
  errorText: (e: unknown) => string;
  /** a settle holding a kill map was mined: reveal the targets without waiting for the browser to ask */
  onBountySettled: (matchId: number) => void;
};

const LEADERBOARD_PAGE = 200;
const LEADERBOARD_SIZE = 10;
const LEADERBOARD_CACHE_MS = 20_000;
/** A claim needs no match, so it gets its own spend cap: it could otherwise be repeated to drain the gas wallet. */
const MAX_CLAIMS_PER_HOUR = 20;
let claimTimes: number[] = [];

const crateJobs = new Map<string, Job>();
const settleJobs = new Map<string, Job>();
const claimJobs = new Map<string, Job>();
let board: { at: number; entries: { address: string; kills: number }[] } = { at: 0, entries: [] };

const ok = (body: unknown): Reply => ({ code: 200, body });
const fail = (code: number, error: string): Reply => ({ code, body: { error } });
const coder = ethers.AbiCoder.defaultAbiCoder();

/** The kill map the player signed: 4 bits per (round, player), never more kills in it than the match had. */
function killMap(v: unknown, kills: number): bigint {
  if (typeof v !== "string" || !/^\d{1,78}$/.test(v) || BigInt(v) >= 1n << 256n) throw new Error("bountyKills is not a kill map");
  let total = 0n;
  for (let rest = BigInt(v); rest !== 0n; rest >>= 4n) total += rest & 15n;
  if (total > BigInt(kills)) throw new Error("bountyKills holds more kills than the match");
  return BigInt(v);
}

/** A load-balanced RPC node can lag behind the reveal and turn the payment away, so it is tried again. */
const PAY_TRIES = 3;
const PAY_RETRY_MS = 4000;

/** Once a match's targets are revealed, pays its bounty if one is waiting. Returns the transaction hash. */
export async function payBounty(
  arena: DustArena,
  serial: ArenaDeps["serial"],
  matches: Map<number, MatchInfo>,
  matchId: number,
  retryMs = PAY_RETRY_MS,
): Promise<string | undefined> {
  const player = matches.get(matchId)?.player;
  if (!player) return undefined;
  for (let attempt = 1; ; attempt += 1) {
    try {
      if ((await arena.pendingBounty(player, matchId)) === 0n) return undefined;
      return await serial(async () => {
        const tx = await arena.payBounty(player, matchId);
        await tx.wait();
        return tx.hash;
      });
    } catch (e) {
      if (attempt >= PAY_TRIES) throw e;
      await new Promise((r) => setTimeout(r, retryMs));
    }
  }
}

export function createArena(d: ArenaDeps) {
  const { arena } = d;

  /** Off-chain copy of the contract's signature check, so a bad request is refused before it costs gas. */
  const checkSigned = async (action: string, player: string, types: string[], values: unknown[], signature: string) => {
    const digest = await arena.actionDigest(action, player, ethers.keccak256(coder.encode(types, values)));
    if (ethers.verifyMessage(ethers.getBytes(digest), signature) !== player) throw new Error("signature does not match player");
  };

  /** Runs `work` in the background and records how it ended on `job`. A failed job can be requested again. */
  const start = (jobs: Map<string, Job>, key: string, work: (job: Job) => Promise<void>): Reply => {
    const job: Job = { status: "pending" };
    jobs.set(key, job);
    void work(job).catch((e) => {
      job.status = "error";
      job.error = d.errorText(e);
    });
    return ok(job);
  };

  const now = d.now ?? Date.now;
  /** One player per match, so a single match id cannot be farmed with many throw-away keys. */
  const claimMatch = (match: MatchInfo, player: string) => {
    if (match.player && match.player !== player) return false;
    match.player = player;
    d.saveMatches();
    return true;
  };

  const openCrate = async (b: Record<string, unknown>): Promise<Reply> => {
    const player = d.address(b.player);
    const matchId = d.intIn(b.matchId, 1, 1e9, "matchId");
    const match = d.matches.get(matchId);
    if (!match) return fail(404, "unknown match");
    const index = d.intIn(b.index, 0, match.crates - 1, "index");
    const signature = d.signature(b.signature);
    const key = `${player}/${matchId}/${index}`;
    const existing = crateJobs.get(key);
    if (existing && existing.status !== "error") return ok(existing);
    await checkSigned(await arena.ACTION_CRATE(), player, ["uint256", "uint256"], [matchId, index], signature);
    if (!claimMatch(match, player)) return fail(403, "this match belongs to another player");
    const tooFast = crateRefusal(match, index, now());
    if (tooFast) return fail(429, tooFast);
    if (!d.limits.take("crates", d.ip)) return fail(429, "crate limit reached for this hour, try later");
    match.asked!.add(index);
    return start(crateJobs, key, async (job) => {
      const opened = await d.serial(async () => {
        const tx = await arena.openCrate(player, matchId, index, signature);
        return { hash: tx.hash, receipt: await tx.wait() };
      });
      job.tx = opened.hash;
      // the handles come from the transaction's own event: a load-balanced node can still read an empty crate
      const event = opened.receipt?.logs.map((log) => arena.interface.parseLog(log)).find((p) => p?.name === "SealedCrateOpened");
      const crate = event ? (event.args as unknown as { roll: string; coins: string }) : await arena.getCrate(player, matchId, index);
      job.rollHandle = crate.roll;
      job.coinsHandle = crate.coins;
      job.status = "done";
    });
  };

  /** After settlement the crate rolls are public: publish each with its KMS proof so anyone can check it. */
  const revealCrates = async (player: string, matchId: number, job: Job) => {
    const opened = Number(await arena.openedCrates(player, matchId));
    const reveals: string[] = [];
    for (let i = 0; i < 16; i++) {
      if (!(opened & (1 << i))) continue;
      const handle = (await arena.getCrate(player, matchId, i)).roll;
      const dec = await d.publicDecrypt([handle]);
      reveals.push(
        await d.serial(async () => {
          const tx = await arena.revealCrate(player, matchId, i, dec.abiEncodedClearValues, dec.decryptionProof);
          await tx.wait();
          return tx.hash;
        }),
      );
      job.reveals = [...reveals];
    }
  };

  const settle = async (b: Record<string, unknown>): Promise<Reply> => {
    const player = d.address(b.player);
    const matchId = d.intIn(b.matchId, 1, 1e9, "matchId");
    const match = d.matches.get(matchId);
    if (!match) return fail(404, "unknown match");
    const kills = d.intIn(b.kills, 0, 50, "kills");
    const headshots = d.intIn(b.headshots, 0, kills, "headshots");
    const bountyKills = killMap(b.bountyKills, kills);
    const signature = d.signature(b.signature);
    const key = `${player}/${matchId}`;
    const existing = settleJobs.get(key);
    if (existing && existing.status !== "error") return ok(existing);
    const types = ["uint256", "uint8", "uint8", "uint256"];
    await checkSigned(await arena.ACTION_SETTLE(), player, types, [matchId, kills, headshots, bountyKills], signature);
    if (!claimMatch(match, player)) return fail(403, "this match belongs to another player");
    if (match.acceptedKills === undefined || kills > match.acceptedKills) {
      const tooSoon = settleRefusal(match.startedAt, kills, now());
      if (tooSoon) return fail(429, tooSoon);
      if (!d.limits.take("kills", d.ip, kills)) return fail(429, "reward limit reached for this hour, try later");
      match.acceptedKills = kills;
      d.saveMatches();
    }
    return start(settleJobs, key, async (job) => {
      job.tx = await d.serial(async () => {
        const tx = await arena.settleMatch(player, matchId, kills, headshots, bountyKills, signature);
        await tx.wait();
        return tx.hash;
      });
      board = { ...board, at: 0 };
      job.status = "done";
      if (bountyKills !== 0n) d.onBountySettled(matchId);
      // the reward is paid; publishing the proofs is a bonus and must not turn a paid match into an error
      await revealCrates(player, matchId, job).catch((e) => console.warn(`crate reveal for match ${matchId}: ${d.errorText(e)}`));
    });
  };

  const claim = async (b: Record<string, unknown>): Promise<Reply> => {
    const player = d.address(b.player);
    const to = d.address(b.to);
    const deadline = d.deadline(b.deadline);
    const signature = d.signature(b.signature);
    if (claimJobs.get(player)?.status === "pending") return ok(claimJobs.get(player));
    const nonce = await arena.claimNonces(player);
    await checkSigned(await arena.ACTION_CLAIM(), player, ["address", "uint256", "uint256"], [to, nonce, deadline], signature);
    if ((await arena.stats(player)).matches === 0n) return fail(400, "finish a match before claiming");
    // the contract refuses a relayed claim to a contract (EIP-7702 delegated wallets are fine)
    const code = await ethers.provider.getCode(to);
    if (code !== "0x" && !(code.length === 48 && code.startsWith("0xef0100"))) return fail(400, "claim to a normal wallet, not a contract");
    claimTimes = claimTimes.filter((t) => Date.now() - t < 3_600_000);
    if (claimTimes.length >= MAX_CLAIMS_PER_HOUR) return fail(429, "claim limit reached for this hour, try later");
    claimTimes.push(Date.now());
    return start(claimJobs, player, async (job) => {
      job.tx = await d.serial(async () => {
        const tx = await arena.claim(player, to, deadline, signature);
        await tx.wait();
        return tx.hash;
      });
      job.status = "done";
    });
  };

  const leaderboard = async () => {
    if (Date.now() - board.at < LEADERBOARD_CACHE_MS) return board.entries;
    const entries: { address: string; kills: number }[] = [];
    const total = Number(await arena.playerCount());
    for (let offset = 0; offset < total; offset += LEADERBOARD_PAGE) {
      const [players, kills] = await arena.getLeaderboard(offset, LEADERBOARD_PAGE);
      players.forEach((address, i) => entries.push({ address, kills: Number(kills[i]) }));
    }
    entries.sort((a, b) => b.kills - a.kills);
    board = { at: Date.now(), entries };
    return entries;
  };

  const playerInfo = async (player: string): Promise<Reply> => {
    const coin = await ethers.getContractAt("DustCoin", await arena.coin());
    const [stats, claimNonce, balanceHandle, lastRewardHandle, entries] = await Promise.all([
      arena.stats(player),
      arena.claimNonces(player),
      coin.confidentialBalanceOf(player),
      arena.getLastReward(player),
      leaderboard(),
    ]);
    const place = entries.findIndex((e) => e.address === player);
    return ok({
      kills: Number(stats.kills),
      matches: Number(stats.matches),
      best: Number(stats.bestKills),
      rank: place < 0 ? null : place + 1,
      players: entries.length,
      claimNonce: claimNonce.toString(),
      balanceHandle,
      lastRewardHandle,
    });
  };

  /** Handles every path under /arena. */
  return async (method: string, parts: string[]): Promise<Reply> => {
    const [, what, a, b, c] = parts;
    if (method === "POST") {
      if (what === "crate") return openCrate(await d.readBody());
      if (what === "settle") return settle(await d.readBody());
      if (what === "claim") return claim(await d.readBody());
    }
    if (method === "GET") {
      if (what === "leaderboard") return ok({ entries: (await leaderboard()).slice(0, LEADERBOARD_SIZE) });
      if (what === "player" && a) return playerInfo(d.address(a));
      if (what === "crate" && c) return ok(crateJobs.get(`${d.address(a)}/${Number(b)}/${Number(c)}`) ?? { status: "unknown" });
      if (what === "settle" && b) return ok(settleJobs.get(`${d.address(a)}/${Number(b)}`) ?? { status: "unknown" });
      if (what === "claim" && a) return ok(claimJobs.get(d.address(a)) ?? { status: "unknown" });
    }
    return fail(404, "not found");
  };
}

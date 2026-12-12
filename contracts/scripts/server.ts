/**
 * Dust Deathmatch chain server.
 *
 * Holds the operator (test wallet) key so it never reaches the browser, and turns game events into
 * DustLoot transactions on the selected network. Run:
 *
 *   npx hardhat run scripts/server.ts --network sepolia     (or: npm run server:sepolia)
 *   On a small host (one process, ~220 MB instead of ~410 MB):
 *   HARDHAT_NETWORK=sepolia node -r ts-node/register/transpile-only scripts/server.ts
 *
 * Env: PRIVATE_KEY (operator, secret), SEPOLIA_RPC_URL, PORT (default 8787), HOST (default 127.0.0.1,
 * use 0.0.0.0 on a host), ALLOWED_ORIGINS (comma-separated, default the local Vite ports),
 * DUSTLOOT_ADDRESS (when there is no local hardhat-deploy record), MAX_MATCHES_PER_HOUR (default 20),
 * MAX_CRATES_PER_MATCH (default 16), RATE_LIMIT_PER_MIN (POSTs per IP per minute, default 30).
 *
 * Endpoints (JSON, CORS for the local game):
 *   GET  /health                               -> { ok, network, contract, vault, operator, balanceEth }
 *   POST /match/start {crates,players,rounds}  -> { matchId, tx }
 *   POST /crate/open  {matchId,index}          -> { status: "pending" }   (work continues in the background)
 *   GET  /crate/:matchId/:index                -> { status, roll?, tier?, openTx?, revealTx?, error? }
 *   POST /match/end   {matchId}                -> { status: "pending" }
 *   GET  /match/:matchId/result                -> { status, players?, endTx?, revealTx?, error? }
 *   GET  /vault/:player                        -> { exists, streak, lastDay, today, canClaim, nonce, balanceHandle, lastDailyHandle }
 *   POST /vault/daily {player,deadline,signature}  -> { status: "pending" }   (then poll GET /vault/daily/:player)
 *   GET  /vault/daily/:player                  -> { status, streak?, tx?, error? }
 *   POST /vault/crate {player,deadline,signature}  -> { status: "pending", key }   (then poll GET /vault/crate/:key)
 *   GET  /vault/crate/:key                     -> { status, result?, tier?, openTx?, revealTx?, error? }
 *  Farming: a match cannot be settled or emptied of crates faster than it could be played, and each IP has an
 *  hourly budget of matches, crates and rewarded kills (see limits.ts).
 *  `player` is the player's address. Each vault action carries the player's personal_sign signature over
 *  DustVault.actionDigest(action, player, nonce, deadline); the contract checks it, the server pre-checks it so a
 *  bad request never costs gas. Balances are encrypted to the player alone: the browser decrypts them itself.
 *
 * Robustness: one transaction queue (no nonce clashes), transient send errors are retried, sends stop with a clear
 * error when the sponsor wallet runs low (MIN_SPONSOR_ETH), and started matches survive a restart (STATE_FILE).
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { deployments, ethers, fhevm, network } from "hardhat";

import { createArena, payBounty } from "./arena";
import {
  clientIp,
  crateRefusal,
  createIpLimits,
  MatchInfo,
  parseMatches,
  serializeMatches,
} from "./limits";
import { createMarket } from "./market";
import { attachRelay } from "./relay";

const env = process.env;
const PORT = Number(env.PORT ?? env.CHAIN_SERVER_PORT ?? 8787);
const HOST = env.HOST ?? "127.0.0.1";
const ALLOWED_ORIGINS = new Set(
  (env.ALLOWED_ORIGINS ??
    "https://dust-deathmatch.vercel.app,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5177,http://127.0.0.1:5177")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean),
);
// Spend caps so a public URL can't drain the test wallet.
const MAX_MATCHES_PER_HOUR = Number(env.MAX_MATCHES_PER_HOUR ?? 20);
const MAX_CRATES_PER_MATCH = Number(env.MAX_CRATES_PER_MATCH ?? 16);
const RATE_LIMIT_PER_MIN = Number(env.RATE_LIMIT_PER_MIN ?? 30);
const DECRYPT_RETRIES = 8;
const MAX_VAULT_CRATES_PER_HOUR = Number(env.MAX_VAULT_CRATES_PER_HOUR ?? 10);
const PLAYER_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const SIGNATURE = /^0x[0-9a-fA-F]{130}$/;
const DECRYPT_RETRY_MS = 3000;
/** Below this the sponsor wallet refuses new transactions instead of failing half-way. */
const MIN_SPONSOR_ETH = Number(env.MIN_SPONSOR_ETH ?? 0.002);
/** A signed vault request may be at most this far in the future (seconds). */
const MAX_DEADLINE_SEC = 3600;
const SEND_RETRIES = 3;
const STATE_FILE = env.STATE_FILE ?? path.join(process.cwd(), ".chain-server-state.json");

type Job = { status: "pending" | "done" | "error"; [k: string]: unknown };
const crateJobs = new Map<string, Job>();
const dailyJobs = new Map<string, Job>();
const vaultCrateJobs = new Map<string, Job>();
const vaultCrateTimes = new Map<string, number[]>();

function playerAddress(v: unknown): string {
  if (typeof v !== "string" || !PLAYER_ADDRESS.test(v)) throw new Error("player must be a 0x-prefixed address");
  return ethers.getAddress(v.toLowerCase());
}

function signatureOf(v: unknown): string {
  if (typeof v !== "string" || !SIGNATURE.test(v)) throw new Error("signature must be a 65-byte hex string");
  return v;
}

function deadlineOf(v: unknown): number {
  const now = Math.floor(Date.now() / 1000);
  return intIn(v, now - 60, now + MAX_DEADLINE_SEC, "deadline");
}

/** Per-player cap on lobby crates so one browser can't burn the sponsor wallet. */
function takeVaultCrateSlot(player: string): boolean {
  const now = Date.now();
  const recent = (vaultCrateTimes.get(player) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= MAX_VAULT_CRATES_PER_HOUR) return false;
  recent.push(now);
  vaultCrateTimes.set(player, recent);
  return true;
}
const matchJobs = new Map<string, Job>();
/** Matches this server started. Only these can have crates opened or be ended. */
const ownMatches = loadState();
const ipLimits = createIpLimits();
let matchStarts: number[] = [];
const hits = new Map<string, number[]>();

/** Sliding-window limit on POSTs per IP. ponytail: in-memory, resets on restart; fine for one instance. */
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10_000) hits.clear();
  return recent.length > RATE_LIMIT_PER_MIN;
}

function takeMatchSlot(): boolean {
  const now = Date.now();
  matchStarts = matchStarts.filter((t) => now - t < 3_600_000);
  if (matchStarts.length >= MAX_MATCHES_PER_HOUR) return false;
  matchStarts.push(now);
  return true;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Send errors worth another try: RPC hiccups and nonce races, not reverts. */
const TRANSIENT = /nonce (too low|has already been used)|replacement (fee too low|transaction underpriced)|timeout|ETIMEDOUT|ECONNRESET|socket hang up|network|429|503|502|rate limit/i;

// Every transaction goes through one queue so nonces never collide; transient failures are retried.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const attempt = async () => {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (i + 1 >= SEND_RETRIES || !TRANSIENT.test(String((e as Error)?.message ?? e))) throw e;
        await sleep(1500 * (i + 1));
      }
    }
  };
  const run = queue.then(attempt, attempt);
  queue = run.catch(() => undefined);
  return run;
}

/** Started matches survive a restart (with their start time) so in-progress games can still open crates and end. */
function loadState(): Map<number, MatchInfo> {
  try {
    return parseMatches(fs.readFileSync(STATE_FILE, "utf8"), Date.now());
  } catch {
    return new Map();
  }
}
function saveState(matches: Map<number, MatchInfo>) {
  try {
    fs.writeFileSync(STATE_FILE, serializeMatches(matches));
  } catch (e) {
    console.warn(`could not save ${STATE_FILE}: ${(e as Error).message}`);
  }
}

async function publicDecryptWithRetry(handles: string[]) {
  let lastError: unknown;
  for (let i = 0; i < DECRYPT_RETRIES; i++) {
    try {
      return await fhevm.publicDecrypt(handles);
    } catch (e) {
      lastError = e;
      await sleep(DECRYPT_RETRY_MS);
    }
  }
  throw lastError;
}

const errorText = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 300);

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 10_000) throw new Error("body too large");
    chunks.push(c as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function intIn(v: unknown, min: number, max: number, name: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be an integer in [${min}, ${max}]`);
  return n;
}

async function main() {
  // without a key, Hardhat would fall back to the public test mnemonic: never sponsor from that on a real network
  if (network.name !== "hardhat" && !env.PRIVATE_KEY?.trim()) {
    throw new Error(`PRIVATE_KEY is not set: the chain server needs the operator key for ${network.name}`);
  }
  await fhevm.initializeCLIApi();
  const address = env.DUSTLOOT_ADDRESS?.trim() || (await deployments.get("DustLoot")).address;
  const d = { address };
  const loot = await ethers.getContractAt("DustLoot", address);
  const [signer] = await ethers.getSigners();
  // the lobby vault is optional: without a deployment the /vault endpoints answer 503
  const vaultAddress = env.DUSTVAULT_ADDRESS?.trim() || (await deployments.getOrNull("DustVault"))?.address || null;
  const vault = vaultAddress ? await ethers.getContractAt("DustVault", vaultAddress) : null;
  // sealed crates and match rewards are optional too: without a deployment the /arena endpoints answer 503
  // a host without a deployment record or DUSTARENA_ADDRESS still gets the published Sepolia contract
  const publishedArena = network.name === "sepolia" ? "0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F" : null;
  const arenaAddress =
    env.DUSTARENA_ADDRESS?.trim() || (await deployments.getOrNull("DustArena"))?.address || publishedArena;
  const arenaContract = arenaAddress ? await ethers.getContractAt("DustArena", arenaAddress) : null;
  const coinAddress = arenaContract ? await arenaContract.coin() : null;
  const coinContract = coinAddress ? await ethers.getContractAt("DustCoin", coinAddress) : null;
  // the black market is bound to the published arena, so it is only offered alongside that arena
  const publishedMarket = publishedArena && arenaAddress?.toLowerCase() === publishedArena.toLowerCase() ? "0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456" : null;
  const marketAddress =
    env.BLACKMARKET_ADDRESS?.trim() || (await deployments.getOrNull("BlackMarket"))?.address || publishedMarket;
  const marketContract = marketAddress && arenaContract ? await ethers.getContractAt("BlackMarket", marketAddress) : null;
  const sponsorEth = async () => Number(ethers.formatEther(await ethers.provider.getBalance(signer.address)));
  /** Refuse new work while the sponsor wallet is nearly empty (cached: one RPC call per 30 s). */
  let gasCheck = { at: 0, eth: Infinity };
  const sponsorLow = async () => {
    if (Date.now() - gasCheck.at > 30_000) gasCheck = { at: Date.now(), eth: await sponsorEth().catch(() => gasCheck.eth) };
    return gasCheck.eth < MIN_SPONSOR_ETH;
  };
  const LOW_GAS = { error: "the game's sponsor wallet is out of Sepolia test ETH; on-chain rewards are paused until it is topped up" };
  /** Off-chain copy of the contract's signature check, so a bad request is refused before it costs gas. */
  const checkSigned = async (action: string, player: string, deadline: number, signature: string) => {
    if (!vault) throw new Error("vault contract not deployed");
    const nonce = await vault.nonces(player);
    const digest = await vault.actionDigest(action, player, nonce, deadline);
    if (ethers.verifyMessage(ethers.getBytes(digest), signature) !== player) throw new Error("signature does not match player");
  };

  const eventArgs = (receipt: Awaited<ReturnType<Awaited<ReturnType<typeof loot.openCrate>>["wait"]>>, name: string) => {
    for (const log of receipt?.logs ?? []) {
      const parsed = loot.interface.parseLog(log);
      if (parsed?.name === name) return parsed.args;
    }
    return null;
  };

  const runCrate = async (matchId: number, index: number, job: Job) => {
    try {
      job.openTx = await serial(async () => {
        const tx = await loot.openCrate(matchId, index);
        await tx.wait();
        return tx.hash;
      });
      const handle = await loot.getCrateHandle(matchId, index);
      const dec = await publicDecryptWithRetry([handle]);
      job.roll = String(dec.clearValues[handle]);
      // Read the result from the transaction's own event: load-balanced RPC nodes can lag behind a fresh write.
      const reveal = await serial(async () => {
        const tx = await loot.revealCrate(matchId, index, dec.abiEncodedClearValues, dec.decryptionProof);
        return { hash: tx.hash, receipt: await tx.wait() };
      });
      job.revealTx = reveal.hash;
      const ev = eventArgs(reveal.receipt, "CrateRevealed");
      job.tier = Number(ev?.tier ?? (await loot.tierOf(Number(job.roll))));
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  const runEnd = async (matchId: number, job: Job) => {
    try {
      job.endTx = await serial(async () => {
        const tx = await loot.endMatch(matchId);
        await tx.wait();
        return tx.hash;
      });
      const handles = [...(await loot.getBountyHandles(matchId))];
      job.players = [];
      if (handles.length) {
        const dec = await publicDecryptWithRetry(handles);
        const reveal = await serial(async () => {
          const tx = await loot.revealBounties(matchId, dec.abiEncodedClearValues, dec.decryptionProof);
          return { hash: tx.hash, receipt: await tx.wait() };
        });
        job.revealTx = reveal.hash;
        const ev = eventArgs(reveal.receipt, "BountiesRevealed");
        job.players = ev ? [...(ev.players as bigint[])].map(Number) : (await loot.getBountyPlayers(matchId)).map(Number);
      }
      // the targets are out: pay the bounty. A failure here must not turn a good reveal into an error
      if (arenaContract) {
        job.bountyTx = await payBounty(arenaContract, serial, ownMatches, matchId).catch((e) => {
          console.warn(`bounty for match ${matchId}: ${errorText(e)}`);
          return undefined;
        });
      }
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  /** One end job per match, whether the browser or a settled kill map asks first. */
  const startEnd = (matchId: number): Job => {
    const existing = matchJobs.get(String(matchId));
    if (existing) return existing;
    const job: Job = { status: "pending" };
    matchJobs.set(String(matchId), job);
    void runEnd(matchId, job);
    return job;
  };

  const runDaily = async (player: string, deadline: number, signature: string, job: Job) => {
    if (!vault) return;
    try {
      const receipt = await serial(async () => {
        const tx = await vault.claimDaily(player, deadline, signature);
        job.tx = tx.hash;
        return tx.wait();
      });
      for (const log of receipt?.logs ?? []) {
        const parsed = vault.interface.parseLog(log);
        if (parsed?.name === "DailyClaimed") job.streak = Number(parsed.args.streak);
      }
      // the amount and the new balance are encrypted to the player: their own browser decrypts them
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  const runVaultCrate = async (player: string, deadline: number, signature: string, job: Job) => {
    if (!vault) return;
    try {
      const opened = await serial(async () => {
        const tx = await vault.openCrate(player, deadline, signature);
        return { hash: tx.hash, receipt: await tx.wait() };
      });
      job.openTx = opened.hash;
      let id: bigint | null = null;
      for (const log of opened.receipt?.logs ?? []) {
        const parsed = vault.interface.parseLog(log);
        if (parsed?.name === "CrateRequested") id = parsed.args.requestId as bigint;
      }
      if (id === null) throw new Error("crate request event missing");
      const requestId = id;
      job.id = requestId.toString();
      const handle = await vault.getCrateHandle(requestId);
      const dec = await publicDecryptWithRetry([handle]);
      const result = Number(dec.clearValues[handle]);
      job.result = result;
      const reveal = await serial(async () => {
        const tx = await vault.revealCrate(requestId, dec.abiEncodedClearValues, dec.decryptionProof);
        return { hash: tx.hash, receipt: await tx.wait() };
      });
      job.revealTx = reveal.hash;
      job.tier = Number(await vault.tierOf(result));
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  const server = http.createServer(async (req, res) => {
    // a match is timed from here, before any waiting on the chain
    const arrivedAt = Date.now();
    const ip = clientIp(req.headers, req.socket.remoteAddress);
    const origin = req.headers.origin ?? "";
    if (ALLOWED_ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
    };
    if (req.method === "OPTIONS") return send(204, {});
    if (req.method === "POST" && rateLimited(ip)) return send(429, { error: "too many requests, slow down" });

    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const parts = url.pathname.split("/").filter(Boolean);

      if (req.method === "GET" && url.pathname === "/health") {
        const balanceEth = await sponsorEth().catch(() => null);
        if (balanceEth !== null) gasCheck = { at: Date.now(), eth: balanceEth };
        return send(200, {
          ok: true,
          network: network.name,
          chainId: Number((await ethers.provider.getNetwork()).chainId),
          contract: d.address,
          vault: vaultAddress,
          vaultVersion: 2,
          arena: arenaAddress,
          coin: coinAddress,
          market: marketContract ? marketAddress : null,
          operator: signer.address,
          balanceEth,
          lowBalance: balanceEth !== null && balanceEth < MIN_SPONSOR_ETH,
        });
      }

      // every POST below sends transactions: stop cleanly while the sponsor wallet is nearly empty
      if (req.method === "POST" && (await sponsorLow())) return send(503, LOW_GAS);

      if (req.method === "POST" && url.pathname === "/match/start") {
        const b = await readBody(req);
        const crates = intIn(b.crates, 1, MAX_CRATES_PER_MATCH, "crates");
        const players = intIn(b.players, 2, 16, "players");
        const rounds = intIn(b.rounds, 0, 10, "rounds");
        // per IP first, so one caller cannot use up the hour for everyone
        if (!ipLimits.take("matches", ip) || !takeMatchSlot()) return send(429, { error: "match limit reached for this hour, try later" });
        const out = await serial(async () => {
          const tx = await loot.startMatch(crates, players, rounds);
          // the id comes from this transaction's event: a load-balanced node can still report the previous count
          const started = eventArgs(await tx.wait(), "MatchStarted");
          return { matchId: String(started?.matchId ?? (await loot.matchCount())), tx: tx.hash };
        });
        ownMatches.set(Number(out.matchId), { crates, startedAt: arrivedAt });
        saveState(ownMatches);
        return send(200, out);
      }

      if (req.method === "POST" && url.pathname === "/crate/open") {
        const b = await readBody(req);
        const matchId = intIn(b.matchId, 1, 1e9, "matchId");
        const match = ownMatches.get(matchId);
        if (!match) return send(404, { error: "unknown match" });
        const index = intIn(b.index, 0, match.crates - 1, "index");
        const key = `${matchId}/${index}`;
        const existing = crateJobs.get(key);
        if (existing) return send(200, existing);
        const tooFast = crateRefusal(match, index, arrivedAt);
        if (tooFast) return send(429, { error: tooFast });
        if (!ipLimits.take("crates", ip)) return send(429, { error: "crate limit reached for this hour, try later" });
        match.asked!.add(index);
        const job: Job = { status: "pending" };
        crateJobs.set(key, job);
        void runCrate(matchId, index, job);
        return send(200, job);
      }

      if (req.method === "GET" && parts[0] === "crate" && parts.length === 3) {
        return send(200, crateJobs.get(`${parts[1]}/${parts[2]}`) ?? { status: "unknown" });
      }

      if (req.method === "POST" && url.pathname === "/match/end") {
        const b = await readBody(req);
        const matchId = intIn(b.matchId, 1, 1e9, "matchId");
        if (!ownMatches.has(matchId)) return send(404, { error: "unknown match" });
        return send(200, startEnd(matchId));
      }

      if (req.method === "GET" && parts[0] === "match" && parts[2] === "result") {
        return send(200, matchJobs.get(parts[1]) ?? { status: "unknown" });
      }

      if (parts[0] === "market") {
        if (!marketContract) return send(503, { error: "market contract not deployed" });
        const market = createMarket({
          market: marketContract,
          balanceHandle: (player) => coinContract!.confidentialBalanceOf(player),
          serial,
          publicDecrypt: publicDecryptWithRetry,
          readBody: () => readBody(req),
          intIn,
          address: playerAddress,
          signature: signatureOf,
          deadline: deadlineOf,
          errorText,
        });
        const reply = await market(req.method ?? "GET", parts);
        return send(reply.code, reply.body);
      }

      if (parts[0] === "arena") {
        if (!arenaContract) return send(503, { error: "arena contract not deployed" });
        const arena = createArena({
          arena: arenaContract,
          matches: ownMatches,
          saveMatches: () => saveState(ownMatches),
          ip,
          limits: ipLimits,
          serial,
          publicDecrypt: publicDecryptWithRetry,
          readBody: () => readBody(req),
          intIn,
          address: playerAddress,
          signature: signatureOf,
          deadline: deadlineOf,
          errorText,
          onBountySettled: startEnd,
        });
        const reply = await arena(req.method ?? "GET", parts);
        return send(reply.code, reply.body);
      }

      if (parts[0] === "vault") {
        if (!vault) return send(503, { error: "vault contract not deployed" });

        if (req.method === "POST" && url.pathname === "/vault/daily") {
          const b = await readBody(req);
          const player = playerAddress(b.player);
          const deadline = deadlineOf(b.deadline);
          const signature = signatureOf(b.signature);
          const existing = dailyJobs.get(player);
          if (existing?.status === "pending") return send(200, existing);
          const p = await vault.players(player);
          if (p.exists && Number(p.lastDay) === Number(await vault.today())) return send(409, { error: "already claimed today" });
          await checkSigned(await vault.ACTION_DAILY(), player, deadline, signature);
          const job: Job = { status: "pending" };
          dailyJobs.set(player, job);
          void runDaily(player, deadline, signature, job);
          return send(200, job);
        }

        if (req.method === "GET" && parts[1] === "daily" && parts.length === 3) {
          return send(200, dailyJobs.get(playerAddress(parts[2])) ?? { status: "unknown" });
        }

        if (req.method === "POST" && url.pathname === "/vault/crate") {
          const b = await readBody(req);
          const player = playerAddress(b.player);
          const deadline = deadlineOf(b.deadline);
          const signature = signatureOf(b.signature);
          if (!(await vault.players(player)).exists) return send(404, { error: "claim a daily reward first" });
          await checkSigned(await vault.ACTION_CRATE(), player, deadline, signature);
          // per IP as well: a fresh key would otherwise get a fresh allowance
          if (!ipLimits.take("crates", ip) || !takeVaultCrateSlot(player)) return send(429, { error: "crate limit reached for this hour" });
          const key = `${player.slice(2, 10)}-${Date.now()}`;
          const job: Job = { status: "pending", key };
          vaultCrateJobs.set(key, job);
          void runVaultCrate(player, deadline, signature, job);
          return send(200, job);
        }

        if (req.method === "GET" && parts[1] === "crate" && parts.length === 3) {
          return send(200, vaultCrateJobs.get(parts[2]) ?? { status: "unknown" });
        }

        if (req.method === "GET" && parts.length === 2) {
          const player = playerAddress(parts[1]);
          const [p, today, nonce, balanceHandle, lastDailyHandle] = await Promise.all([
            vault.players(player),
            vault.today(),
            vault.nonces(player),
            vault.getBalanceHandle(player),
            vault.getLastDailyHandle(player),
          ]);
          return send(200, {
            exists: p.exists,
            streak: Number(p.streak),
            lastDay: Number(p.lastDay),
            today: Number(today),
            canClaim: !p.exists || Number(p.lastDay) !== Number(today),
            nonce: nonce.toString(),
            balanceHandle,
            lastDailyHandle,
          });
        }
      }

      return send(404, { error: "not found" });
    } catch (e) {
      return send(400, { error: errorText(e) });
    }
  });

  attachRelay(server, ALLOWED_ORIGINS);
  server.listen(PORT, HOST, () => {
    console.log(`DustLoot chain server on http://${HOST}:${PORT} (${network.name}, contract ${d.address})`);
    console.log(`allowed origins: ${[...ALLOWED_ORIGINS].join(", ")}; ${ownMatches.size} match(es) restored`);
    console.log(vaultAddress ? `DustVault (lobby rewards) at ${vaultAddress}` : "DustVault not deployed: /vault endpoints disabled");
  });
  await new Promise(() => undefined); // keep `hardhat run` alive
}

main().catch((e) => {
  console.error(errorText(e));
  process.exit(1);
});

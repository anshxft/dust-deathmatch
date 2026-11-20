/**
 * Dust Deathmatch chain server.
 *
 * Holds the operator (test wallet) key so it never reaches the browser, and turns game events into
 * DustLoot transactions on the selected network. Run:
 *
 *   npx hardhat run scripts/server.ts --network sepolia     (or: npm run server:sepolia)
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
 *   GET  /vault/:player                        -> { exists, streak, lastDay, today, canClaim, coins }
 *   POST /vault/daily {player}                 -> { status: "pending" }   (then poll GET /vault/daily/:player)
 *   GET  /vault/daily/:player                  -> { status, amount?, streak?, coins?, tx?, error? }
 *   POST /vault/crate {player}                 -> { status: "pending", key }   (then poll GET /vault/crate/:key)
 *   GET  /vault/crate/:key                     -> { status, result?, tier?, coins?, openTx?, revealTx?, error? }
 *  `player` is an opaque 0x-prefixed 32-byte id the browser derives from a local secret.
 */
import http from "node:http";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { deployments, ethers, fhevm, network } from "hardhat";

const env = process.env;
const PORT = Number(env.PORT ?? env.CHAIN_SERVER_PORT ?? 8787);
const HOST = env.HOST ?? "127.0.0.1";
const ALLOWED_ORIGINS = new Set(
  (env.ALLOWED_ORIGINS ?? "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5177,http://127.0.0.1:5177")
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
const PLAYER_ID = /^0x[0-9a-fA-F]{64}$/;
const DECRYPT_RETRY_MS = 3000;

type Job = { status: "pending" | "done" | "error"; [k: string]: unknown };
const crateJobs = new Map<string, Job>();
const dailyJobs = new Map<string, Job>();
const vaultCrateJobs = new Map<string, Job>();
const vaultCrateTimes = new Map<string, number[]>();

function playerId(v: unknown): string {
  if (typeof v !== "string" || !PLAYER_ID.test(v)) throw new Error("player must be a 0x-prefixed 32-byte hex id");
  return v.toLowerCase();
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
/** Matches this server started -> crate count. Only these can have crates opened or be ended. */
const ownMatches = new Map<number, number>();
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

// Every transaction goes through one queue so nonces never collide.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  await fhevm.initializeCLIApi();
  const address = env.DUSTLOOT_ADDRESS?.trim() || (await deployments.get("DustLoot")).address;
  const d = { address };
  const loot = await ethers.getContractAt("DustLoot", address);
  const [signer] = await ethers.getSigners();
  // the lobby vault is optional: without a deployment the /vault endpoints answer 503
  const vaultAddress = env.DUSTVAULT_ADDRESS?.trim() || (await deployments.getOrNull("DustVault"))?.address || null;
  const vault = vaultAddress ? await ethers.getContractAt("DustVault", vaultAddress) : null;
  const coinsOf = async (player: string): Promise<number | null> => {
    if (!vault || !vaultAddress) return null;
    const handle = await vault.getBalanceHandle(player);
    if (BigInt(handle) === 0n) return 0;
    return Number(await fhevm.userDecryptEuint(FhevmType.euint32, handle, vaultAddress, signer));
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
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  const runDaily = async (player: string, job: Job) => {
    if (!vault) return;
    try {
      const receipt = await serial(async () => {
        const tx = await vault.claimDaily(player);
        job.tx = tx.hash;
        return tx.wait();
      });
      for (const log of receipt?.logs ?? []) {
        const parsed = vault.interface.parseLog(log);
        if (parsed?.name === "DailyClaimed") job.streak = Number(parsed.args.streak);
      }
      const handle = await vault.getLastDailyHandle(player);
      const dec = await publicDecryptWithRetry([handle]);
      job.amount = Number(dec.clearValues[handle]);
      job.coins = await coinsOf(player);
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  const runVaultCrate = async (player: string, job: Job) => {
    if (!vault) return;
    try {
      const opened = await serial(async () => {
        const tx = await vault.openCrate(player);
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
      job.coins = await coinsOf(player);
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = errorText(e);
    }
  };

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin ?? "";
    if (ALLOWED_ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
    };
    if (req.method === "OPTIONS") return send(204, {});
    if (req.method === "POST") {
      const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim();
      if (rateLimited(ip)) return send(429, { error: "too many requests, slow down" });
    }

    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const parts = url.pathname.split("/").filter(Boolean);

      if (req.method === "GET" && url.pathname === "/health") {
        const balance = await ethers.provider.getBalance(signer.address).catch(() => null);
        return send(200, {
          ok: true,
          network: network.name,
          contract: d.address,
          vault: vaultAddress,
          operator: signer.address,
          balanceEth: balance === null ? null : Number(ethers.formatEther(balance)),
        });
      }

      if (req.method === "POST" && url.pathname === "/match/start") {
        const b = await readBody(req);
        const crates = intIn(b.crates, 1, MAX_CRATES_PER_MATCH, "crates");
        const players = intIn(b.players, 2, 16, "players");
        const rounds = intIn(b.rounds, 0, 10, "rounds");
        if (!takeMatchSlot()) return send(429, { error: "match limit reached for this hour, try later" });
        const out = await serial(async () => {
          const tx = await loot.startMatch(crates, players, rounds);
          await tx.wait();
          return { matchId: (await loot.matchCount()).toString(), tx: tx.hash };
        });
        ownMatches.set(Number(out.matchId), crates);
        return send(200, out);
      }

      if (req.method === "POST" && url.pathname === "/crate/open") {
        const b = await readBody(req);
        const matchId = intIn(b.matchId, 1, 1e9, "matchId");
        const crateCount = ownMatches.get(matchId);
        if (crateCount === undefined) return send(404, { error: "unknown match" });
        const index = intIn(b.index, 0, crateCount - 1, "index");
        const key = `${matchId}/${index}`;
        const existing = crateJobs.get(key);
        if (existing) return send(200, existing);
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
        const existing = matchJobs.get(String(matchId));
        if (existing) return send(200, existing);
        const job: Job = { status: "pending" };
        matchJobs.set(String(matchId), job);
        void runEnd(matchId, job);
        return send(200, job);
      }

      if (req.method === "GET" && parts[0] === "match" && parts[2] === "result") {
        return send(200, matchJobs.get(parts[1]) ?? { status: "unknown" });
      }

      if (parts[0] === "vault") {
        if (!vault) return send(503, { error: "vault contract not deployed" });

        if (req.method === "POST" && url.pathname === "/vault/daily") {
          const player = playerId((await readBody(req)).player);
          const existing = dailyJobs.get(player);
          if (existing?.status === "pending") return send(200, existing);
          const p = await vault.players(player);
          if (p.exists && Number(p.lastDay) === Number(await vault.today())) return send(409, { error: "already claimed today" });
          const job: Job = { status: "pending" };
          dailyJobs.set(player, job);
          void runDaily(player, job);
          return send(200, job);
        }

        if (req.method === "GET" && parts[1] === "daily" && parts.length === 3) {
          return send(200, dailyJobs.get(playerId(parts[2])) ?? { status: "unknown" });
        }

        if (req.method === "POST" && url.pathname === "/vault/crate") {
          const player = playerId((await readBody(req)).player);
          if (!(await vault.players(player)).exists) return send(404, { error: "claim a daily reward first" });
          if (!takeVaultCrateSlot(player)) return send(429, { error: "crate limit reached for this hour" });
          const key = `${player.slice(2, 10)}-${Date.now()}`;
          const job: Job = { status: "pending", key };
          vaultCrateJobs.set(key, job);
          void runVaultCrate(player, job);
          return send(200, job);
        }

        if (req.method === "GET" && parts[1] === "crate" && parts.length === 3) {
          return send(200, vaultCrateJobs.get(parts[2]) ?? { status: "unknown" });
        }

        if (req.method === "GET" && parts.length === 2) {
          const player = playerId(parts[1]);
          const p = await vault.players(player);
          const today = Number(await vault.today());
          return send(200, {
            exists: p.exists,
            streak: Number(p.streak),
            lastDay: Number(p.lastDay),
            today,
            canClaim: !p.exists || Number(p.lastDay) !== today,
            coins: p.exists ? await coinsOf(player) : 0,
          });
        }
      }

      return send(404, { error: "not found" });
    } catch (e) {
      return send(400, { error: errorText(e) });
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(`DustLoot chain server on http://${HOST}:${PORT} (${network.name}, contract ${d.address})`);
    console.log(vaultAddress ? `DustVault (lobby rewards) at ${vaultAddress}` : "DustVault not deployed: /vault endpoints disabled");
  });
  await new Promise(() => undefined); // keep `hardhat run` alive
}

main().catch((e) => {
  console.error(errorText(e));
  process.exit(1);
});

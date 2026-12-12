import { expect } from "chai";
import { ethers } from "ethers";

import { ArenaDeps, createArena, payBounty } from "../scripts/arena";
import {
  clientIp,
  crateRefusal,
  createIpLimits,
  IP_LIMITS,
  MatchInfo,
  parseMatches,
  serializeMatches,
  settleRefusal,
} from "../scripts/limits";

const START = 1_000_000;
const after = (sec: number) => START + sec * 1000;

describe("anti-farming rules", function () {
  it("refuses a settle that is too early, or has more kills than the time allows", function () {
    expect(settleRefusal(START, 0, after(0))).to.not.eq(null);
    expect(settleRefusal(START, 0, after(44))).to.not.eq(null);
    expect(settleRefusal(START, 50, after(60))).to.not.eq(null);
    expect(settleRefusal(START, 50, after(149))).to.not.eq(null);
  });

  // fast but real wins in Quick Draw, Deathmatch and High Noon, and a match the bots end early
  for (const [mode, kills, sec] of [
    ["Quick Draw", 15, 70],
    ["Deathmatch", 30, 150],
    ["High Noon", 50, 260],
    ["a bot winning", 0, 60],
  ] as const) {
    it(`accepts ${mode}: ${kills} kills after ${sec} s`, function () {
      expect(settleRefusal(START, kills, after(sec))).to.eq(null);
    });
  }

  it("paces crates by the time since the start", function () {
    const match: MatchInfo = { crates: 12, startedAt: START };
    const open = (index: number, sec: number) => {
      const refused = crateRefusal(match, index, after(sec));
      if (!refused) match.asked!.add(index);
      return !refused;
    };
    expect([open(0, 1), open(1, 1), open(2, 1)]).to.deep.eq([true, true, false]);
    expect(open(1, 1)).to.eq(true); // asking again for the same crate
    expect(open(2, 6)).to.eq(true);
  });

  it("gives every IP its own hourly budget", function () {
    let time = 0;
    const limits = createIpLimits(() => time);
    for (let i = 0; i < IP_LIMITS.matches; i++) expect(limits.take("matches", "a")).to.eq(true);
    expect(limits.take("matches", "a")).to.eq(false);
    expect(limits.take("matches", "b")).to.eq(true);
    expect(limits.take("kills", "a", IP_LIMITS.kills + 1)).to.eq(false);
    time = 3_600_000;
    expect(limits.take("matches", "a")).to.eq(true);
  });

  it("does not let the caller choose their address behind Cloudflare", function () {
    expect(clientIp({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }, "10.0.0.1")).to.eq("1.1.1.1");
    expect(clientIp({ "x-forwarded-for": "2.2.2.2, 10.0.0.2" }, "10.0.0.1")).to.eq("2.2.2.2");
    expect(clientIp({}, "10.0.0.1")).to.eq("10.0.0.1");
  });

  it("keeps start times across a restart and reads the old file", function () {
    const saved = new Map([[1, { crates: 12, startedAt: START, player: "0xabc", asked: new Set([1]) }]]);
    expect(parseMatches(serializeMatches(saved), after(99)).get(1)).to.deep.eq({ crates: 12, startedAt: START, player: "0xabc" });
    expect(parseMatches('{"matches":[[2,12]]}', after(99)).get(2)).to.deep.eq({ crates: 12, startedAt: after(99) });
  });
});

describe("arena route: farming", function () {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const player = ethers.Wallet.createRandom();
  const digestOf = (params: string) => ethers.keccak256(params);

  function server() {
    const sent: string[] = [];
    let time = START;
    const tx = (name: string) => async () => {
      sent.push(name);
      return { hash: "0x1", wait: async () => undefined };
    };
    const arena = {
      ACTION_CRATE: async () => ethers.id("crate"),
      ACTION_SETTLE: async () => ethers.id("settle"),
      actionDigest: async (_action: string, _player: string, params: string) => digestOf(params),
      settleMatch: tx("settle"),
      openCrate: tx("crate"),
      openedCrates: async () => 0n,
      getCrate: async () => ({ roll: "0x2", coins: "0x3" }),
    };
    const matches = new Map<number, MatchInfo>();
    const limits = createIpLimits(() => time);
    let body: Record<string, unknown> = {};
    const ended: number[] = [];
    const route = createArena({
      onBountySettled: (matchId) => ended.push(matchId),
      arena: arena as unknown as ArenaDeps["arena"],
      matches,
      saveMatches: () => undefined,
      ip: "1.1.1.1",
      limits,
      now: () => time,
      serial: (fn) => fn(),
      publicDecrypt: async () => ({ abiEncodedClearValues: "0x", decryptionProof: "0x" }),
      readBody: async () => body,
      intIn: (v) => Number(v),
      address: (v) => String(v),
      signature: (v) => String(v),
      deadline: (v) => Number(v),
      errorText: String,
    });
    const settle = async (matchId: number, kills: number, bountyKills = "0") => {
      const params = coder.encode(["uint256", "uint8", "uint8", "uint256"], [matchId, kills, 0, bountyKills]);
      const signature = await player.signMessage(ethers.getBytes(digestOf(ethers.keccak256(params))));
      body = { player: player.address, matchId, kills, headshots: 0, bountyKills, signature };
      return route("POST", ["arena", "settle"]);
    };
    return { matches, sent, ended, settle, wait: (sec: number) => (time += sec * 1000) };
  }

  // the routes keep their jobs for the life of the process, so every test uses its own match ids
  it("sends nothing for a settle made straight after the start, then accepts it once it could be real", async function () {
    const s = server();
    s.matches.set(9001, { crates: 12, startedAt: START });
    expect((await s.settle(9001, 50)).code).to.eq(429);
    expect(s.sent).to.deep.eq([]);
    s.wait(200);
    expect((await s.settle(9001, 50)).code).to.eq(200);
    expect(s.sent).to.deep.eq(["settle"]);
  });

  it("sends nothing for a kill map holding more kills than the match", async function () {
    const s = server();
    s.matches.set(9002, { crates: 12, startedAt: START });
    s.wait(200);
    expect(await s.settle(9002, 3, "68").then(() => "sent", () => "refused")).to.eq("refused"); // 0x44: 8 kills
    expect(s.sent).to.deep.eq([]);
    expect((await s.settle(9002, 8, "68")).code).to.eq(200);
  });

  it("pays a waiting bounty to the match's player after the reveal, and only then", async function () {
    const sent: string[] = [];
    const pending = new Map([["0xabc/1", 5n]]);
    const arena = {
      pendingBounty: async (who: string, id: number) => pending.get(`${who}/${id}`) ?? 0n,
      payBounty: async (who: string, id: number) => {
        sent.push(`${who}/${id}`);
        return { hash: "0x9", wait: async () => undefined };
      },
    } as unknown as ArenaDeps["arena"];
    const matches = new Map<number, MatchInfo>([
      [1, { crates: 12, startedAt: START, player: "0xabc" }],
      [2, { crates: 12, startedAt: START, player: "0xabc" }],
      [3, { crates: 12, startedAt: START }],
    ]);
    const run = (id: number) => payBounty(arena, (fn) => fn(), matches, id);
    expect(await run(1)).to.eq("0x9");
    expect(await run(2)).to.eq(undefined);
    expect(await run(3)).to.eq(undefined);
    expect(sent).to.deep.eq(["0xabc/1"]);
  });

  it("takes a sealed crate's handles from its own transaction, not from a node that may lag", async function () {
    const iface = new ethers.Interface([
      "event SealedCrateOpened(address indexed player, uint256 indexed matchId, uint256 index, bytes32 roll, bytes32 coins)",
    ]);
    const word = (n: number) => ethers.toBeHex(n, 32);
    const log = iface.encodeEventLog("SealedCrateOpened", [player.address, 9005, 0, word(7), word(8)]);
    const arena = {
      interface: iface,
      ACTION_CRATE: async () => ethers.id("crate"),
      actionDigest: async (_a: string, _p: string, params: string) => ethers.keccak256(params),
      openCrate: async () => ({ hash: "0x1", wait: async () => ({ logs: [log] }) }),
      getCrate: async () => ({ roll: word(0), coins: word(0) }),
    } as unknown as ArenaDeps["arena"];
    let body: Record<string, unknown> = {};
    const route = createArena({
      arena,
      matches: new Map([[9005, { crates: 12, startedAt: START }]]),
      saveMatches: () => undefined,
      ip: "2.2.2.2",
      limits: createIpLimits(() => START),
      now: () => after(10),
      serial: (fn) => fn(),
      publicDecrypt: async () => ({ abiEncodedClearValues: "0x", decryptionProof: "0x" }),
      readBody: async () => body,
      intIn: (v) => Number(v),
      address: (v) => String(v),
      signature: (v) => String(v),
      deadline: (v) => Number(v),
      errorText: String,
      onBountySettled: () => undefined,
    });
    const params = coder.encode(["uint256", "uint256"], [9005, 0]);
    const signature = await player.signMessage(ethers.getBytes(ethers.keccak256(ethers.keccak256(params))));
    body = { player: player.address, matchId: 9005, index: 0, signature };
    await route("POST", ["arena", "crate"]);
    await new Promise((r) => setTimeout(r, 10));
    const job = (await route("GET", ["arena", "crate", player.address, "9005", "0"])).body as Record<string, unknown>;
    expect([job.status, job.rollHandle, job.coinsHandle]).to.deep.eq(["done", word(7), word(8)]);
  });

  it("retries a bounty payment that a lagging node turned away", async function () {
    let calls = 0;
    const arena = {
      pendingBounty: async () => 5n,
      payBounty: async () => {
        calls += 1;
        if (calls < 3) throw new Error("execution reverted");
        return { hash: "0x9", wait: async () => undefined };
      },
    } as unknown as ArenaDeps["arena"];
    const matches = new Map<number, MatchInfo>([[1, { crates: 12, startedAt: START, player: "0xabc" }]]);
    expect(await payBounty(arena, (fn) => fn(), matches, 1, 0)).to.eq("0x9");
    expect(calls).to.eq(3);
  });

  it("asks for the reveal itself once a kill map is settled, so a closed tab keeps its bonus", async function () {
    const s = server();
    s.matches.set(9003, { crates: 12, startedAt: START });
    s.matches.set(9004, { crates: 12, startedAt: START });
    s.wait(200);
    await s.settle(9003, 8, "68");
    await s.settle(9004, 8);
    await new Promise((r) => setTimeout(r, 10));
    expect(s.ended).to.deep.eq([9003]);
  });

  it("caps the kills one IP can be paid for in an hour", async function () {
    const s = server();
    for (let i = 0; i < 7; i++) s.matches.set(9100 + i, { crates: 12, startedAt: START });
    s.wait(200);
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await s.settle(9100 + i, 50)).code);
    expect(codes).to.deep.eq([200, 200, 200, 200, 200, 200, 429]);
  });
});

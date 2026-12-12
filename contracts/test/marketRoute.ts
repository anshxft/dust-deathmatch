import { expect } from "chai";

import { createMarket, MarketDeps } from "../scripts/market";

const player = "0x630742b28e8277dE70Ec3d7163fBd0a2BEB0db2c";

/** A market whose reads answer from a node that has not caught up with the last transaction for a few calls. */
function laggingMarket(staleReads: number) {
  const offers = [{ player, item: 0n, settled: true, sold: false, won: "0x0a", reserve: "0x1a", paid: "0x2a" }];
  let lag = 0;
  const visible = () => (lag > 0 ? offers.slice(0, -1) : offers);
  const receipt = (name: string, args: unknown[]) => ({ logs: [{ name, args }] });
  const transaction = (hash: string, done: () => ReturnType<typeof receipt>) => ({ hash, wait: async () => done() });
  const makeOffer = Object.assign(
    async () =>
      transaction("0xmake", () => {
        offers.push({ player, item: 0n, settled: false, sold: false, won: "0x0b", reserve: "0x1b", paid: "0x2b" });
        lag = staleReads;
        return receipt("OfferMade", [player, 1n, 0n]);
      }),
    { staticCall: async () => 1n },
  );
  return {
    offers,
    interface: { parseLog: (log: unknown) => log },
    pending: async () => false,
    badges: async () => 0n,
    offerCount: async () => {
      const count = BigInt(visible().length);
      lag -= 1;
      return count;
    },
    getOffer: async (id: number | bigint) => {
      const found = visible()[Number(id)];
      lag -= 1;
      if (!found) throw new Error("array out-of-bounds");
      return { ...found };
    },
    makeOffer,
    settleOffer: async (id: number | bigint) =>
      transaction("0xsettle", () => {
        offers[Number(id)].settled = true;
        offers[Number(id)].sold = true;
        lag = staleReads;
        return receipt("OfferSettled", [player, BigInt(id), 0n, true]);
      }),
  };
}

describe("market route", function () {
  it("reports the offer it just sent, even when the RPC node is behind", async function () {
    const market = laggingMarket(3);
    const decrypted: string[] = [];
    const route = createMarket({
      market: market as unknown as MarketDeps["market"],
      serial: (fn) => fn(),
      publicDecrypt: async (handles) => {
        decrypted.push(...handles);
        return { abiEncodedClearValues: "0x", decryptionProof: "0x" };
      },
      readBody: async () => ({ player, item: 0, offer: `0x${"11".repeat(32)}`, inputProof: "0x22" }),
      intIn: (v) => Number(v),
      address: (v) => String(v),
      signature: () => "0x33",
      deadline: () => 1,
      errorText: (e) => String(e),
      balanceHandle: async () => `0x${"01".repeat(32)}`,
      retryMs: 1,
    });

    await route("POST", ["market", "offer"]);
    let job: Record<string, unknown> = { status: "pending" };
    for (let i = 0; i < 200 && job.status === "pending"; i++) {
      await new Promise((r) => setTimeout(r, 5));
      job = (await route("GET", ["market", "offer", player])).body as Record<string, unknown>;
    }

    expect(job.status).to.equal("done");
    expect(job.id).to.equal(1);
    expect(job.sold).to.equal(true);
    expect(job.reserveHandle).to.equal("0x1b");
    expect(decrypted).to.deep.equal(["0x0b"]);
  });

  it("tells a player with no coins what to do, before anything is sent", async function () {
    const market = laggingMarket(0);
    const route = createMarket({
      market: market as unknown as MarketDeps["market"],
      serial: (fn) => fn(),
      publicDecrypt: async () => ({ abiEncodedClearValues: "0x", decryptionProof: "0x" }),
      readBody: async () => ({ player, item: 0 }),
      intIn: (v) => Number(v),
      address: (v) => String(v),
      signature: () => "0x33",
      deadline: () => 1,
      errorText: (e) => String(e),
      balanceHandle: async () => `0x${"00".repeat(32)}`,
    });

    const reply = await route("POST", ["market", "offer"]);

    expect(reply).to.deep.equal({ code: 400, body: { error: "You have no coins yet. Finish a match first." } });
    expect(market.offers.length).to.equal(1);
  });
});

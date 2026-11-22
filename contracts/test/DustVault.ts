import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import * as hre from "hardhat";

import { DustVault, DustVault__factory } from "../types";

/**
 * Golden vector shared with src/chain/vaultDigest.test.ts: the browser signs exactly what the contract checks.
 * Inputs: vault at GOLDEN_VAULT on chain 31337, player GOLDEN_PLAYER, crate action, nonce 7, deadline 1_900_000_000.
 */
const GOLDEN_VAULT = "0x00000000000000000000000000000000000d0575";
const GOLDEN_PLAYER = "0x1111111111111111111111111111111111111111";
const GOLDEN_DIGEST = "0xfd56e6a749aa8b6b93318958d8e0e1b2a1e96e057758e8da2e3550a0616da67d";

const DAY = 24 * 60 * 60;

describe("DustVault", function () {
  let relayer: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let vault: DustVault;
  let address: string;
  let DAILY: string;
  let CRATE: string;

  const deadline = async () => (await time.latest()) + 600;
  /** The player's one-time signature for `action` at their current nonce. */
  const sign = async (who: HardhatEthersSigner, action: string, dl: number, as = who) => {
    const digest = await vault.actionDigest(action, who.address, await vault.nonces(who.address), dl);
    return as.signMessage(ethers.getBytes(digest));
  };
  const claim = async (who: HardhatEthersSigner) => {
    const dl = await deadline();
    return vault.connect(relayer).claimDaily(who.address, dl, await sign(who, DAILY, dl));
  };
  const decrypt = (handle: string, as: HardhatEthersSigner) => fhevm.userDecryptEuint(FhevmType.euint32, handle, address, as);
  const balanceOf = async (who: HardhatEthersSigner) => decrypt(await vault.getBalanceHandle(who.address), who);
  const lastDaily = async (who: HardhatEthersSigner) => decrypt(await vault.getLastDailyHandle(who.address), who);
  const openAndReveal = async (who: HardhatEthersSigner) => {
    const dl = await deadline();
    await vault.connect(relayer).openCrate(who.address, dl, await sign(who, CRATE, dl));
    const id = await vault.crateCount();
    const handle = await vault.getCrateHandle(id);
    const res = await fhevm.publicDecrypt([handle]);
    await vault.connect(stranger).revealCrate(id, res.abiEncodedClearValues, res.decryptionProof);
    return { id, result: BigInt(res.clearValues[handle] as bigint), tier: (await vault.crates(id)).tier };
  };

  before(async function () {
    if (!hre.fhevm.isMock) throw new Error("DustVault tests run on the FHEVM mock only");
    [relayer, stranger, alice, bob] = await ethers.getSigners();
  });

  beforeEach(async function () {
    const factory = (await ethers.getContractFactory("DustVault")) as DustVault__factory;
    vault = (await factory.connect(relayer).deploy()) as DustVault;
    address = await vault.getAddress();
    DAILY = await vault.ACTION_DAILY();
    CRATE = await vault.ACTION_CRATE();
  });

  describe("claimDaily", function () {
    it("pays base + hidden bonus into a balance only the player can decrypt, once a day", async function () {
      await expect(claim(alice)).to.emit(vault, "DailyClaimed");
      const amount = await lastDaily(alice);
      expect(amount).to.be.gte(20n).and.lt(52n);
      expect(await balanceOf(alice)).to.eq(amount);
      await expect(claim(alice)).to.be.revertedWithCustomError(vault, "AlreadyClaimedToday");
    });

    it("nobody else can decrypt the balance, not even the relayer that paid the gas", async function () {
      await claim(alice);
      const handle = await vault.getBalanceHandle(alice.address);
      let readByRelayer = true;
      try {
        await decrypt(handle, relayer);
      } catch {
        readByRelayer = false;
      }
      expect(readByRelayer).to.eq(false);
    });

    it("grows the streak on consecutive days and resets after a gap", async function () {
      await claim(alice);
      await time.increase(DAY);
      await claim(alice);
      expect((await vault.players(alice.address)).streak).to.eq(2n);
      expect(await lastDaily(alice)).to.be.gte(30n);
      await time.increase(3 * DAY);
      await claim(alice);
      expect((await vault.players(alice.address)).streak).to.eq(1n);
    });

    it("caps the streak at 7", async function () {
      for (let i = 0; i < 9; i++) {
        await claim(alice);
        await time.increase(DAY);
      }
      expect((await vault.players(alice.address)).streak).to.eq(7n);
    });
  });

  describe("signatures", function () {
    it("anyone may relay a request the player signed", async function () {
      const dl = await deadline();
      await expect(vault.connect(stranger).claimDaily(alice.address, dl, await sign(alice, DAILY, dl))).to.emit(vault, "DailyClaimed");
    });

    it("refuses a request signed by someone else", async function () {
      const dl = await deadline();
      const forged = await sign(alice, DAILY, dl, bob);
      await expect(vault.claimDaily(alice.address, dl, forged)).to.be.revertedWithCustomError(vault, "BadSignature");
    });

    it("a signature works once (nonce), and only for the action it was signed for", async function () {
      const dl = await deadline();
      const sig = await sign(alice, DAILY, dl);
      await expect(vault.openCrate(alice.address, dl, sig)).to.be.revertedWithCustomError(vault, "BadSignature");
      await vault.claimDaily(alice.address, dl, sig);
      await time.increase(DAY);
      await expect(vault.claimDaily(alice.address, dl + DAY, sig)).to.be.revertedWithCustomError(vault, "BadSignature");
      expect(await vault.nonces(alice.address)).to.eq(1n);
    });

    it("refuses an expired request", async function () {
      const dl = (await time.latest()) - 1;
      await expect(vault.claimDaily(alice.address, dl, await sign(alice, DAILY, dl))).to.be.revertedWithCustomError(vault, "Expired");
    });

    it("refuses junk signatures", async function () {
      const dl = await deadline();
      await expect(vault.claimDaily(alice.address, dl, "0x1234")).to.be.revertedWithCustomError(vault, "BadSignature");
    });
  });

  describe("openCrate", function () {
    it("refuses unknown players", async function () {
      const dl = await deadline();
      await expect(vault.openCrate(bob.address, dl, await sign(bob, CRATE, dl))).to.be.revertedWithCustomError(vault, "UnknownPlayer");
    });

    it("spends nothing and reveals 'unaffordable' when coins are short", async function () {
      await claim(alice); // 20..51 coins: may or may not cover the 50 price
      const before = await balanceOf(alice);
      const { result, tier } = await openAndReveal(alice);
      if (before < 50n) {
        expect(result).to.eq(255n);
        expect(tier).to.eq(5n);
        expect(await balanceOf(alice)).to.eq(before);
      } else {
        expect(result).to.be.lt(128n);
        expect(await balanceOf(alice)).to.eq(before - 50n);
      }
    });

    it("with enough coins: spends 50 and reveals a real tier", async function () {
      for (let i = 0; i < 3; i++) {
        await claim(alice);
        await time.increase(DAY);
      }
      const before = await balanceOf(alice);
      expect(before).to.be.gte(50n);
      const { result, tier } = await openAndReveal(alice);
      expect(result).to.be.lt(128n);
      expect(tier).to.be.gte(1n).and.lte(4n);
      expect(tier).to.eq(await vault.tierOf(Number(result)));
      expect(await balanceOf(alice)).to.eq(before - 50n);
    });

    it("a crate can be revealed only once", async function () {
      await claim(alice);
      const { id } = await openAndReveal(alice);
      const handle = await vault.getCrateHandle(id);
      const res = await fhevm.publicDecrypt([handle]);
      await expect(vault.revealCrate(id, res.abiEncodedClearValues, res.decryptionProof)).to.be.revertedWithCustomError(
        vault,
        "AlreadyRevealed",
      );
    });

    it("keeps balances apart per player", async function () {
      await claim(alice);
      await claim(bob);
      expect(await balanceOf(alice)).to.eq(await lastDaily(alice));
      expect(await balanceOf(bob)).to.eq(await lastDaily(bob));
    });
  });

  it("signs the same message the browser builds (golden vector)", async function () {
    expect(await vault.ACTION_DAILY()).to.eq(ethers.id("DustVault.claimDaily"));
    expect(await vault.ACTION_CRATE()).to.eq(ethers.id("DustVault.openCrate"));
    await hre.network.provider.send("hardhat_setCode", [GOLDEN_VAULT, await ethers.provider.getCode(address)]);
    const golden = vault.attach(GOLDEN_VAULT) as DustVault;
    expect(await golden.actionDigest(ethers.id("DustVault.openCrate"), GOLDEN_PLAYER, 7n, 1_900_000_000n)).to.eq(GOLDEN_DIGEST);
  });

  it("tierOf matches the published odds", async function () {
    expect(await vault.tierOf(0)).to.eq(1n);
    expect(await vault.tierOf(63)).to.eq(1n);
    expect(await vault.tierOf(64)).to.eq(2n);
    expect(await vault.tierOf(96)).to.eq(3n);
    expect(await vault.tierOf(120)).to.eq(4n);
    expect(await vault.tierOf(255)).to.eq(5n);
  });
});

import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import * as hre from "hardhat";

import { DustVault, DustVault__factory } from "../types";

const ALICE = ethers.id("alice-secret");
const BOB = ethers.id("bob-secret");
const DAY = 24 * 60 * 60;

describe("DustVault", function () {
  let operator: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let vault: DustVault;
  let address: string;

  const balanceOf = async (player: string) => {
    const handle = await vault.getBalanceHandle(player);
    return fhevm.userDecryptEuint(FhevmType.euint32, handle, address, operator);
  };
  const lastDaily = async (player: string) => {
    const handle = await vault.getLastDailyHandle(player);
    const res = await fhevm.publicDecrypt([handle]);
    return BigInt(res.clearValues[handle] as bigint);
  };
  const openAndReveal = async (player: string) => {
    await vault.openCrate(player);
    const id = await vault.crateCount();
    const handle = await vault.getCrateHandle(id);
    const res = await fhevm.publicDecrypt([handle]);
    await vault.connect(stranger).revealCrate(id, res.abiEncodedClearValues, res.decryptionProof);
    return { id, result: BigInt(res.clearValues[handle] as bigint), tier: (await vault.crates(id)).tier };
  };

  before(async function () {
    if (!hre.fhevm.isMock) throw new Error("DustVault tests run on the FHEVM mock only");
    [operator, stranger] = await ethers.getSigners();
  });

  beforeEach(async function () {
    const factory = (await ethers.getContractFactory("DustVault")) as DustVault__factory;
    vault = (await factory.connect(operator).deploy()) as DustVault;
    address = await vault.getAddress();
  });

  describe("claimDaily", function () {
    it("pays base + hidden bonus into an encrypted balance, once a day", async function () {
      await expect(vault.claimDaily(ALICE)).to.emit(vault, "DailyClaimed");
      const amount = await lastDaily(ALICE);
      expect(amount).to.be.gte(20n).and.lt(52n);
      expect(await balanceOf(ALICE)).to.eq(amount);
      await expect(vault.claimDaily(ALICE)).to.be.revertedWithCustomError(vault, "AlreadyClaimedToday");
    });

    it("grows the streak on consecutive days and resets after a gap", async function () {
      await vault.claimDaily(ALICE);
      await time.increase(DAY);
      await vault.claimDaily(ALICE);
      expect((await vault.players(ALICE)).streak).to.eq(2n);
      expect(await lastDaily(ALICE)).to.be.gte(30n);
      await time.increase(3 * DAY);
      await vault.claimDaily(ALICE);
      expect((await vault.players(ALICE)).streak).to.eq(1n);
    });

    it("caps the streak at 7", async function () {
      for (let i = 0; i < 9; i++) {
        await vault.claimDaily(ALICE);
        await time.increase(DAY);
      }
      expect((await vault.players(ALICE)).streak).to.eq(7n);
    });

    it("only the operator can grant rewards", async function () {
      await expect(vault.connect(stranger).claimDaily(ALICE)).to.be.revertedWithCustomError(vault, "NotOperator");
    });
  });

  describe("openCrate", function () {
    it("refuses unknown players", async function () {
      await expect(vault.openCrate(BOB)).to.be.revertedWithCustomError(vault, "UnknownPlayer");
    });

    it("spends nothing and reveals 'unaffordable' when coins are short", async function () {
      await vault.claimDaily(ALICE); // 20..51 coins: may or may not cover the 50 price
      const before = await balanceOf(ALICE);
      const { result, tier } = await openAndReveal(ALICE);
      if (before < 50n) {
        expect(result).to.eq(255n);
        expect(tier).to.eq(5n);
        expect(await balanceOf(ALICE)).to.eq(before);
      } else {
        expect(result).to.be.lt(128n);
        expect(await balanceOf(ALICE)).to.eq(before - 50n);
      }
    });

    it("with enough coins: spends 50 and reveals a real tier", async function () {
      for (let i = 0; i < 3; i++) {
        await vault.claimDaily(ALICE);
        await time.increase(DAY);
      }
      const before = await balanceOf(ALICE);
      expect(before).to.be.gte(50n);
      const { result, tier } = await openAndReveal(ALICE);
      expect(result).to.be.lt(128n);
      expect(tier).to.be.gte(1n).and.lte(4n);
      expect(tier).to.eq(await vault.tierOf(Number(result)));
      expect(await balanceOf(ALICE)).to.eq(before - 50n);
    });

    it("a crate can be revealed only once", async function () {
      await vault.claimDaily(ALICE);
      const { id } = await openAndReveal(ALICE);
      const handle = await vault.getCrateHandle(id);
      const res = await fhevm.publicDecrypt([handle]);
      await expect(vault.revealCrate(id, res.abiEncodedClearValues, res.decryptionProof)).to.be.revertedWithCustomError(
        vault,
        "AlreadyRevealed",
      );
    });

    it("keeps balances apart per player", async function () {
      await vault.claimDaily(ALICE);
      await vault.claimDaily(BOB);
      expect(await balanceOf(ALICE)).to.eq(await lastDaily(ALICE));
      expect(await balanceOf(BOB)).to.eq(await lastDaily(BOB));
    });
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

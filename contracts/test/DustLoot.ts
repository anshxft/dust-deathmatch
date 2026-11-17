import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import * as hre from "hardhat";

import { DustLoot, DustLoot__factory } from "../types";

const COMMON = 1n;
const ARMOR = 2n;
const RARE = 3n;
const LEGENDARY = 4n;

async function deploy(operator: HardhatEthersSigner) {
  const factory = (await ethers.getContractFactory("DustLoot")) as DustLoot__factory;
  return (await factory.connect(operator).deploy()) as DustLoot;
}

function expectedTier(roll: bigint): bigint {
  if (roll < 64n) return COMMON;
  if (roll < 96n) return ARMOR;
  if (roll < 120n) return RARE;
  return LEGENDARY;
}

describe("DustLoot", function () {
  let operator: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let loot: DustLoot;

  before(async function () {
    if (!hre.fhevm.isMock) throw new Error("DustLoot tests run on the FHEVM mock only");
    [operator, stranger] = await ethers.getSigners();
  });

  beforeEach(async function () {
    loot = await deploy(operator);
  });

  describe("startMatch", function () {
    it("creates a match with encrypted crates and bounty rounds", async function () {
      await expect(loot.startMatch(5, 10, 3)).to.emit(loot, "MatchStarted").withArgs(1, 5, 10, 3);
      expect(await loot.matchCount()).to.eq(1n);
      const m = await loot.matches(1);
      expect(m.crateCount).to.eq(5n);
      expect(m.playerCount).to.eq(10n);
      expect(m.bountyRounds).to.eq(3n);
    });

    it("only the operator can start a match", async function () {
      await expect(loot.connect(stranger).startMatch(5, 10, 3)).to.be.revertedWithCustomError(loot, "NotOperator");
    });

    it("rejects bad sizes", async function () {
      await expect(loot.startMatch(0, 10, 3)).to.be.revertedWithCustomError(loot, "BadSize");
      await expect(loot.startMatch(33, 10, 3)).to.be.revertedWithCustomError(loot, "BadSize");
      await expect(loot.startMatch(5, 1, 3)).to.be.revertedWithCustomError(loot, "BadSize");
      await expect(loot.startMatch(5, 17, 3)).to.be.revertedWithCustomError(loot, "BadSize");
      await expect(loot.startMatch(5, 10, 11)).to.be.revertedWithCustomError(loot, "BadSize");
    });
  });

  describe("crates", function () {
    beforeEach(async function () {
      await loot.startMatch(4, 10, 2);
    });

    it("cannot be decrypted by anyone before it is opened", async function () {
      const handle = await loot.getCrateHandle(1, 3);
      let decrypted = true;
      try {
        await fhevm.publicDecrypt([handle]);
      } catch {
        decrypted = false;
      }
      expect(decrypted).to.eq(false);
    });

    it("cannot be revealed before the operator opens it", async function () {
      await expect(loot.revealCrate(1, 0, "0x", "0x")).to.be.revertedWithCustomError(loot, "NotOpened");
    });

    it("reveals a verified roll and the matching tier after opening", async function () {
      await expect(loot.openCrate(1, 2)).to.emit(loot, "CrateOpened");
      const handle = await loot.getCrateHandle(1, 2);
      const res = await fhevm.publicDecrypt([handle]);
      const roll = res.clearValues[handle] as bigint;
      expect(roll).to.be.lessThan(128n);

      await expect(loot.connect(stranger).revealCrate(1, 2, res.abiEncodedClearValues, res.decryptionProof))
        .to.emit(loot, "CrateRevealed")
        .withArgs(1, 2, roll, expectedTier(roll));
      expect(await loot.crateTier(1, 2)).to.eq(expectedTier(roll));
    });

    it("rejects a tampered clear value", async function () {
      await loot.openCrate(1, 0);
      const handle = await loot.getCrateHandle(1, 0);
      const res = await fhevm.publicDecrypt([handle]);
      const roll = res.clearValues[handle] as bigint;
      const forged = ethers.AbiCoder.defaultAbiCoder().encode(["uint8"], [(roll + 1n) % 128n]);
      await expect(loot.revealCrate(1, 0, forged, res.decryptionProof)).to.be.reverted;
    });

    it("cannot be opened twice or revealed twice", async function () {
      await loot.openCrate(1, 1);
      await expect(loot.openCrate(1, 1)).to.be.revertedWithCustomError(loot, "AlreadyOpened");
      const handle = await loot.getCrateHandle(1, 1);
      const res = await fhevm.publicDecrypt([handle]);
      await loot.revealCrate(1, 1, res.abiEncodedClearValues, res.decryptionProof);
      await expect(loot.revealCrate(1, 1, res.abiEncodedClearValues, res.decryptionProof)).to.be.revertedWithCustomError(
        loot,
        "AlreadyRevealed",
      );
    });

    it("only the operator can open, and only valid indices", async function () {
      await expect(loot.connect(stranger).openCrate(1, 0)).to.be.revertedWithCustomError(loot, "NotOperator");
      await expect(loot.openCrate(1, 4)).to.be.revertedWithCustomError(loot, "BadIndex");
      await expect(loot.openCrate(9, 0)).to.be.revertedWithCustomError(loot, "BadIndex");
    });
  });

  describe("bounties", function () {
    beforeEach(async function () {
      await loot.startMatch(2, 7, 3);
    });

    it("stay hidden until the match ends", async function () {
      await expect(loot.revealBounties(1, "0x", "0x")).to.be.revertedWithCustomError(loot, "NotEnded");
    });

    it("reveal one verified player index per round, each below playerCount", async function () {
      await expect(loot.endMatch(1)).to.emit(loot, "MatchEnded");
      const handles = await loot.getBountyHandles(1);
      expect(handles.length).to.eq(3);
      const res = await fhevm.publicDecrypt([...handles]);
      await expect(loot.connect(stranger).revealBounties(1, res.abiEncodedClearValues, res.decryptionProof)).to.emit(
        loot,
        "BountiesRevealed",
      );
      const players = await loot.getBountyPlayers(1);
      expect(players.length).to.eq(3);
      handles.forEach((h, i) => {
        const roll = res.clearValues[h] as bigint;
        expect(players[i]).to.eq(roll % 7n);
      });
    });

    it("only the operator can end the match, once", async function () {
      await expect(loot.connect(stranger).endMatch(1)).to.be.revertedWithCustomError(loot, "NotOperator");
      await loot.endMatch(1);
      await expect(loot.endMatch(1)).to.be.revertedWithCustomError(loot, "AlreadyEnded");
    });
  });

  describe("tierOf", function () {
    it("maps the published odds boundaries", async function () {
      const cases: Array<[number, bigint]> = [
        [0, COMMON],
        [63, COMMON],
        [64, ARMOR],
        [95, ARMOR],
        [96, RARE],
        [119, RARE],
        [120, LEGENDARY],
        [127, LEGENDARY],
      ];
      for (const [roll, tier] of cases) expect(await loot.tierOf(roll)).to.eq(tier);
    });
  });
});

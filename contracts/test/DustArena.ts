import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import * as hre from "hardhat";

import { DustArena, DustArena__factory, DustCoin, DustLoot, DustLoot__factory } from "../types";

const MATCH = 7n;
const coder = ethers.AbiCoder.defaultAbiCoder();

describe("DustArena", function () {
  let operator: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let arena: DustArena;
  let coin: DustCoin;
  let loot: DustLoot;
  let arenaAddress: string;
  let coinAddress: string;

  const sign = async (who: HardhatEthersSigner, action: string, types: string[], values: unknown[], forPlayer = who) => {
    const params = ethers.keccak256(coder.encode(types, values));
    return who.signMessage(ethers.getBytes(await arena.actionDigest(action, forPlayer.address, params)));
  };
  const open = async (who: HardhatEthersSigner, index: number, match = MATCH) => {
    const sig = await sign(who, await arena.ACTION_CRATE(), ["uint256", "uint256"], [match, index]);
    return arena.connect(operator).openCrate(who.address, match, index, sig);
  };
  const settle = async (who: HardhatEthersSigner, kills: number, headshots: number, match = MATCH, hits = 0n) => {
    const types = ["uint256", "uint8", "uint8", "uint256"];
    const sig = await sign(who, await arena.ACTION_SETTLE(), types, [match, kills, headshots, hits]);
    return arena.connect(operator).settleMatch(who.address, match, kills, headshots, hits, sig);
  };
  const claim = async (from: HardhatEthersSigner, to: string, signer = from) => {
    const deadline = (await time.latest()) + 600;
    const nonce = await arena.claimNonces(from.address);
    const sig = await sign(signer, await arena.ACTION_CLAIM(), ["address", "uint256", "uint256"], [to, nonce, deadline], from);
    return arena.connect(stranger).claim(from.address, to, deadline, sig);
  };
  const roll = (handle: string, as: HardhatEthersSigner) => fhevm.userDecryptEuint(FhevmType.euint8, handle, arenaAddress, as);
  const amount = (handle: string, as: HardhatEthersSigner) => fhevm.userDecryptEuint(FhevmType.euint64, handle, arenaAddress, as);
  const balance = async (who: HardhatEthersSigner) =>
    fhevm.userDecryptEuint(FhevmType.euint64, await coin.confidentialBalanceOf(who.address), coinAddress, who);
  const refused = async (work: () => Promise<unknown>) => {
    try {
      await work();
      return false;
    } catch {
      return true;
    }
  };

  before(async function () {
    if (!hre.fhevm.isMock) throw new Error("DustArena tests run on the FHEVM mock only");
    [operator, stranger, alice, bob] = await ethers.getSigners();
  });

  beforeEach(async function () {
    const factory = (await ethers.getContractFactory("DustArena")) as DustArena__factory;
    const lootFactory = (await ethers.getContractFactory("DustLoot")) as DustLoot__factory;
    loot = await lootFactory.connect(operator).deploy();
    arena = await factory.connect(operator).deploy(await loot.getAddress());
    arenaAddress = await arena.getAddress();
    coin = (await ethers.getContractAt("DustCoin", await arena.coin())) as unknown as DustCoin;
    coinAddress = await coin.getAddress();
  });

  describe("sealed crates", function () {
    it("pays hidden coins that match the hidden roll's tier", async function () {
      await expect(open(alice, 0)).to.emit(arena, "SealedCrateOpened");
      const crate = await arena.getCrate(alice.address, MATCH, 0);
      const r = await roll(crate.roll, alice);
      const coins = await amount(crate.coins, alice);
      const base = [10n, 20n, 40n, 100n][Number(await arena.tierOf(r)) - 1];
      expect(r).to.be.lt(128n);
      expect(coins).to.be.gte(base).and.lt(base + 16n);
      expect(await balance(alice)).to.eq(coins);
    });

    it("only the opener can decrypt the contents, not the operator or another player", async function () {
      await open(alice, 0);
      const crate = await arena.getCrate(alice.address, MATCH, 0);
      expect(await refused(() => roll(crate.roll, operator))).to.eq(true);
      expect(await refused(() => roll(crate.roll, bob))).to.eq(true);
      expect(await refused(() => amount(crate.coins, operator))).to.eq(true);
    });

    it("opens each crate once, within the crate limit", async function () {
      await open(alice, 3);
      await expect(open(alice, 3)).to.be.revertedWithCustomError(arena, "CrateAlreadyOpened");
      await expect(open(alice, 16)).to.be.revertedWithCustomError(arena, "BadCrate");
    });

    it("needs both the operator and the player's own signature", async function () {
      const action = await arena.ACTION_CRATE();
      const own = await sign(alice, action, ["uint256", "uint256"], [MATCH, 0]);
      await expect(arena.connect(stranger).openCrate(alice.address, MATCH, 0, own)).to.be.revertedWithCustomError(arena, "NotOperator");
      const forged = await sign(bob, action, ["uint256", "uint256"], [MATCH, 0], alice);
      await expect(arena.openCrate(alice.address, MATCH, 0, forged)).to.be.revertedWithCustomError(arena, "BadSignature");
      await expect(arena.openCrate(alice.address, MATCH, 1, own)).to.be.revertedWithCustomError(arena, "BadSignature");
    });
  });

  describe("match rewards and leaderboard", function () {
    it("mints an encrypted reward and publishes only kills", async function () {
      await settle(alice, 10, 4);
      const reward = await amount(await arena.getLastReward(alice.address), alice);
      expect(reward).to.be.gte(62n).and.lt(126n);
      expect(await balance(alice)).to.eq(reward);
      const [players, kills] = await arena.getLeaderboard(0, 10);
      expect(players).to.deep.eq([alice.address]);
      expect(kills).to.deep.eq([10n]);
      const handle = await arena.getLastReward(alice.address);
      expect(await refused(() => amount(handle, operator))).to.eq(true);
    });

    it("adds up across matches and keeps the best", async function () {
      await settle(alice, 10, 0, 1n);
      await settle(alice, 4, 0, 2n);
      await settle(bob, 0, 0, 3n);
      const s = await arena.stats(alice.address);
      expect([s.kills, s.matches, s.bestKills]).to.deep.eq([14n, 2n, 10n]);
      expect(await arena.playerCount()).to.eq(2n);
      expect([...(await arena.getLeaderboard(1, 10))[0]]).to.deep.eq([bob.address]);
      expect([...(await arena.getLeaderboard(5, 10))[0]]).to.deep.eq([]);
    });

    it("settles a match once and refuses impossible scores", async function () {
      await expect(settle(alice, 51, 0)).to.be.revertedWithCustomError(arena, "TooManyKills");
      await expect(settle(alice, 3, 4)).to.be.revertedWithCustomError(arena, "TooManyKills");
      await settle(alice, 3, 1);
      await expect(settle(alice, 3, 1)).to.be.revertedWithCustomError(arena, "MatchAlreadySettled");
      await expect(open(alice, 0)).to.be.revertedWithCustomError(arena, "MatchAlreadySettled");
    });

    it("lets anyone verify a crate roll after the match, never before", async function () {
      await open(alice, 2);
      const handle = (await arena.getCrate(alice.address, MATCH, 2)).roll;
      expect(await refused(() => fhevm.publicDecrypt([handle]))).to.eq(true);
      await settle(alice, 5, 1);
      const proof = await fhevm.publicDecrypt([handle]);
      await arena.connect(stranger).revealCrate(alice.address, MATCH, 2, proof.abiEncodedClearValues, proof.decryptionProof);
      const crate = await arena.getCrate(alice.address, MATCH, 2);
      expect(crate.revealed).to.eq(true);
      expect(crate.tier).to.eq(await arena.tierOf(BigInt(proof.clearValues[handle as `0x${string}`] as bigint)));
    });
  });

  describe("secret bounty", function () {
    const PLAYERS = 10;
    const ROUNDS = 3;
    /** The signed kill map: 4 bits per (round, player index). */
    const cell = (round: number, player: number, n: number) => BigInt(n) << BigInt((round * 16 + player) * 4);
    const everyone = (n: number) => {
      let map = 0n;
      for (let r = 0; r < ROUNDS; r++) for (let p = 1; p < PLAYERS; p++) map += cell(r, p, n);
      return map;
    };
    const startMatch = async () => {
      await loot.startMatch(12, PLAYERS, ROUNDS);
      return loot.matchCount();
    };
    const reveal = async (match: bigint) => {
      await loot.endMatch(match);
      const handles = [...(await loot.getBountyHandles(match))];
      const proof = await fhevm.publicDecrypt(handles);
      await loot.revealBounties(match, proof.abiEncodedClearValues, proof.decryptionProof);
      return (await loot.getBountyPlayers(match)).map(Number);
    };

    it("pays a hidden bonus for the kills that landed on the revealed targets, once", async function () {
      const match = await startMatch();
      await settle(alice, 27, 0, match, everyone(1));
      const before = await balance(alice);
      const targets = await reveal(match);
      const hits = BigInt(targets.filter((t) => t !== 0).length);
      await expect(arena.connect(stranger).payBounty(alice.address, match))
        .to.emit(arena, "BountyPaid")
        .withArgs(alice.address, match, hits);
      const bonus = (await balance(alice)) - before;
      expect(bonus).to.be.gte(10n * hits).and.lt(25n * hits + 1n);
      await expect(arena.payBounty(alice.address, match)).to.be.revertedWithCustomError(arena, "NoBounty");
    });

    it("refuses more bounty kills than the player's kills", async function () {
      const match = await startMatch();
      await expect(settle(alice, 26, 0, match, everyone(1))).to.be.revertedWithCustomError(arena, "TooManyKills");
    });

    it("cannot be paid before the targets are revealed", async function () {
      const match = await startMatch();
      await settle(alice, 27, 0, match, everyone(1));
      await expect(arena.payBounty(alice.address, match)).to.be.revertedWithCustomError(arena, "BountyNotRevealed");
    });

    it("pays the kills but no bounty when the targets were already open, or the match is unknown", async function () {
      const match = await startMatch();
      await reveal(match);
      await settle(alice, 27, 0, match, everyone(1));
      await settle(alice, 27, 0, 999n, everyone(1));
      expect((await arena.stats(alice.address)).matches).to.eq(2n);
      for (const id of [match, 999n]) {
        await expect(arena.payBounty(alice.address, id)).to.be.revertedWithCustomError(arena, "NoBounty");
      }
    });
  });

  describe("claim to wallet", function () {
    it("moves the guest's encrypted balance to the wallet, which alone can read it", async function () {
      await settle(alice, 10, 0);
      const before = await balance(alice);
      await expect(claim(alice, bob.address)).to.emit(arena, "RewardsClaimed");
      expect(await balance(bob)).to.eq(before);
      expect(await balance(alice)).to.eq(0n);
    });

    it("treats an EIP-7702 delegated wallet as a wallet, not a contract", async function () {
      await settle(alice, 10, 0);
      const delegated = "0x00000000000000000000000000000000000077a2";
      await ethers.provider.send("hardhat_setCode", [delegated, "0xef0100" + "11".repeat(20)]);
      await expect(claim(alice, delegated)).to.emit(arena, "RewardsClaimed");
    });

    it("refuses a claim to a contract sent by anyone else", async function () {
      await settle(alice, 10, 0);
      await expect(claim(alice, coinAddress)).to.be.revertedWithCustomError(arena, "NotReceiver");
    });

    it("refuses a claim the guest did not sign, or with nothing to move", async function () {
      await settle(alice, 10, 0);
      await expect(claim(alice, bob.address, bob)).to.be.revertedWithCustomError(arena, "BadSignature");
      await expect(claim(stranger, bob.address)).to.be.revertedWithCustomError(coin, "NothingToMove");
    });

    it("only the arena can mint or move coins", async function () {
      await expect(coin.connect(operator).moveAll(alice.address, bob.address)).to.be.revertedWithCustomError(coin, "NotArena");
    });
  });

  it("signs the same message the browser builds (golden vector)", async function () {
    // shared with src/chain/arenaDigest.test.ts
    const at = "0x00000000000000000000000000000000000d0575";
    await ethers.provider.send("hardhat_setCode", [at, await ethers.provider.getCode(arenaAddress)]);
    const copy = DustArena__factory.connect(at, operator);
    const params = ethers.keccak256(coder.encode(["uint256", "uint256"], [7, 3]));
    expect(await copy.actionDigest(await arena.ACTION_CRATE(), "0x1111111111111111111111111111111111111111", params)).to.eq(
      "0x47f2d4abb9b1946389c784288188715dd4326e3202c9740e28f1de0bb23edc77",
    );
  });

  describe("operator rotation", function () {
    it("only the owner can change the operator", async function () {
      await expect(arena.connect(stranger).setOperator(stranger.address)).to.be.revertedWithCustomError(arena, "OwnableUnauthorizedAccount");
      await arena.setOperator(bob.address);
      expect(await arena.operator()).to.eq(bob.address);
      await expect(open(alice, 0)).to.be.revertedWithCustomError(arena, "NotOperator");
    });
  });
});

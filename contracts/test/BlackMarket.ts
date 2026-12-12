import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import * as hre from "hardhat";

import { BlackMarket, DustArena, DustCoin } from "../types";

const coder = ethers.AbiCoder.defaultAbiCoder();

describe("BlackMarket", function () {
  let operator: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let arena: DustArena;
  let coin: DustCoin;
  let market: BlackMarket;
  let marketAddress: string;
  let match = 0;

  /** Coins for a player: one settled match of 30 kills pays 150 to 213. */
  const earn = async (who: HardhatEthersSigner, kills = 30) => {
    match += 1;
    const params = ethers.keccak256(coder.encode(["uint256", "uint8", "uint8", "uint256"], [match, kills, 0, 0]));
    const sig = await who.signMessage(ethers.getBytes(await arena.actionDigest(await arena.ACTION_SETTLE(), who.address, params)));
    await arena.settleMatch(who.address, match, kills, 0, 0, sig);
  };
  const balance = async (who: HardhatEthersSigner) =>
    fhevm.userDecryptEuint(FhevmType.euint64, await coin.confidentialBalanceOf(who.address), await coin.getAddress(), who);
  const sealedPrice = (value: bigint) => fhevm.createEncryptedInput(marketAddress, operator.address).add64(value).encrypt();

  const signatures = async (who: HardhatEthersSigner, item: number, handle: Uint8Array) => {
    const nonce = await arena.claimNonces(who.address);
    const deadline = (await time.latest()) + 600;
    const offerParams = ethers.keccak256(coder.encode(["uint8", "bytes32", "uint256"], [item, ethers.hexlify(handle), nonce]));
    const offerSig = await who.signMessage(ethers.getBytes(await market.offerDigest(who.address, offerParams)));
    const claimParams = ethers.keccak256(coder.encode(["address", "uint256", "uint256"], [marketAddress, nonce, deadline]));
    const claimSig = await who.signMessage(ethers.getBytes(await arena.actionDigest(await arena.ACTION_CLAIM(), who.address, claimParams)));
    return { offerSig, claimSig, deadline };
  };
  type Enc = Awaited<ReturnType<typeof sealedPrice>>;
  const request = async (who: HardhatEthersSigner, item: number, enc: Enc, signed: Enc = enc) => {
    const s = await signatures(who, item, signed.handles[0]);
    return {
      player: who.address,
      item,
      offer: enc.handles[0],
      inputProof: enc.inputProof,
      offerSignature: s.offerSig,
      deadline: s.deadline,
      claimSignature: s.claimSig,
    };
  };
  const offer = async (who: HardhatEthersSigner, item: number, value: bigint) => {
    await market.makeOffer(await request(who, item, await sealedPrice(value)));
    return Number(await market.offerCount()) - 1;
  };
  const settle = async (id: number) => {
    const won = (await market.getOffer(id)).won;
    const dec = await fhevm.publicDecrypt([won]);
    await market.connect(stranger).settleOffer(id, dec.abiEncodedClearValues, dec.decryptionProof);
  };
  const paid = async (id: number, who: HardhatEthersSigner) =>
    fhevm.userDecryptEuint(FhevmType.euint64, (await market.getOffer(id)).paid, marketAddress, who);
  const reverts = async (work: () => Promise<unknown>) => {
    try {
      await work();
      return false;
    } catch {
      return true;
    }
  };

  before(function () {
    if (!hre.fhevm.isMock) throw new Error("BlackMarket tests run on the FHEVM mock only");
  });

  beforeEach(async function () {
    [operator, stranger, alice] = await ethers.getSigners();
    const loot = await (await ethers.getContractFactory("DustLoot")).deploy();
    arena = (await (await ethers.getContractFactory("DustArena")).deploy(await loot.getAddress())) as unknown as DustArena;
    coin = (await ethers.getContractAt("DustCoin", await arena.coin())) as unknown as DustCoin;
    market = (await (await ethers.getContractFactory("BlackMarket")).deploy(await arena.getAddress())) as unknown as BlackMarket;
    marketAddress = await market.getAddress();
  });

  it("cannot be front-run: nobody else can submit the buyer's claim to the market", async function () {
    await earn(alice);
    const before = await balance(alice);
    const r = await request(alice, 0, await sealedPrice(100n));
    await expect(
      arena.connect(stranger).claim(r.player, marketAddress, r.deadline, r.claimSignature),
    ).to.be.revertedWithCustomError(arena, "NotReceiver");
    expect(await balance(alice)).to.eq(before);
    // the claim was not used up, so the same request still goes through
    await market.makeOffer(r);
    await settle(Number(await market.offerCount()) - 1);
    expect(await market.badges(alice.address)).to.eq(1n);
    expect(await balance(alice)).to.eq(before - 100n);
  });

  it("sells to a high enough sealed offer and returns the change", async function () {
    await earn(alice);
    const before = await balance(alice);
    const id = await offer(alice, 0, 100n); // the floor of item 0 is 30, so the hidden price is at most 93
    await settle(id);
    expect((await market.getOffer(id)).sold).to.eq(true);
    expect(await market.badges(alice.address)).to.eq(1n);
    expect(await paid(id, alice)).to.eq(100n);
    expect(await balance(alice)).to.eq(before - 100n);
  });

  it("keeps the whole balance when the offer is below the hidden price", async function () {
    await earn(alice);
    const before = await balance(alice);
    const id = await offer(alice, 0, 29n);
    await settle(id);
    expect((await market.getOffer(id)).sold).to.eq(false);
    expect(await market.badges(alice.address)).to.eq(0n);
    expect(await balance(alice)).to.eq(before);
  });

  it("does not sell to an offer larger than the balance", async function () {
    await earn(alice, 1);
    const before = await balance(alice);
    const id = await offer(alice, 0, 1000n);
    await settle(id);
    expect((await market.getOffer(id)).sold).to.eq(false);
    expect(await balance(alice)).to.eq(before);
  });

  it("draws the dealer's price inside the published range and only the buyer can read it", async function () {
    await earn(alice);
    const id = await offer(alice, 1, 100n);
    const reserve = (await market.getOffer(id)).reserve;
    const value = await fhevm.userDecryptEuint(FhevmType.euint64, reserve, marketAddress, alice);
    expect(value).to.be.gte(80n).and.lt(144n);
    expect(await reverts(() => fhevm.userDecryptEuint(FhevmType.euint64, reserve, marketAddress, stranger))).to.eq(true);
  });

  it("keeps earlier payments when a second sale happens", async function () {
    await earn(alice);
    await earn(alice);
    const before = await balance(alice);
    await settle(await offer(alice, 0, 100n));
    await settle(await offer(alice, 1, 150n));
    expect(await balance(alice)).to.eq(before - 250n);
    expect(await market.badges(alice.address)).to.eq(3n);
  });

  it("refuses a second offer while one is unsettled, and an item already owned", async function () {
    await earn(alice);
    const id = await offer(alice, 0, 100n);
    expect(await reverts(() => offer(alice, 1, 100n))).to.eq(true);
    await settle(id);
    expect(await reverts(() => offer(alice, 0, 100n))).to.eq(true);
    expect(await reverts(() => settle(id))).to.eq(true);
  });

  it("refuses an offer whose ciphertext the player did not sign", async function () {
    await earn(alice);
    const signed = await sealedPrice(40n);
    const swapped = await sealedPrice(150n);
    const swappedRequest = await request(alice, 0, swapped, signed);
    expect(await reverts(() => market.makeOffer(swappedRequest))).to.eq(true);
  });

  it("only lets the arena's operator relay", async function () {
    await earn(alice);
    const r = await request(alice, 0, await sealedPrice(100n));
    expect(await reverts(() => market.connect(stranger).makeOffer(r))).to.eq(true);
  });
});

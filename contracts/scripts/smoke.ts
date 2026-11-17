import { ethers, deployments, fhevm } from "hardhat";

/** End-to-end check on a live network: start a match, open crate 0, decrypt via the relayer, verify on-chain. */
async function main() {
  await fhevm.initializeCLIApi();
  const d = await deployments.get("DustLoot");
  const loot = await ethers.getContractAt("DustLoot", d.address);
  const tx = await loot.startMatch(2, 10, 1);
  await tx.wait();
  const matchId = await loot.matchCount();
  console.log("matchId", matchId.toString(), "startTx", tx.hash);
  const open = await loot.openCrate(matchId, 0);
  await open.wait();
  console.log("openTx", open.hash);
  const handle = await loot.getCrateHandle(matchId, 0);
  const res = await fhevm.publicDecrypt([handle]);
  console.log("clearRoll", String(res.clearValues[handle]));
  const rev = await loot.revealCrate(matchId, 0, res.abiEncodedClearValues, res.decryptionProof);
  await rev.wait();
  console.log("revealTx", rev.hash, "tier", (await loot.crateTier(matchId, 0)).toString());
}
main().catch((e) => {
  console.error(String(e?.message ?? e).slice(0, 400));
  process.exit(1);
});

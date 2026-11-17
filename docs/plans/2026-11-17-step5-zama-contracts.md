# Step 5: Zama Contracts (Mystery Crates + Secret Bounty) - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** One FHEVM contract, `DustLoot`, that makes crate contents and bounty targets provably random and hidden from everyone (including the game operator) until the moment they are revealed, with on-chain verification of every reveal.

**Architecture:** Zama `fhevm-hardhat-template` in `contracts/`. Randomness from `FHE.randEuint8`, kept encrypted with `FHE.allowThis`. Reveal = operator calls `openCrate` / `endMatch`, which `FHE.makePubliclyDecryptable` the handles; anyone fetches the clear value + KMS proof from the relayer (`publicDecrypt`) and submits it to `revealCrate` / `revealBounties`, which call `FHE.checkSignatures` and store the result. Pattern taken from Zama's official "Highest Die Roll" example.

**Spec:** `docs/specs/2026-11-17-dust-deathmatch-design.md` sections 1-2, 9 (chain flow).

## Rules (public, in the contract)

- Crate roll `r` in [0, 128). Tiers: `r < 64` Common (50 %), `r < 96` Armor (25 %), `r < 120` Rare (18.75 %), else Legendary (6.25 %).
- Bounty round `k`: roll in [0, 256), bounty player index = roll % playerCount.
- Rolls are created at `startMatch`, before the match is played; the operator can only choose *when* to reveal, never *what*.

## Review Focus

1. Reveal before open → must revert (nobody can learn contents early).
2. Tampered clear value or proof → `checkSignatures` reverts.
3. Non-operator calls `startMatch` / `openCrate` / `endMatch` → revert.
4. Bad inputs (0 crates, >32 crates, <2 players, >16 players, >10 rounds, bad index) → revert.
5. Double open / double reveal → revert.

## Tasks

1. Tests (`contracts/test/DustLoot.ts`, mock mode) for all of the above + tier boundaries + bounty indices < playerCount.
2. `contracts/contracts/DustLoot.sol` to pass them.
3. Deploy script `contracts/deploy/deployDustLoot.ts`; Sepolia network reads `PRIVATE_KEY` and `SEPOLIA_RPC_URL` from the repo-root `.env` (never printed).
4. Deploy to Sepolia once the user's test wallet has test ETH; record the address in `contracts/DEPLOYMENTS.md`.

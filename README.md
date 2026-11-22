# Dust Deathmatch

A browser first-person shooter set in a dusty western town. You play deathmatch against bots; first to 30 kills or 10 minutes wins. No wallet or signup needed to play.

Built for the Zama Developer Program, Season 5 (Confidential Gaming). Mystery crates and a secret bounty run on Zama FHEVM on Ethereum Sepolia.

## Why it needs FHE

Two things in a match must stay hidden while it is played:

- **Mystery crates.** Each crate's contents are drawn when the match starts. If they were public, everyone would run only to the Legendary crates and ignore the rest of the map.
- **Secret bounty.** Each round one player is secretly the bounty target. If that were public, every bot and player would hunt them and the round would be over in seconds.

So the rolls are drawn with FHE randomness on-chain (`FHE.randEuint8`) and stored encrypted. Nobody can read them: not players, not the game server, not the operator wallet. A crate's roll becomes decryptable only when it is opened; bounty rolls only after the match ends. The decrypted value is checked on-chain against a Zama KMS proof, so the server can't lie about it.

Fairness: the operator chooses **when** to reveal, never **what**. All rolls are fixed before play starts.

## Published odds

Crate roll r is uniform in [0, 128):

| Roll | Tier | Chance |
|---|---|---|
| 0–63 | Common | 50.00 % |
| 64–95 | Armor | 25.00 % |
| 96–119 | Rare | 18.75 % |
| 120–127 | Legendary | 6.25 % |

Bounty player for a round = roll % playerCount, roll uniform in [0, 256).

## Architecture

```
 Browser (Vite + React Three Fiber)        Chain server (Node, contracts/scripts/server.ts)
 ┌───────────────────────────┐   HTTP    ┌──────────────────────────────────┐
 │ game, bots, HUD,          │ ───────▶  │ holds operator key (env only)     │
 │ verify screen w/ tx links │ ◀───────  │ queues txs, rate limits           │
 └───────────────────────────┘           └───────────────┬──────────────────┘
                                                         │ txs (ethers)
                                                         ▼
                                     ┌──────────────────────────────────┐
                                     │ DustLoot.sol on Sepolia (FHEVM)   │
                                     │ encrypted rolls, checkSignatures  │
                                     └───────────────┬──────────────────┘
                                                     │ public decrypt request / proof
                                                     ▼
                                     ┌──────────────────────────────────┐
                                     │ Zama relayer + KMS               │
                                     └──────────────────────────────────┘
```

Flow: match start → `startMatch` (all rolls drawn, encrypted). Crate opened → `openCrate` → relayer `publicDecrypt` → `revealCrate(clear, proof)`. Match end → `endMatch` → decrypt → `revealBounties`. Contract details: [contracts/README.md](contracts/README.md).

## Deployed

DustLoot on Sepolia: [`0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219`](https://sepolia.etherscan.io/address/0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219). DustVault v2 (lobby rewards: daily login streak, encrypted coins, vault crates; every action signed by the player's own key, coins decryptable only by the player) on Sepolia: [`0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17`](https://sepolia.etherscan.io/address/0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17). History and a recorded end-to-end run: [contracts/DEPLOYMENTS.md](contracts/DEPLOYMENTS.md).

## Verify a match on Etherscan

1. At match end the verify screen lists the match id and every transaction hash, linked to Sepolia Etherscan.
2. Open the contract's **Events** tab. For your match id you should see `MatchStarted` before any crate was opened, then one `CrateOpened` + `CrateRevealed` per crate, then `MatchEnded` + `BountiesRevealed`.
3. `CrateRevealed` shows `roll` and `tier`; check the tier against the odds table above (or call `tierOf(roll)` under **Read Contract**).
4. `revealCrate` / `revealBounties` succeeded only because `FHE.checkSignatures` accepted the KMS proof for that exact encrypted handle; a forged value would have reverted.

## Run locally

Requires Node 20+.

```bash
npm install
npm --prefix contracts install
```

Create `.env` in the repo root (gitignored):

```
PRIVATE_KEY=0x...            # Sepolia test wallet with some test ETH
SEPOLIA_RPC_URL=https://...  # optional, defaults to a public node
```

Then in two terminals:

```bash
npm run chain   # chain server on http://127.0.0.1:8787
```

```bash
npm run dev     # game on http://localhost:5173
```

The game is playable without the chain server; the on-chain crate/bounty part then does not run. Point the game at another server with `VITE_CHAIN_API`.

Hosting steps: [docs/DEPLOY.md](docs/DEPLOY.md).

## Tests

```bash
npx vitest run                         # game logic
npm run build                          # type check + production build
cd contracts && npx hardhat test       # contract tests on the FHEVM mock
```

## Credits

All 3D models and textures are CC0 (Quaternius, Poly Haven). Full list: [public/ASSET_CREDITS.md](public/ASSET_CREDITS.md).

# Cipher Gulch

Western FPS deathmatch game where loot and rewards stay sealed until revealed, powered by the Zama Protocol.

Built for the Zama Developer Program, Season 5 (Confidential Gaming). Runs on Ethereum Sepolia. No wallet or signup is needed to play.

**Live demo:** https://dust-deathmatch.vercel.app

## Why FHE matters

A game on a public blockchain has no secrets: every value is readable by everyone. This is what the encryption hides here.

| If the state were public | With Zama FHE |
|---|---|
| Anyone could see what you found in a crate. | The loot is drawn as a ciphertext when you open the crate. Only you can decrypt it during the match. |
| The secret bounty target would be known from the start. | Each round's target is an encrypted random number, revealed after the match ends. |
| Anyone could read your coin balance. | Balances are an ERC-7984 confidential token. Only you can decrypt yours. |
| Whoever runs the server could pick the outcomes. | Randomness is generated on-chain (`FHE.randEuint8`). The server cannot choose or preview it. |

### Why it matters when the opponents are bots

The bots are code running in your browser. They never read the chain, so encryption does not protect you from them. What it does here:

- **The people who share the chain with you cannot read your loot or your money.** The leaderboard is shared by every player; coin amounts, balances and market offers stay private.
- **The server that relays your moves cannot choose, preview or read the outcomes.** Randomness comes from `FHE.randEuint8` on-chain and the values are allowed to you alone.
- **It is the groundwork a multiplayer version needs.** This build has no multiplayer: you play against bots.

## Features

- **Sealed loot crates.** Open a crate in a match and the contract draws its contents with encrypted randomness: a loot tier (guns, sight, ammo, armor vest, damage tonic) plus a hidden number of coins. Your browser decrypts it; nobody else can.
- **Confidential rewards vault.** Crates and finished matches mint GULCH, an ERC-7984 token. The vault shows it locked until you press **Decrypt Vault**. The public leaderboard holds addresses and kills, never amounts.
- **Black market.** Spend GULCH on a cosmetic badge. The dealer's price is drawn on-chain as a ciphertext and your offer is encrypted in your browser, so neither number is ever public. You learn whether it sold, and only you can read what the dealer wanted.
- **Check it yourself, in the game.** **Try to peek as a stranger** asks Zama to decrypt your balance with a brand-new key and shows the refusal. **Verify my crates** reads the KMS-proven results straight from Sepolia after a match.
- **Play first, connect later.** A key made in your browser holds your rewards, so there is no popup mid-game. When you want them in your wallet, press **Claim to my wallet**; they move over still encrypted.
- **Multiple game modes.** Quick Draw (5 minutes, first to 15 kills), Deathmatch (10 minutes, first to 30), High Noon (15 minutes, first to 50).
- **On-chain fairness.** After a match, each opened crate's roll is published with a Zama KMS proof that the contract checks on-chain.
- **Secret bounty.** Each match has three rounds with a hidden target each. After the match the targets are revealed and the result screen shows who hunted them. Each kill you made on that round's target pays 10 to 25 GULCH, at an encrypted random rate. You sign your kill counts before the targets are opened, and `DustArena` checks on-chain that they are still sealed, so the numbers cannot be written to fit.
- **Daily vault.** A daily login reward and a 50-coin vault crate that grants a perk for your next match, with its own encrypted balance, separate from GULCH.

## How it works

**Opening a crate**

1. You press F at a crate. Your browser key signs "open crate N in match M".
2. The game server relays it and pays the gas. `DustArena.openCrate` draws the roll and the coins as ciphertexts, allows only you to decrypt them, and mints the coins to you.
3. Your browser asks the Zama relayer to user-decrypt the two values, and the loot drops. On Sepolia this took about 25 seconds in testing.

**Finishing a match**

1. Your key signs the result. `DustArena.settleMatch` adds your kills to the public leaderboard and mints an encrypted reward: 5 per kill, 3 per headshot, plus a hidden random bonus of 0 to 63.
2. The match's crate rolls become publicly decryptable, and the server submits each one with its proof (`revealCrate`).
3. You decrypt the reward from the result screen, or later from the vault.

```
Browser (game)  ──signed request──▶  Game server (relays, pays gas)  ──tx──▶  DustArena / DustCoin on Sepolia
      │                                                                              │
      └──────────────── user decryption (only your key) ──▶  Zama relayer + KMS  ◀───┘
```

**Buying on the black market**

1. Your browser encrypts your offer. Your key signs it, together with a claim that lets the market take your balance for the length of one transaction.
2. `BlackMarket.makeOffer` receives the balance, draws the dealer's price (`floor + FHE.randEuint8`), compares the two ciphertexts and returns everything except what you paid, all in one transaction.
3. Only the sold / not sold bit is made public, and it is accepted on-chain with a KMS proof (`settleOffer`). You user-decrypt the dealer's price and what you paid.

| Badge | Dealer's hidden price |
|---|---|
| Outlaw | 30 to 93 |
| Marshal | 80 to 143 |
| Legend | 200 to 263 |

A new price is drawn for every offer, so a refused offer tells you nothing about the next one. Badges are cosmetic.

### Published odds

The crate roll is uniform in [0, 128):

| Roll | Tier | Chance | Coins (plus a hidden 0 to 15) |
|---|---|---|---|
| 0–63 | Common | 50.00 % | 10 |
| 64–95 | Armor | 25.00 % | 20 |
| 96–119 | Rare | 18.75 % | 40 |
| 120–127 | Legendary | 6.25 % | 100 |

The secret bounty of each round is `roll % playerCount`, with the roll uniform in [0, 256).

## Contracts

| Contract | What it does | In the live game |
|---|---|---|
| `DustArena` | Sealed crates, the reward for a finished match, the public leaderboard, and moving your coins to a wallet. Creates `DustCoin`. | Yes: every crate, match reward, leaderboard and claim |
| `DustLoot` | Draws the three encrypted bounty targets when a match starts and reveals them when it ends. It can also run crates with a public reveal. | Yes: every on-chain match starts and ends here (its match id is the one `DustArena` uses, and `DustArena` reads its targets to pay the bounty). Its crates are only the fallback if a sealed crate fails |
| `DustVault` | Daily login coins and the lobby's vault crate, with its own encrypted balance. | Yes: the daily reward and vault crate in the lobby |
| `BlackMarket` | Sealed offers for three cosmetic badges against the dealer's hidden price. | Yes: the Black market in the lobby |

Network: **Sepolia** (chain id 11155111)

| Contract | Address | What is encrypted |
|---|---|---|
| `DustArena` | [`0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F`](https://sepolia.etherscan.io/address/0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F) | Crate rolls, crate coins, match rewards, the bounty rate and bonus |
| `DustCoin` (ERC-7984) | [`0xB677b2847563E5B79dF8025B3712E86aCc5191eC`](https://sepolia.etherscan.io/address/0xB677b2847563E5B79dF8025B3712E86aCc5191eC) | Balances, transfer amounts, total supply |
| `DustLoot` | [`0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219`](https://sepolia.etherscan.io/address/0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219) | Secret bounty rolls (and crate rolls if `DustArena` is unreachable) |
| `BlackMarket` | [`0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456`](https://sepolia.etherscan.io/address/0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456) | Offers, the dealer's price, the amount paid |
| `DustVault` | [`0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17`](https://sepolia.etherscan.io/address/0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17) | Daily login coins and their balance |

`DustArena`, `DustCoin` and `BlackMarket` source is verified on Sourcify: [DustArena](https://repo.sourcify.dev/11155111/0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F), [DustCoin](https://repo.sourcify.dev/11155111/0xB677b2847563E5B79dF8025B3712E86aCc5191eC), [BlackMarket](https://repo.sourcify.dev/11155111/0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456).

Source: [contracts/contracts](contracts/contracts). Function reference: [contracts/README.md](contracts/README.md). Deployment history: [contracts/DEPLOYMENTS.md](contracts/DEPLOYMENTS.md).

### What is public, and what you have to trust

- Kills, matches played, and the fact that a crate was opened are public on purpose.
- Once a match is settled its crate tiers are public, so an observer can estimate roughly what you earned. The exact amounts stay hidden behind the random bonuses.
- On the black market, who made an offer, for which badge, and whether it sold are public. So a sale tells an observer only that the buyer paid at least the badge's lowest price.
- A claim whose receiver is a contract (the black market) can only be sent by that contract, so nobody can front-run it. Claims to a wallet can be relayed by anyone, but the coins only go where you signed. A contract wallet such as a Safe cannot receive a claim; a normal wallet, including one delegated under EIP-7702, can.
- **Kill and headshot counts come from the game client.** A chain cannot watch a browser, so a modified client can lie about them. The contract caps them at 50 and accepts each match once. They are visible in the transaction data. The same goes for how many of them were on each player, which the bounty bonus uses: a modified client cannot aim them, because the targets are still sealed when they are signed, but it earns a bonus on kills it made up.
- Anyone can ask the server to end a match by its number. That opens its targets early and costs that player the bounty bonus (never the match reward).
- The game server makes farming slow, not impossible: it refuses a result that arrives sooner than the match could have been played, paces crate opens, and caps matches, crates and rewarded kills per IP address. A script can still earn about what a fast player earns, several IP addresses raise the caps, and the counters reset when the server restarts. These rules live in the server, not in the contracts.
- The server holds the operator key, pays gas and decides which requests to relay, so it can refuse or delay you. In `DustArena`, `DustVault` and `BlackMarket` it cannot act in your name (each request needs your signature) and it cannot decrypt your values. In `DustLoot` it alone starts, opens and ends matches, but cannot choose what is inside.
- If the chain or relayer is unavailable, the game keeps working and labels those results as not verified.

## How to run and demo

### Play

1. Open the demo and press **Start match**. WASD to move, mouse to aim and shoot, F to open a crate. Touch controls appear on phones.
2. Walk up to a glowing crate and press F. The panel on the right shows each step: sealed, drawn, decrypted for you.
3. Finish the match and press **Decrypt my reward**.

### Decrypt your vault

1. In the lobby, open **Zama vault**.
2. Under **Everyone can see** are your rank, kills and matches. Under **Only you can see** the balance is locked.
3. Press **Decrypt Vault**. The value is decrypted in your browser through the Zama relayer.
4. Optional: press **Claim to my wallet** (MetaMask or similar) to move the coins to your own address.

### Check fairness

1. The match result screen links your crate and reward transactions on Sepolia Etherscan.
2. Opening a crate emits `SealedCrateOpened`, which carries only ciphertext handles.
3. After the match the server calls `revealCrate` for each opened crate, which emits `CrateRevealed` with the roll and tier. Compare them with the odds table above, or call `tierOf(roll)` on the contract.
4. `revealCrate` succeeds only because `FHE.checkSignatures` accepted the KMS proof for that exact ciphertext. A made-up value reverts ([test](contracts/test/DustArena.ts)).

### Black market

1. Finish a match so you have coins, then open **Zama vault** in the lobby.
2. Pick a badge, type an offer and press **Send sealed**. The panel shows the only thing the chain sees: a ciphertext handle.
3. After about a minute it says sold or no deal, and what the dealer wanted (decrypted for you alone).

### Run locally

Requires Node 20+.

```bash
npm install
npm --prefix contracts install
```

Create `.env` in the repo root (it is gitignored):

```
PRIVATE_KEY=0x...            # Sepolia test wallet with a little test ETH
SEPOLIA_RPC_URL=https://...  # optional, defaults to a public node
```

The chain server only works with the contracts' operator key. With your own wallet, deploy your own contracts first (below).

Then in two terminals:

```bash
npm run chain   # chain server on http://127.0.0.1:8787
```

```bash
npm run dev     # game on http://localhost:5173
```

The game is playable without the chain server. Point it at another server with `VITE_CHAIN_API`.

### Deploy to Sepolia

```bash
cd contracts
npx hardhat test          # contract tests on the FHEVM mock
npm run deploy:sepolia    # DustLoot, DustVault, DustArena (which creates DustCoin) and BlackMarket
```

Set `DUSTLOOT_ADDRESS`, `DUSTVAULT_ADDRESS`, `DUSTARENA_ADDRESS` and `BLACKMARKET_ADDRESS` on the chain server's host (see [docs/DEPLOY.md](docs/DEPLOY.md)). The deployer becomes the owner and the operator; the owner can move the operator role to a new key with `setOperator`.

### Tests

```bash
npx vitest run                     # game logic
npm run build                      # type check and production build
cd contracts && npx hardhat test   # contracts
```

## Frontend interaction example

The pattern the game uses (full code in [src/chain/arena.ts](src/chain/arena.ts) and [src/chain/fheDecrypt.ts](src/chain/fheDecrypt.ts)):

```ts
import { AbiCoder, getBytes, id, keccak256 } from 'ethers'

// 1. The player signs the exact action
const coder = AbiCoder.defaultAbiCoder()
const params = keccak256(coder.encode(['uint256', 'uint256'], [matchId, crateIndex]))
const digest = keccak256(coder.encode(
  ['bytes32', 'address', 'uint256', 'address', 'bytes32'],
  [id('DustArena.openCrate'), ARENA, 11155111, player.address, params],
))
const signature = await player.signMessage(getBytes(digest))

// 2. The operator (game server) sends it
await (await arena.openCrate(player.address, matchId, crateIndex, signature)).wait()
const { roll, coins } = await arena.getCrate(player.address, matchId, crateIndex)

// 3. Only the player can decrypt, with the Zama relayer SDK
const { publicKey, privateKey } = fhe.generateKeypair()
const start = Math.floor(Date.now() / 1000)
const eip712 = fhe.createEIP712(publicKey, [ARENA], start, 1)
const permit = await player.signTypedData(
  eip712.domain,
  { UserDecryptRequestVerification: [...eip712.types.UserDecryptRequestVerification] },
  eip712.message,
)
const clear = await fhe.userDecrypt(
  [{ handle: roll, contractAddress: ARENA }, { handle: coins, contractAddress: ARENA }],
  privateKey, publicKey, permit.replace(/^0x/, ''), [ARENA], player.address, start, 1,
)
```

## Tech stack

- **Contracts:** Solidity 0.8.27, Zama Protocol (`@fhevm/solidity` 0.11.1), OpenZeppelin Confidential Contracts 0.5.3 (ERC-7984), Hardhat
- **Frontend:** React 19, TypeScript, Vite, Three.js with React Three Fiber, Rapier physics, Tailwind CSS
- **Decryption:** `@zama-fhe/relayer-sdk` in the browser
- **Hosting:** Vercel (game), Render (chain server)

## Credits

All 3D models and textures are free-licence assets. Full list: [public/ASSET_CREDITS.md](public/ASSET_CREDITS.md).

# Contracts

Sepolia addresses: [DEPLOYMENTS.md](DEPLOYMENTS.md).

| Contract | Job |
|---|---|
| `DustArena.sol` | Sealed loot crates, confidential match rewards, public kill leaderboard, claim to wallet |
| `DustCoin.sol` | GULCH, the ERC-7984 confidential token that `DustArena` mints |
| `DustLoot.sol` | Secret bounty, and publicly revealed crates as a fallback |
| `DustVault.sol` | Daily login coins, player-signed and player-decrypted |
| `BlackMarket.sol` | Sealed offers for cosmetic badges, paid in GULCH |

## DustArena and DustCoin

| Value | Visibility | Why |
|---|---|---|
| Crate roll | Encrypted, only the opener; public with a KMS proof after the match | Nobody should know your loot while you play, and anyone should be able to check it afterwards |
| Crate coins, match reward, balance | Encrypted, only the player | A public balance tells everyone who is rich |
| Kills, matches, which crates were opened | Public | The leaderboard |
| Bounty rate and bonus | Encrypted, only the player can read the bonus | Same reason as any reward |
| Kills per player per round (the bounty kill map) | Public, signed before the targets open | The contract counts the hits from it |

| Function | Who | What |
|---|---|---|
| `openCrate(player, matchId, index, signature)` | operator, with the player's signature | Draws roll and coins with FHE randomness, mints the coins |
| `settleMatch(player, matchId, kills, headshots, bountyKills, signature)` | operator, with the player's signature | Updates the leaderboard, mints the encrypted reward, makes that match's crate rolls publicly decryptable |
| `payBounty(player, matchId)` | anyone, after `DustLoot` reveals the targets, once | Mints 10 to 25 coins (hidden rate) for each kill on a round's target |
| `revealCrate(player, matchId, index, clearRoll, proof)` | anyone, after settlement | Checks the KMS proof and publishes the tier |
| `claim(from, to, deadline, signature)` | anyone holding `from`'s signature; only `to` itself when `to` is a contract | Moves all of `from`'s coins to `to`, still encrypted |
| `setOperator(address)` | owner | Rotates the game server key |

Deploy: `npx hardhat deploy --network sepolia --tags DustArena` (takes the `DustLoot` address from `DUSTLOOT_ADDRESS` or its deployment record; check `loot()` afterwards). Tests: `test/DustArena.ts`.

## BlackMarket

| Value | Visibility |
|---|---|
| Offer, dealer's price, amount paid, balance | Encrypted, only the buyer |
| Who offered, which badge, sold or not | Public |

| Function | Who | What |
|---|---|---|
| `makeOffer(request)` | operator, with the player's offer and claim signatures | Takes the balance, draws the price, compares, returns the change, makes the sold bit publicly decryptable |
| `settleOffer(id, clearWon, proof)` | anyone | Checks the KMS proof, records the sale and the badge |
| `floorPrice(item)`, `getOffer`, `offerCount`, `badges`, `pending` | view | Read state |

It uses the existing `DustArena` claim, so the arena and the token are unchanged. Deploy: `npx hardhat deploy --network sepolia --tags BlackMarket` (needs a `DustArena` deployment record). Tests: `test/BlackMarket.ts`, `test/marketRoute.ts`.

# DustLoot

`contracts/DustLoot.sol` — confidential loot for Dust Deathmatch, built on Zama FHEVM (`@fhevm/solidity`).
Sepolia address: see [DEPLOYMENTS.md](DEPLOYMENTS.md).

## API

| Function | Who | What |
|---|---|---|
| `startMatch(crateCount, playerCount, bountyRounds)` | operator | Draws every crate roll (`FHE.randEuint8(128)`) and bounty roll (`FHE.randEuint8()`) for a new match. All stay encrypted. Returns `matchId`. Limits: 1–32 crates, 2–16 players, 0–10 rounds. |
| `openCrate(matchId, crateIndex)` | operator | Marks one crate opened and makes its roll publicly decryptable. |
| `revealCrate(matchId, crateIndex, abiEncodedClearRoll, decryptionProof)` | anyone | Submits the decrypted roll plus the KMS proof. Contract checks it with `FHE.checkSignatures`, then stores `crateTier`. |
| `endMatch(matchId)` | operator | Makes all bounty rolls publicly decryptable. |
| `revealBounties(matchId, abiEncodedClearRolls, decryptionProof)` | anyone | Same as above for the bounty rolls; stores `roll % playerCount` per round. |
| `tierOf(roll)` | view | Published odds table. |
| `getCrateHandle`, `getBountyHandles`, `getBountyPlayers`, `matches`, `crateOpened`, `crateTier` | view | Read state. |

Odds (roll r in [0,128)): r<64 Common 50%, r<96 Armor 25%, r<120 Rare 18.75%, else Legendary 6.25%.

## Events

- `MatchStarted(matchId, crateCount, playerCount, bountyRounds)`
- `CrateOpened(matchId, crateIndex, roll /* encrypted handle */)`
- `CrateRevealed(matchId, crateIndex, roll, tier)`
- `MatchEnded(matchId, bountyRolls /* handles */)`
- `BountiesRevealed(matchId, players)`

## Reveal flow

1. `startMatch` → rolls exist only as ciphertext handles. Nobody, the operator included, can read them.
2. Player opens crate in-game → server calls `openCrate` → `FHE.makePubliclyDecryptable(roll)`.
3. Anyone asks the Zama relayer/KMS for a public decryption of that handle and gets `(clearValue, proof)`.
4. Anyone calls `revealCrate` with those; the contract verifies the KMS signatures against the stored handle, so a fake value reverts.
5. Same for bounties after `endMatch`.

## Security notes

- **Operator chooses when, never what.** All rolls are fixed by on-chain FHE randomness at `startMatch`, before play. The operator can only decide which crate to open and when to end the match.
- **No trust in the revealer.** `checkSignatures` binds the clear value to the exact ciphertext handle; a wrong roll or proof reverts (`BadClearValues` / signature error).
- **Each crate/bounty set reveals once** (`AlreadyOpened`, `AlreadyRevealed`, `AlreadyEnded`).
- Known limit: the operator could decline to open a crate it dislikes. It still cannot see the roll before opening, so it has no information to act on.
- The operator key stays on the chain server (`scripts/server.ts`), never in the browser.

## Commands

```bash
npm install
npx hardhat test                       # local FHEVM mock
npm run deploy:sepolia                 # needs PRIVATE_KEY in ../.env
npm run smoke:sepolia                  # one match end-to-end on Sepolia
npm run server:sepolia                 # chain server for the game
```

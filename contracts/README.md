# DustLoot contract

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

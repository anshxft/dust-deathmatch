# Deployments

## Sepolia (chainId 11155111)

| Contract | Address | Deployed |
|---|---|---|
| DustLoot | [`0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219`](https://sepolia.etherscan.io/address/0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219) | 2026-11-18, tx `0xefdea68dea3c412ce6c021136a336f84c438bb2b3f4206e67c6495e5f35071f2` |

Operator (game server test wallet): `0x57f31C0eF081eF30d8958540aC43dE3047e2EB2F`

### End-to-end check (scripts/smoke.ts)

1. `startMatch(2, 10, 1)` → match 1, tx `0x6d98dc437c2e4cfabfdc45cd773eb39608bd8e000693079a906206f1e6416076`
2. `openCrate(1, 0)` → tx `0x8f59d7d30b10b668888c7803f92732d83f03d1f7c8164ed94fb7d5077c0eca54`
3. Relayer `publicDecrypt` → roll 79
4. `revealCrate` verified the KMS proof on-chain → tier 2 (Armor), tx `0x1a81e6f434846c01fd651dc9b0e4128e886ad23e34be02f0abf72a3ce9f1f111`

Re-run: `npx hardhat run scripts/smoke.ts --network sepolia`

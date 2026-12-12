# Deployments

## Sepolia (chainId 11155111)

| Contract | Address | Deployed |
|---|---|---|
| DustArena (sealed crates, match rewards, bounty bonus) | [`0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F`](https://sepolia.etherscan.io/address/0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F) | 2026-12-12, tx `0x602e535652a8b64a866fdd464cf191406585356f279e9515aedae6a3f636960b` |
| DustCoin (ERC-7984, created by DustArena) | [`0xB677b2847563E5B79dF8025B3712E86aCc5191eC`](https://sepolia.etherscan.io/address/0xB677b2847563E5B79dF8025B3712E86aCc5191eC) | same tx |
| BlackMarket (sealed offers) | [`0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456`](https://sepolia.etherscan.io/address/0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456) | 2026-12-12, tx `0x2bf9ae1ceef8988b184b6b71a315b66c343775b6dcff75a3eb73d8cd5d33145b` |
| DustLoot | [`0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219`](https://sepolia.etherscan.io/address/0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219) | 2026-11-18, tx `0xefdea68dea3c412ce6c021136a336f84c438bb2b3f4206e67c6495e5f35071f2` |
| DustVault v2 (player-signed, player-decrypted coins) | [`0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17`](https://sepolia.etherscan.io/address/0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17) | 2026-11-22, tx `0x5b6861053e15d1e8c31e5040486ab2ac034b6878015f0d6fefc37e6cd608d067` |
| DustVault v1 (retired: operator-held ids) | [`0x5eb0C83Ad703da94885B7875f0AE2DaAbCAbB1a4`](https://sepolia.etherscan.io/address/0x5eb0C83Ad703da94885B7875f0AE2DaAbCAbB1a4) | superseded by v2 |
| DustArena v2, retired (no bounty bonus) | [`0x7a1188aDEa9400d72d5D89CA11F5Ccf99Ac24827`](https://sepolia.etherscan.io/address/0x7a1188aDEa9400d72d5D89CA11F5Ccf99Ac24827) | 2026-12-12, tx `0x8948bc96c1b5f66c4c424505c41afacffc5054e5f77a542961002114a973299f` |
| DustCoin v2, retired (ERC-7984) | [`0x737fba13a348d322b37DF91b33e00A9A12ed68F4`](https://sepolia.etherscan.io/address/0x737fba13a348d322b37DF91b33e00A9A12ed68F4) | same tx |
| BlackMarket v2, retired (sealed offers) | [`0x0a02eb350fAc2EE028FA405EeEc08708fD378fae`](https://sepolia.etherscan.io/address/0x0a02eb350fAc2EE028FA405EeEc08708fD378fae) | 2026-12-12, tx `0x86801e32e14d3803ec3aaeccf1fd675b9a78f0ceefe50e797424da84378aa873` |
| DustArena v1, retired (sealed crates, match rewards) | [`0x6ff4db2B1B4123D3744C62b3f60DfFe3C7ADa4E1`](https://sepolia.etherscan.io/address/0x6ff4db2B1B4123D3744C62b3f60DfFe3C7ADa4E1) | 2026-12-11, tx `0x097dd7b68e9886f6ee50429fd8960f32d735b4430f2559e6c6209b8ae2a4aab9` |
| DustCoin v1, retired (ERC-7984, created by DustArena) | [`0x94434edb23a5c8c472Fc1850f6e820Aaeea3A103`](https://sepolia.etherscan.io/address/0x94434edb23a5c8c472Fc1850f6e820Aaeea3A103) | same tx |
| BlackMarket v1, retired (sealed offers) | [`0xe6807E8dF9AFF82c3A9ff966f6e0C5ed5697F4E7`](https://sepolia.etherscan.io/address/0xe6807E8dF9AFF82c3A9ff966f6e0C5ed5697F4E7) | 2026-12-12, tx `0x8b22e65a18605cd8f9e2494f37d5d26910ee7d03d87cf47ccbc7d7cc926ee5be` |

Operator (game server test wallet): `0x57f31C0eF081eF30d8958540aC43dE3047e2EB2F`

### v3 end-to-end check (2026-12-12, script with the Zama relayer SDK, chain server run locally)

Match 59. Sealed crate opened and user-decrypted (32 coins); settled with 27 kills and a kill map; the server revealed the targets by itself and paid the bounty (tx `0x1848f6bc623d8a4a8d07a44f517fcbedc896d39cef243315924db7fea43edb2f`, 2 hits, 34 coins, 1,086,429 gas); front-run of the market claim refused; offer, change and guest-to-wallet claim all passed.

### v2 end-to-end check (2026-12-12, script with the Zama relayer SDK, chain server run locally)

Match 54. Sealed crate opened and user-decrypted (roll 125, 115 coins, tx `0x40dcb8ac2767dce6b845b8ba32c279ad24641ef194ef47cba4031987250da3a7`); settled with 15 kills (tx `0x31970c2bb2101a6b7765eea2d49cedbc9c0311a19cfd4370ba7a8c37e51f0279`), balance 196; a stranger's attempt to submit the market claim reverted `NotReceiver`; offer of 100 for Outlaw sold against a price of 55, balance 96; claim moved 96 to a fresh wallet key (tx `0x4b654338ee1c2658d4562cb41d4b491665924c863c0e87591d4c5f6b7813a17c`), which alone decrypted it.

### BlackMarket end-to-end check (2026-12-12, in the browser, chain server run locally)

Guest key `0x630742b28e8277dE70Ec3d7163fBd0a2BEB0db2c`, balance 77 before.

1. Offer of 70 for Outlaw: not sold, dealer's price decrypted as 72, balance still 77. txs `0x8c7e85752cd5be6669b34e73526c681b29b9d88db28d9177c172608e19ca10bc`, `0xbbe712b043b802c744377716f0eea431546dfd1afe4ae807aeff7fded5441eae`
2. Offer of 75: sold, badge recorded, balance 2. txs `0xf1368c3e9b2f23fbb990ced9d3317c98b1abf57e39150b6ec297f8135b6b6687`, `0xbfa9e505bcd795d159431f3de5cd197e302960aefc44695a3caa09e51e176f20`

### DustArena end-to-end check (2026-12-11, in the browser, chain server run locally)

Guest key `0x1D12AE221e66615DA16F3C35a5F7d8CEc9eF4Df2`, match 43.

1. Sealed crate opened and user-decrypted in the page: roll 37 (Common), 13 coins, about 24 s. tx `0x0551b9c71100540552f0e6ad5fcb5d05e0c7345a71be54be6cd7b917780b8fed`
2. Match settled with 30 kills; reward decrypted in the page: 226 coins. tx `0xa4980f1aa742ce21195e7c0be16e7f9daa414d16dfbc91537037df4d771a6739`
3. Vault decrypted the balance: 239 coins (13 + 226). Leaderboard showed rank 1, 30 kills.
4. After settlement the crate's roll was revealed on-chain with its KMS proof (tier 1).
5. Claim moved the balance to a fresh wallet key, which alone decrypted 239. tx `0x31005a52e22b7ce5cf89af6e26e15c1a171105f0fae00063eb1efce0cb950e60`

### End-to-end check (scripts/smoke.ts)

1. `startMatch(2, 10, 1)` → match 1, tx `0x6d98dc437c2e4cfabfdc45cd773eb39608bd8e000693079a906206f1e6416076`
2. `openCrate(1, 0)` → tx `0x8f59d7d30b10b668888c7803f92732d83f03d1f7c8164ed94fb7d5077c0eca54`
3. Relayer `publicDecrypt` → roll 79
4. `revealCrate` verified the KMS proof on-chain → tier 2 (Armor), tx `0x1a81e6f434846c01fd651dc9b0e4128e886ad23e34be02f0abf72a3ce9f1f111`

Re-run: `npx hardhat run scripts/smoke.ts --network sepolia`

### DustVault v2 end-to-end check (2026-11-22, through the chain server)

1. Fresh guest key `0x806480Be32b28cd0A9B598f45FE9daac48025170` signs a daily claim; a request signed by another key is refused by the server (400, no gas spent).
2. Server relays `claimDaily(player, deadline, signature)` → tx `0x15dd6d61ee05c0a292343490eeca370065e9fbf0b8f1c69e27381a307892108f`, streak 1, nonce 0 → 1.
3. The player alone user-decrypts its balance through the Zama relayer → 30 coins (daily amount 30).
4. In the game lobby (browser, Zama SDK WebAssembly): claim → +51 coins decrypted in the page; crate → Rare, balance 51 → 1.

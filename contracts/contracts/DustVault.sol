// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, ebool, euint8, euint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * @title DustVault
 * @notice Lobby-side rewards for Dust Deathmatch, kept confidential with FHE.
 *
 *  - Daily login: once per UTC day a player claims coins = base + streak bonus + an encrypted random bonus.
 *    The bonus is drawn on-chain and stays hidden until the claim is made publicly decryptable.
 *  - Coin balances are encrypted (euint32). Nobody can read another player's balance; only the operator
 *    (the game server that sponsors gas) may decrypt it to show the player their own coins.
 *  - Vault crates: spending coins on a crate is checked homomorphically (balance >= price) so the balance is
 *    never revealed, not even to decide whether the purchase succeeds. The crate roll is FHE-random; the
 *    result is made publicly decryptable and anyone can submit it with the KMS proof, which the contract checks.
 *
 *  Players have no wallets: the operator acts for an opaque player id (hash of a secret kept in the browser).
 *
 *  Crate result r: 255 = not enough coins (nothing spent); otherwise r in [0, 128) with the published odds
 *    r <  64 -> Common    (50.00 %)
 *    r <  96 -> Rare      (25.00 %)
 *    r < 120 -> Epic      (18.75 %)
 *    else    -> Legendary ( 6.25 %)
 */
contract DustVault is ZamaEthereumConfig {
    uint32 public constant DAILY_BASE = 20;
    uint32 public constant STREAK_STEP = 10;
    uint8 public constant STREAK_CAP = 7;
    /// @notice Hidden daily bonus is drawn in [0, DAILY_BONUS_RANGE).
    uint8 public constant DAILY_BONUS_RANGE = 32;
    uint32 public constant CRATE_PRICE = 50;
    uint8 public constant ROLL_RANGE = 128;
    uint8 public constant NOT_ENOUGH = 255;

    uint8 public constant TIER_NONE = 0;
    uint8 public constant TIER_COMMON = 1;
    uint8 public constant TIER_RARE = 2;
    uint8 public constant TIER_EPIC = 3;
    uint8 public constant TIER_LEGENDARY = 4;
    /// @notice Stored tier for a revealed crate the player could not afford.
    uint8 public constant TIER_UNAFFORDABLE = 5;

    struct Player {
        uint32 lastDay;
        uint8 streak;
        bool exists;
    }

    struct CrateRequest {
        bytes32 player;
        bool revealed;
        uint8 tier;
    }

    address public immutable operator;
    uint256 public crateCount;

    mapping(bytes32 player => Player) public players;
    mapping(bytes32 player => euint32) private coins;
    mapping(bytes32 player => euint32) private lastDaily;
    mapping(uint256 requestId => CrateRequest) public crates;
    mapping(uint256 requestId => euint8) private crateResults;

    event DailyClaimed(bytes32 indexed player, uint32 day, uint8 streak, euint32 amount);
    event CrateRequested(uint256 indexed requestId, bytes32 indexed player, euint8 result);
    event CrateRevealed(uint256 indexed requestId, bytes32 indexed player, uint8 result, uint8 tier);

    error NotOperator();
    error AlreadyClaimedToday();
    error UnknownPlayer();
    error BadIndex();
    error AlreadyRevealed();

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    constructor() {
        operator = msg.sender;
    }

    function today() public view returns (uint32) {
        return uint32(block.timestamp / 1 days);
    }

    /// @notice Grants today's login reward. Streak grows on consecutive days (capped) and resets after a gap.
    function claimDaily(bytes32 player) external onlyOperator {
        Player storage p = players[player];
        uint32 day = today();
        if (p.exists && p.lastDay == day) revert AlreadyClaimedToday();

        uint8 streak = p.exists && p.lastDay + 1 == day ? p.streak + 1 : 1;
        if (streak > STREAK_CAP) streak = STREAK_CAP;

        euint32 bonus = FHE.asEuint32(FHE.randEuint8(DAILY_BONUS_RANGE));
        euint32 amount = FHE.add(bonus, DAILY_BASE + STREAK_STEP * (uint32(streak) - 1));
        euint32 balance = p.exists ? FHE.add(coins[player], amount) : amount;

        players[player] = Player(day, streak, true);
        _storeBalance(player, balance);
        FHE.allowThis(amount);
        FHE.makePubliclyDecryptable(amount);
        lastDaily[player] = amount;
        emit DailyClaimed(player, day, streak, amount);
    }

    /// @notice Buys a vault crate if (encrypted) balance >= price, without ever revealing the balance.
    function openCrate(bytes32 player) external onlyOperator returns (uint256 requestId) {
        if (!players[player].exists) revert UnknownPlayer();
        euint32 balance = coins[player];
        ebool enough = FHE.ge(balance, CRATE_PRICE);
        _storeBalance(player, FHE.select(enough, FHE.sub(balance, CRATE_PRICE), balance));

        euint8 roll = FHE.randEuint8(ROLL_RANGE);
        euint8 result = FHE.select(enough, roll, FHE.asEuint8(NOT_ENOUGH));
        FHE.allowThis(result);
        FHE.makePubliclyDecryptable(result);

        requestId = ++crateCount;
        crates[requestId] = CrateRequest(player, false, TIER_NONE);
        crateResults[requestId] = result;
        emit CrateRequested(requestId, player, result);
    }

    /// @notice Anyone may submit the decrypted crate result with its KMS proof; the contract verifies it.
    function revealCrate(uint256 requestId, bytes calldata abiEncodedClearResult, bytes calldata decryptionProof) external {
        CrateRequest storage c = crates[requestId];
        if (c.player == bytes32(0)) revert BadIndex();
        if (c.revealed) revert AlreadyRevealed();

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(crateResults[requestId]);
        FHE.checkSignatures(cts, abiEncodedClearResult, decryptionProof);

        uint8 result = abi.decode(abiEncodedClearResult, (uint8));
        c.revealed = true;
        c.tier = tierOf(result);
        emit CrateRevealed(requestId, c.player, result, c.tier);
    }

    /// @notice Published odds table (see contract docs).
    function tierOf(uint8 result) public pure returns (uint8) {
        if (result == NOT_ENOUGH) return TIER_UNAFFORDABLE;
        if (result < 64) return TIER_COMMON;
        if (result < 96) return TIER_RARE;
        if (result < 120) return TIER_EPIC;
        return TIER_LEGENDARY;
    }

    function getBalanceHandle(bytes32 player) external view returns (euint32) {
        return coins[player];
    }

    function getLastDailyHandle(bytes32 player) external view returns (euint32) {
        return lastDaily[player];
    }

    function getCrateHandle(uint256 requestId) external view returns (euint8) {
        if (crates[requestId].player == bytes32(0)) revert BadIndex();
        return crateResults[requestId];
    }

    /// @dev Balances are readable by this contract and by the operator (to show players their own coins).
    function _storeBalance(bytes32 player, euint32 balance) private {
        FHE.allowThis(balance);
        FHE.allow(balance, operator);
        coins[player] = balance;
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, ebool, euint8, euint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * @title DustVault (v2)
 * @notice Lobby-side rewards for Dust Deathmatch, kept confidential with FHE and owned by the player's key.
 *
 *  - Players are addresses: a real wallet (MetaMask) or a key the game generates in the browser.
 *  - Every action is signed by the player and checked here, so a relayer (the game server that sponsors gas)
 *    can carry a request but can never claim, spend or open crates for someone who did not sign it.
 *    Each signature is bound to this contract, the chain, the player's nonce and a deadline (no replays).
 *  - Coin balances and daily amounts are encrypted (euint32) and only the player may decrypt them, in their own
 *    browser, with the Zama relayer (user decryption). Not even the relayer or the deployer can read them.
 *  - Daily login: once per UTC day, coins = base + streak bonus + an encrypted random bonus.
 *  - Vault crates: the purchase is checked homomorphically (balance >= price), so the balance is never revealed.
 *    The roll is FHE-random; the result is made publicly decryptable and anyone can submit it with the KMS
 *    proof, which the contract checks. (A result of 255 does reveal "fewer than 50 coins" - that is the price.)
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

    /// @notice Action tags the player signs (see actionDigest).
    bytes32 public constant ACTION_DAILY = keccak256("DustVault.claimDaily");
    bytes32 public constant ACTION_CRATE = keccak256("DustVault.openCrate");

    /// @dev secp256k1n / 2: signatures with a higher s are malleable copies and are refused.
    uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    struct Player {
        uint32 lastDay;
        uint8 streak;
        bool exists;
    }

    struct CrateRequest {
        address player;
        bool revealed;
        uint8 tier;
    }

    uint256 public crateCount;

    mapping(address player => Player) public players;
    /// @notice Next nonce each player must sign; bumps on every accepted action.
    mapping(address player => uint256) public nonces;
    mapping(address player => euint32) private coins;
    mapping(address player => euint32) private lastDaily;
    mapping(uint256 requestId => CrateRequest) public crates;
    mapping(uint256 requestId => euint8) private crateResults;

    event DailyClaimed(address indexed player, uint32 day, uint8 streak, euint32 amount);
    event CrateRequested(uint256 indexed requestId, address indexed player, euint8 result);
    event CrateRevealed(uint256 indexed requestId, address indexed player, uint8 result, uint8 tier);

    error AlreadyClaimedToday();
    error UnknownPlayer();
    error BadIndex();
    error AlreadyRevealed();
    error Expired();
    error BadSignature();

    function today() public view returns (uint32) {
        return uint32(block.timestamp / 1 days);
    }

    /// @notice The 32-byte message a player signs (EIP-191 personal_sign) to authorise `action` once.
    function actionDigest(bytes32 action, address player, uint256 nonce, uint256 deadline) public view returns (bytes32) {
        return keccak256(abi.encode(action, address(this), block.chainid, player, nonce, deadline));
    }

    /// @notice Grants today's login reward. Streak grows on consecutive days (capped) and resets after a gap.
    function claimDaily(address player, uint256 deadline, bytes calldata signature) external {
        _authorise(ACTION_DAILY, player, deadline, signature);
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
        FHE.allow(amount, player);
        lastDaily[player] = amount;
        emit DailyClaimed(player, day, streak, amount);
    }

    /// @notice Buys a vault crate if (encrypted) balance >= price, without ever revealing the balance.
    function openCrate(address player, uint256 deadline, bytes calldata signature) external returns (uint256 requestId) {
        _authorise(ACTION_CRATE, player, deadline, signature);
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
        if (c.player == address(0)) revert BadIndex();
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

    function getBalanceHandle(address player) external view returns (euint32) {
        return coins[player];
    }

    function getLastDailyHandle(address player) external view returns (euint32) {
        return lastDaily[player];
    }

    function getCrateHandle(uint256 requestId) external view returns (euint8) {
        if (crates[requestId].player == address(0)) revert BadIndex();
        return crateResults[requestId];
    }

    /// @dev Checks the player's one-time signature for `action` and consumes their nonce.
    function _authorise(bytes32 action, address player, uint256 deadline, bytes calldata signature) private {
        if (block.timestamp > deadline) revert Expired();
        uint256 nonce = nonces[player];
        bytes32 digest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", actionDigest(action, player, nonce, deadline)));
        if (player == address(0) || _recover(digest, signature) != player) revert BadSignature();
        nonces[player] = nonce + 1;
    }

    function _recover(bytes32 digest, bytes calldata signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > HALF_N) return address(0);
        return ecrecover(digest, v, r, s);
    }

    /// @dev Only this contract and the player can read a balance.
    function _storeBalance(address player, euint32 balance) private {
        FHE.allowThis(balance);
        FHE.allow(balance, player);
        coins[player] = balance;
    }
}

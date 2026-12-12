// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import { FHE, euint8, euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";
import { ECDSA } from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import { MessageHashUtils } from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import { DustCoin } from "./DustCoin.sol";

/// @dev What the arena reads from {DustLoot}, which draws and reveals each match's secret bounty targets.
interface IBountyMatches {
    function matches(uint256 matchId)
        external
        view
        returns (uint8 crateCount, uint8 playerCount, uint8 bountyRounds, bool ended, bool bountiesRevealed);

    function getBountyPlayers(uint256 matchId) external view returns (uint8[] memory);
}

/**
 * @title DustArena
 * @notice Sealed loot crates and confidential match rewards for Cipher Gulch.
 *
 * What is ENCRYPTED, and why:
 *   - Crate roll (which loot you got). If it were public, rivals would know what you picked up and
 *     anyone could read a crate before acting on it. Only the opener can decrypt it during the match.
 *   - Coins inside a crate, and the coins paid for a match. A public balance tells everyone who is rich.
 *     Only the player can ever decrypt these.
 *
 * What is PUBLIC, on purpose:
 *   - Kills and matches played (the leaderboard), and that a crate was opened.
 *
 * Fairness:
 *   - All randomness is Zama's on-chain FHE randomness, drawn inside {openCrate} / {settleMatch}.
 *     Nobody, including the operator, can pick or preview it.
 *   - After a match is settled its crate rolls become publicly decryptable, and {revealCrate} checks the
 *     KMS proof on-chain. So loot is private while you play and provable afterwards.
 *
 * Trust:
 *   - The operator (game server) pays gas and relays requests. Crates and rewards also need the player's
 *     signature, so the operator cannot act in a player's name.
 *   - Kill counts come from the game client. The chain cannot watch a browser, so it only caps them
 *     ({MAX_KILLS}) and accepts each match once.
 *
 * Published crate odds (roll in [0, 128)) and coins (plus a hidden 0-15 luck bonus):
 *   roll <  64  Common     50.00 %   10 coins
 *   roll <  96  Armor      25.00 %   20 coins
 *   roll < 120  Rare       18.75 %   40 coins
 *   otherwise   Legendary   6.25 %  100 coins
 * Match reward: 5 per kill + 3 per headshot + a hidden 0-63 luck bonus.
 * Bounty reward: 10-25 per kill on that round's secret target. The rate is hidden. The player signs how many
 * kills they made on each player in each round, and the contract takes that only while {DustLoot} has not yet
 * opened the targets, so nobody can write the numbers to fit them.
 */
contract DustArena is ZamaEthereumConfig, Ownable {
    uint8 public constant ROLL_RANGE = 128;
    uint8 public constant CRATE_LUCK_RANGE = 16;
    uint8 public constant MATCH_LUCK_RANGE = 64;
    uint8 public constant MAX_CRATES = 16;
    uint8 public constant MAX_KILLS = 50;
    uint64 public constant COINS_PER_KILL = 5;
    uint64 public constant COINS_PER_HEADSHOT = 3;
    uint64 public constant COINS_PER_BOUNTY_KILL = 10;
    uint8 public constant BOUNTY_LUCK_RANGE = 16;
    /// @dev A kill map is 4 bits for each (round, player index): bit offset (round * 16 + player) * 4.
    uint256 public constant BOUNTY_MAP_ROUNDS = 4;
    uint256 private constant PLAYER_SLOTS = 16;

    bytes32 public constant ACTION_CRATE = keccak256("DustArena.openCrate");
    bytes32 public constant ACTION_SETTLE = keccak256("DustArena.settleMatch");
    bytes32 public constant ACTION_CLAIM = keccak256("DustArena.claim");

    struct Crate {
        euint8 roll;
        euint64 coins;
        bool revealed;
        /// @dev 0 until revealed, then 1 Common, 2 Armor, 3 Rare, 4 Legendary.
        uint8 tier;
    }

    struct Stats {
        uint32 kills;
        uint32 matches;
        uint8 bestKills;
    }

    /// @notice The reward token, deployed by this contract.
    DustCoin public immutable coin;
    /// @notice Where the secret bounty targets live.
    IBountyMatches public immutable loot;
    /// @notice The game server account. Changeable so its key can be rotated.
    address public operator;

    /// @notice Public leaderboard data. Deliberately holds no reward amounts.
    mapping(address player => Stats) public stats;
    /// @notice Next claim nonce a player must sign.
    mapping(address player => uint256) public claimNonces;
    /// @notice True once a player's match has been settled.
    mapping(address player => mapping(uint256 matchId => bool)) public settled;
    /// @notice Bit i is set when crate i of that match was opened.
    mapping(address player => mapping(uint256 matchId => uint16)) public openedCrates;

    mapping(address player => mapping(uint256 matchId => mapping(uint256 index => Crate))) private _crates;
    mapping(address player => euint64) private _lastReward;
    address[] private _roster;
    /// @notice Signed kill map still waiting for its targets to be revealed; 0 when there is nothing to pay.
    mapping(address player => mapping(uint256 matchId => uint256)) public pendingBounty;

    event OperatorChanged(address indexed operator);
    /// @notice The handles are ciphertexts: only `player` can decrypt them.
    event SealedCrateOpened(address indexed player, uint256 indexed matchId, uint256 index, euint8 roll, euint64 coins);
    event MatchSettled(address indexed player, uint256 indexed matchId, uint8 kills, euint64 reward);
    event CrateRevealed(address indexed player, uint256 indexed matchId, uint256 index, uint8 roll, uint8 tier);
    event RewardsClaimed(address indexed from, address indexed to);
    event BountyPaid(address indexed player, uint256 indexed matchId, uint256 hits);

    error NotOperator();
    error BadSignature();
    error Expired();
    error BadCrate();
    error CrateAlreadyOpened();
    error CrateNotOpened();
    error CrateAlreadyRevealed();
    error MatchAlreadySettled();
    error MatchNotSettled();
    error TooManyKills();
    error BadAddress();
    error NotReceiver();
    error NoBounty();
    error BountyNotRevealed();

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    constructor(IBountyMatches bountyMatches) Ownable(msg.sender) {
        if (address(bountyMatches) == address(0)) revert BadAddress();
        loot = bountyMatches;
        operator = msg.sender;
        coin = new DustCoin();
    }

    /// @notice Replaces the game server account.
    function setOperator(address newOperator) external onlyOwner {
        if (newOperator == address(0)) revert BadAddress();
        operator = newOperator;
        emit OperatorChanged(newOperator);
    }

    /**
     * @notice Opens a sealed crate. Draws its loot and coins with FHE randomness, readable only by `player`,
     *         and mints the coins to them.
     * @param signature `player`'s signature over actionDigest(ACTION_CRATE, player, keccak256(abi.encode(matchId, index))).
     */
    function openCrate(address player, uint256 matchId, uint256 index, bytes calldata signature) external onlyOperator {
        _checkSignature(ACTION_CRATE, player, keccak256(abi.encode(matchId, index)), signature);
        if (index >= MAX_CRATES) revert BadCrate();
        if (settled[player][matchId]) revert MatchAlreadySettled();
        uint16 bit = uint16(1 << index);
        if (openedCrates[player][matchId] & bit != 0) revert CrateAlreadyOpened();
        openedCrates[player][matchId] |= bit;

        euint8 roll = FHE.randEuint8(ROLL_RANGE);
        euint64 coins = _crateCoins(roll);
        FHE.allowThis(roll);
        FHE.allow(roll, player);
        FHE.allowThis(coins);
        FHE.allow(coins, player);
        _crates[player][matchId][index] = Crate(roll, coins, false, 0);

        _pay(player, coins);
        emit SealedCrateOpened(player, matchId, index, roll, coins);
    }

    /**
     * @notice Records a finished match on the public leaderboard and mints its encrypted reward.
     *         The match's crate rolls become publicly verifiable from this point.
     * @param bountyKills Kills per (round, player index), 4 bits each. Kept for {payBounty} only while the
     *        match's targets are still sealed; otherwise ignored, and the kills are paid all the same.
     * @param signature `player`'s signature over
     *        actionDigest(ACTION_SETTLE, player, keccak256(abi.encode(matchId, kills, headshots, bountyKills))).
     */
    function settleMatch(
        address player,
        uint256 matchId,
        uint8 kills,
        uint8 headshots,
        uint256 bountyKills,
        bytes calldata signature
    ) external onlyOperator {
        _checkSignature(ACTION_SETTLE, player, keccak256(abi.encode(matchId, kills, headshots, bountyKills)), signature);
        if (kills > MAX_KILLS || headshots > kills) revert TooManyKills();
        if (settled[player][matchId]) revert MatchAlreadySettled();
        settled[player][matchId] = true;
        if (bountyKills != 0) _keepBounty(player, matchId, kills, bountyKills);

        Stats storage s = stats[player];
        if (s.matches == 0) _roster.push(player);
        s.matches += 1;
        s.kills += kills;
        if (kills > s.bestKills) s.bestKills = kills;

        uint64 earned = COINS_PER_KILL * kills + COINS_PER_HEADSHOT * headshots;
        euint64 reward = FHE.add(FHE.asEuint64(FHE.randEuint8(MATCH_LUCK_RANGE)), earned);
        FHE.allowThis(reward);
        FHE.allow(reward, player);
        _lastReward[player] = reward;
        _pay(player, reward);

        uint16 opened = openedCrates[player][matchId];
        for (uint256 i = 0; i < MAX_CRATES; i++) {
            if (opened & (1 << i) != 0) FHE.makePubliclyDecryptable(_crates[player][matchId][i].roll);
        }
        emit MatchSettled(player, matchId, kills, reward);
    }

    /**
     * @notice Once the targets are revealed, mints a hidden 10-25 coins for each kill made on a round's target.
     *         Anyone may call it: the coins only ever go to `player`.
     */
    function payBounty(address player, uint256 matchId) external {
        uint256 map = pendingBounty[player][matchId];
        if (map == 0) revert NoBounty();
        uint8[] memory targets = loot.getBountyPlayers(matchId);
        if (targets.length == 0) revert BountyNotRevealed();
        delete pendingBounty[player][matchId];

        uint64 hits;
        for (uint256 round = 0; round < targets.length && round < BOUNTY_MAP_ROUNDS; round++) {
            if (targets[round] < PLAYER_SLOTS) hits += uint64((map >> ((round * PLAYER_SLOTS + targets[round]) * 4)) & 15);
        }
        if (hits != 0) {
            euint64 rate = FHE.add(FHE.asEuint64(FHE.randEuint8(BOUNTY_LUCK_RANGE)), COINS_PER_BOUNTY_KILL);
            euint64 bonus = FHE.mul(rate, hits);
            FHE.allowThis(bonus);
            FHE.allow(bonus, player);
            _pay(player, bonus);
        }
        emit BountyPaid(player, matchId, hits);
    }

    /// @notice After settlement anyone may publish a crate's roll with its KMS proof; the proof is checked here.
    function revealCrate(
        address player,
        uint256 matchId,
        uint256 index,
        bytes calldata abiEncodedClearRoll,
        bytes calldata decryptionProof
    ) external {
        if (!settled[player][matchId]) revert MatchNotSettled();
        if (index >= MAX_CRATES || openedCrates[player][matchId] & (1 << index) == 0) revert CrateNotOpened();
        Crate storage c = _crates[player][matchId][index];
        if (c.revealed) revert CrateAlreadyRevealed();

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(c.roll);
        FHE.checkSignatures(cts, abiEncodedClearRoll, decryptionProof);

        uint8 roll = abi.decode(abiEncodedClearRoll, (uint8));
        c.revealed = true;
        c.tier = tierOf(roll);
        emit CrateRevealed(player, matchId, index, roll, c.tier);
    }

    /**
     * @notice Moves all coins earned by `from` (for example a guest key) to `to` (their wallet), still encrypted.
     *         Anyone may relay a claim to a wallet. When `to` is a contract (such as {BlackMarket}) only that
     *         contract may send it, so nobody can submit its signature first and strand the coins there.
     * @dev An EOA delegated under EIP-7702 has code but is still a wallet, so it is treated as one.
     * @param signature `from`'s signature over
     *        actionDigest(ACTION_CLAIM, from, keccak256(abi.encode(to, claimNonces[from], deadline))).
     */
    function claim(address from, address to, uint256 deadline, bytes calldata signature) external {
        if (block.timestamp > deadline) revert Expired();
        if (to == address(0) || to == from) revert BadAddress();
        if (msg.sender != to && _isContract(to)) revert NotReceiver();
        _checkSignature(ACTION_CLAIM, from, keccak256(abi.encode(to, claimNonces[from]++, deadline)), signature);
        coin.moveAll(from, to);
        emit RewardsClaimed(from, to);
    }

    /// @notice The 32 bytes a player signs (EIP-191 personal_sign), bound to this contract and chain.
    function actionDigest(bytes32 action, address player, bytes32 params) public view returns (bytes32) {
        return keccak256(abi.encode(action, address(this), block.chainid, player, params));
    }

    /// @notice Loot tier for a roll, following the published odds.
    function tierOf(uint8 roll) public pure returns (uint8) {
        if (roll < 64) return 1;
        if (roll < 96) return 2;
        if (roll < 120) return 3;
        return 4;
    }

    /// @notice A crate's encrypted handles and, once revealed, its public tier.
    function getCrate(address player, uint256 matchId, uint256 index) external view returns (Crate memory) {
        return _crates[player][matchId][index];
    }

    /// @notice Encrypted reward of the player's most recent match.
    function getLastReward(address player) external view returns (euint64) {
        return _lastReward[player];
    }

    function playerCount() external view returns (uint256) {
        return _roster.length;
    }

    /// @notice A page of the leaderboard: addresses and total kills only. Ranking is done off-chain.
    function getLeaderboard(
        uint256 offset,
        uint256 limit
    ) external view returns (address[] memory players, uint32[] memory kills) {
        uint256 total = _roster.length;
        uint256 size = offset >= total ? 0 : total - offset;
        if (size > limit) size = limit;
        players = new address[](size);
        kills = new uint32[](size);
        for (uint256 i = 0; i < size; i++) {
            players[i] = _roster[offset + i];
            kills[i] = stats[players[i]].kills;
        }
    }

    /// @dev True for deployed contracts; false for plain accounts and EIP-7702 delegated accounts (0xef0100 + address).
    function _isContract(address account) private view returns (bool) {
        bytes memory code = account.code;
        return code.length != 0 && !(code.length == 23 && bytes3(code) == 0xef0100);
    }

    /// @dev Coins by tier plus a hidden luck bonus, all computed on ciphertexts.
    function _crateCoins(euint8 roll) private returns (euint64) {
        euint8 base = FHE.select(
            FHE.lt(roll, 64),
            FHE.asEuint8(10),
            FHE.select(FHE.lt(roll, 96), FHE.asEuint8(20), FHE.select(FHE.lt(roll, 120), FHE.asEuint8(40), FHE.asEuint8(100)))
        );
        return FHE.asEuint64(FHE.add(base, FHE.randEuint8(CRATE_LUCK_RANGE)));
    }

    /// @dev The map may not hold more kills than the match, and counts only while the targets are still sealed.
    function _keepBounty(address player, uint256 matchId, uint8 kills, uint256 map) private {
        uint256 total;
        for (uint256 rest = map; rest != 0; rest >>= 4) total += rest & 15;
        if (total > kills) revert TooManyKills();
        (, uint8 playerCount, , bool ended, ) = loot.matches(matchId);
        if (playerCount != 0 && !ended) pendingBounty[player][matchId] = map;
    }

    function _pay(address player, euint64 amount) private {
        FHE.allowTransient(amount, address(coin));
        coin.mint(player, amount);
    }

    function _checkSignature(bytes32 action, address player, bytes32 params, bytes calldata signature) private view {
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(actionDigest(action, player, params));
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(digest, signature);
        if (err != ECDSA.RecoverError.NoError || signer != player) revert BadSignature();
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint8 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * @title DustLoot
 * @notice Confidential loot for Dust Deathmatch.
 *
 *  - Mystery crates: every crate's roll is drawn with FHE randomness when the match starts and stays
 *    encrypted. Nobody (players, the game server, or the operator) can learn what is inside until the
 *    operator opens that crate in-game. The roll is then made publicly decryptable and anyone can submit
 *    the clear value with the KMS proof; the contract verifies it before storing the tier.
 *  - Secret bounty: one hidden "bounty" player per round, also drawn encrypted at match start and only
 *    decryptable after the match ends.
 *
 *  The operator only chooses *when* something is revealed, never *what*: all rolls are fixed before play.
 *
 *  Published odds (crate roll r in [0, 128)):
 *    r <  64 -> Common    (50.00 %)
 *    r <  96 -> Armor     (25.00 %)
 *    r < 120 -> Rare      (18.75 %)
 *    else    -> Legendary ( 6.25 %)
 *  Bounty player index for a round = roll % playerCount, roll in [0, 256).
 */
contract DustLoot is ZamaEthereumConfig {
    uint8 public constant ROLL_RANGE = 128;
    uint8 public constant MAX_CRATES = 32;
    uint8 public constant MAX_PLAYERS = 16;
    uint8 public constant MAX_BOUNTY_ROUNDS = 10;

    uint8 public constant TIER_COMMON = 1;
    uint8 public constant TIER_ARMOR = 2;
    uint8 public constant TIER_RARE = 3;
    uint8 public constant TIER_LEGENDARY = 4;

    struct Match {
        uint8 crateCount;
        uint8 playerCount;
        uint8 bountyRounds;
        bool ended;
        bool bountiesRevealed;
    }

    /// @notice The game server account allowed to start matches and trigger reveals.
    address public immutable operator;
    uint256 public matchCount;

    mapping(uint256 matchId => Match) public matches;
    mapping(uint256 matchId => euint8[]) private crateRolls;
    mapping(uint256 matchId => euint8[]) private bountyRolls;
    mapping(uint256 matchId => mapping(uint256 crateIndex => bool)) public crateOpened;
    /// @notice 0 while unrevealed, otherwise one of the TIER_* constants.
    mapping(uint256 matchId => mapping(uint256 crateIndex => uint8)) public crateTier;
    mapping(uint256 matchId => uint8[]) private bountyPlayers;

    event MatchStarted(uint256 indexed matchId, uint8 crateCount, uint8 playerCount, uint8 bountyRounds);
    event CrateOpened(uint256 indexed matchId, uint256 indexed crateIndex, euint8 roll);
    event CrateRevealed(uint256 indexed matchId, uint256 indexed crateIndex, uint8 roll, uint8 tier);
    event MatchEnded(uint256 indexed matchId, euint8[] bountyRolls);
    event BountiesRevealed(uint256 indexed matchId, uint8[] players);

    error NotOperator();
    error BadSize();
    error BadIndex();
    error AlreadyOpened();
    error NotOpened();
    error AlreadyRevealed();
    error AlreadyEnded();
    error NotEnded();
    error BadClearValues();

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    constructor() {
        operator = msg.sender;
    }

    /// @notice Draws every crate roll and bounty roll for a new match. All stay encrypted.
    function startMatch(uint8 crateCount, uint8 playerCount, uint8 bountyRounds) external onlyOperator returns (uint256 matchId) {
        if (crateCount == 0 || crateCount > MAX_CRATES) revert BadSize();
        if (playerCount < 2 || playerCount > MAX_PLAYERS) revert BadSize();
        if (bountyRounds > MAX_BOUNTY_ROUNDS) revert BadSize();

        matchId = ++matchCount;
        matches[matchId] = Match(crateCount, playerCount, bountyRounds, false, false);

        for (uint8 i = 0; i < crateCount; i++) {
            euint8 roll = FHE.randEuint8(ROLL_RANGE);
            FHE.allowThis(roll);
            crateRolls[matchId].push(roll);
        }
        for (uint8 i = 0; i < bountyRounds; i++) {
            euint8 roll = FHE.randEuint8();
            FHE.allowThis(roll);
            bountyRolls[matchId].push(roll);
        }
        emit MatchStarted(matchId, crateCount, playerCount, bountyRounds);
    }

    /// @notice A player opened this crate in-game: its roll becomes publicly decryptable.
    function openCrate(uint256 matchId, uint256 crateIndex) external onlyOperator {
        _checkCrate(matchId, crateIndex);
        if (crateOpened[matchId][crateIndex]) revert AlreadyOpened();
        crateOpened[matchId][crateIndex] = true;
        euint8 roll = crateRolls[matchId][crateIndex];
        FHE.makePubliclyDecryptable(roll);
        emit CrateOpened(matchId, crateIndex, roll);
    }

    /// @notice Anyone may submit the decrypted roll with its KMS proof; the contract verifies it.
    function revealCrate(
        uint256 matchId,
        uint256 crateIndex,
        bytes calldata abiEncodedClearRoll,
        bytes calldata decryptionProof
    ) external {
        _checkCrate(matchId, crateIndex);
        if (!crateOpened[matchId][crateIndex]) revert NotOpened();
        if (crateTier[matchId][crateIndex] != 0) revert AlreadyRevealed();

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(crateRolls[matchId][crateIndex]);
        FHE.checkSignatures(cts, abiEncodedClearRoll, decryptionProof);

        uint8 roll = abi.decode(abiEncodedClearRoll, (uint8));
        uint8 tier = tierOf(roll);
        crateTier[matchId][crateIndex] = tier;
        emit CrateRevealed(matchId, crateIndex, roll, tier);
    }

    /// @notice Ends the match: bounty rolls become publicly decryptable.
    function endMatch(uint256 matchId) external onlyOperator {
        Match storage m = _match(matchId);
        if (m.ended) revert AlreadyEnded();
        m.ended = true;
        euint8[] storage rolls = bountyRolls[matchId];
        for (uint256 i = 0; i < rolls.length; i++) FHE.makePubliclyDecryptable(rolls[i]);
        emit MatchEnded(matchId, rolls);
    }

    /// @notice Anyone may submit the decrypted bounty rolls (in round order) with the KMS proof.
    function revealBounties(uint256 matchId, bytes calldata abiEncodedClearRolls, bytes calldata decryptionProof) external {
        Match storage m = _match(matchId);
        if (!m.ended) revert NotEnded();
        if (m.bountiesRevealed) revert AlreadyRevealed();

        euint8[] storage rolls = bountyRolls[matchId];
        if (abiEncodedClearRolls.length != rolls.length * 32) revert BadClearValues();
        bytes32[] memory cts = new bytes32[](rolls.length);
        for (uint256 i = 0; i < rolls.length; i++) cts[i] = FHE.toBytes32(rolls[i]);
        FHE.checkSignatures(cts, abiEncodedClearRolls, decryptionProof);

        // abi.encode of N uint8 values is N left-padded 32-byte words.
        uint8[] storage players = bountyPlayers[matchId];
        for (uint256 i = 0; i < rolls.length; i++) {
            uint8 roll = uint8(uint256(bytes32(abiEncodedClearRolls[i * 32:(i + 1) * 32])));
            players.push(roll % m.playerCount);
        }
        m.bountiesRevealed = true;
        emit BountiesRevealed(matchId, players);
    }

    /// @notice Published odds table (see contract docs).
    function tierOf(uint8 roll) public pure returns (uint8) {
        if (roll < 64) return TIER_COMMON;
        if (roll < 96) return TIER_ARMOR;
        if (roll < 120) return TIER_RARE;
        return TIER_LEGENDARY;
    }

    function getCrateHandle(uint256 matchId, uint256 crateIndex) external view returns (euint8) {
        _checkCrate(matchId, crateIndex);
        return crateRolls[matchId][crateIndex];
    }

    function getBountyHandles(uint256 matchId) external view returns (euint8[] memory) {
        return bountyRolls[matchId];
    }

    function getBountyPlayers(uint256 matchId) external view returns (uint8[] memory) {
        return bountyPlayers[matchId];
    }

    function _match(uint256 matchId) private view returns (Match storage m) {
        m = matches[matchId];
        if (m.crateCount == 0) revert BadIndex();
    }

    function _checkCrate(uint256 matchId, uint256 crateIndex) private view {
        if (crateIndex >= _match(matchId).crateCount) revert BadIndex();
    }
}

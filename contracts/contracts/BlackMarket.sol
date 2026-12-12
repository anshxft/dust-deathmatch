// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import { FHE, ebool, euint64, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { ECDSA } from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import { MessageHashUtils } from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import { DustArena } from "./DustArena.sol";
import { DustCoin } from "./DustCoin.sol";

/**
 * @title BlackMarket
 * @notice Spend GULCH on cosmetic badges with a sealed offer against the dealer's hidden price.
 *
 * ENCRYPTED: the offer, the dealer's price, the amount paid and every balance involved.
 * PUBLIC:    who made an offer, for which badge, and whether it sold.
 *
 * The dealer's price is `floorPrice(item)` plus a fresh on-chain random number in [0, 64), drawn in the same
 * transaction that receives the offer, so neither the buyer nor the server can know it first. A sale happens when
 * the offer is at least that price and no more than the buyer's balance; both checks run on ciphertexts.
 * After a sale or a refusal only the buyer can decrypt what the dealer's price was.
 *
 * Payment without the buyer holding ETH: the buyer signs a DustArena claim to this contract, which receives the
 * whole (encrypted) balance and returns everything except the price in the same transaction.
 *
 * Known limit: that claim signature is visible in the pending transaction. Someone who submits it to DustArena
 * first would strand the buyer's coins here. It costs them gas and gains them nothing.
 */
contract BlackMarket is ZamaEthereumConfig {
    uint8 public constant ITEM_COUNT = 3;
    uint8 public constant PRICE_SPREAD = 64;
    bytes32 public constant ACTION_OFFER = keccak256("BlackMarket.offer");

    struct Request {
        address player;
        uint8 item;
        /// @dev The encrypted price, made for this contract and the operator.
        externalEuint64 offer;
        bytes inputProof;
        /// @dev `player`'s signature over offerDigest(player, keccak256(abi.encode(item, offer, claimNonce))).
        bytes offerSignature;
        uint256 deadline;
        /// @dev `player`'s DustArena claim signature with this contract as the receiver.
        bytes claimSignature;
    }

    struct Offer {
        address player;
        uint8 item;
        bool settled;
        bool sold;
        ebool won;
        euint64 reserve;
        euint64 paid;
    }

    DustArena public immutable arena;
    DustCoin public immutable coin;

    /// @notice Bit i is set when the player owns badge i.
    mapping(address player => uint256) public badges;
    /// @notice True while a player's last offer awaits its result.
    mapping(address player => bool) public pending;
    Offer[] private _offers;

    event OfferMade(address indexed player, uint256 indexed id, uint8 item);
    event OfferSettled(address indexed player, uint256 indexed id, uint8 item, bool sold);

    error NotOperator();
    error BadSignature();
    error BadItem();
    error AlreadyOwned();
    error OfferPending();
    error AlreadySettled();

    constructor(DustArena arena_) {
        arena = arena_;
        coin = arena_.coin();
    }

    /// @notice The lowest price the dealer can ask for a badge.
    function floorPrice(uint8 item) public pure returns (uint64) {
        if (item == 0) return 30;
        if (item == 1) return 80;
        if (item == 2) return 200;
        revert BadItem();
    }

    /// @notice The 32 bytes a player signs (EIP-191) to make an offer.
    function offerDigest(address player, bytes32 params) public view returns (bytes32) {
        return keccak256(abi.encode(ACTION_OFFER, address(this), block.chainid, player, params));
    }

    /**
     * @notice Relays a player's sealed offer. The arena's operator pays the gas.
     */
    function makeOffer(Request calldata r) external returns (uint256 id) {
        if (msg.sender != arena.operator()) revert NotOperator();
        uint64 floor = floorPrice(r.item);
        if (badges[r.player] & (1 << r.item) != 0) revert AlreadyOwned();
        if (pending[r.player]) revert OfferPending();
        _checkOffer(r);
        pending[r.player] = true;

        euint64 received = _takeBalance(r);
        euint64 price = FHE.fromExternal(r.offer, r.inputProof);
        euint64 reserve = FHE.add(FHE.asEuint64(FHE.randEuint8(PRICE_SPREAD)), floor);
        ebool won = FHE.and(FHE.ge(price, reserve), FHE.le(price, received));
        euint64 paid = FHE.select(won, price, FHE.asEuint64(0));
        _returnChange(r.player, FHE.sub(received, paid));

        FHE.allowThis(won);
        FHE.makePubliclyDecryptable(won);
        // user decryption needs the contract on the access list as well as the player
        FHE.allowThis(reserve);
        FHE.allow(reserve, r.player);
        FHE.allowThis(paid);
        FHE.allow(paid, r.player);

        id = _offers.length;
        _offers.push(Offer(r.player, r.item, false, false, won, reserve, paid));
        emit OfferMade(r.player, id, r.item);
    }

    /// @notice Anyone may publish the result of an offer with its KMS proof; the proof is checked here.
    function settleOffer(uint256 id, bytes calldata abiEncodedClearWon, bytes calldata decryptionProof) external {
        Offer storage o = _offers[id];
        if (o.settled) revert AlreadySettled();

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(o.won);
        FHE.checkSignatures(cts, abiEncodedClearWon, decryptionProof);

        o.settled = true;
        o.sold = abi.decode(abiEncodedClearWon, (bool));
        pending[o.player] = false;
        if (o.sold) badges[o.player] |= 1 << o.item;
        emit OfferSettled(o.player, id, o.item, o.sold);
    }

    function getOffer(uint256 id) external view returns (Offer memory) {
        return _offers[id];
    }

    function offerCount() external view returns (uint256) {
        return _offers.length;
    }

    /// @dev Claims the player's whole balance to this contract and returns how much arrived.
    function _takeBalance(Request calldata r) private returns (euint64) {
        euint64 held = coin.confidentialBalanceOf(address(this));
        arena.claim(r.player, address(this), r.deadline, r.claimSignature);
        return FHE.sub(coin.confidentialBalanceOf(address(this)), held);
    }

    function _returnChange(address player, euint64 change) private {
        FHE.allowTransient(change, address(coin));
        coin.confidentialTransfer(player, change);
    }

    function _checkOffer(Request calldata r) private view {
        bytes32 params = keccak256(abi.encode(r.item, r.offer, arena.claimNonces(r.player)));
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(offerDigest(r.player, params));
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(digest, r.offerSignature);
        if (err != ECDSA.RecoverError.NoError || signer != r.player) revert BadSignature();
    }
}

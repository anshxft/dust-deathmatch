// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import { FHE, euint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import { ERC7984 } from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/**
 * @title DustCoin
 * @notice Cipher Gulch's reward coin, an ERC-7984 confidential token.
 *
 * ENCRYPTED: every balance, every transfer amount and the total supply.
 * PUBLIC:    who holds the token and that a transfer happened.
 *
 * Only a holder can decrypt their own balance. Only {DustArena} (which deploys this token) can mint it,
 * so coins exist only as a reward for playing.
 */
contract DustCoin is ERC7984, ZamaEthereumConfig {
    /// @notice The game contract: the only minter.
    address public immutable arena;

    error NotArena();
    error NothingToMove();

    modifier onlyArena() {
        if (msg.sender != arena) revert NotArena();
        _;
    }

    constructor() ERC7984("Cipher Gulch Coin", "GULCH", "") {
        arena = msg.sender;
    }

    /// @notice Coins are whole numbers in the game.
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    /**
     * @notice Mints an encrypted reward to `player`.
     * @param amount Encrypted amount; the arena must have granted this token transient access to it.
     */
    function mint(address player, euint64 amount) external onlyArena {
        _mint(player, amount);
    }

    /**
     * @notice Moves a player's whole (still encrypted) balance to another address.
     * @dev Lets someone who played as a guest claim to their wallet without the guest key holding any ETH.
     *      The arena calls this only after checking the guest's signature.
     */
    function moveAll(address from, address to) external onlyArena {
        euint64 balance = confidentialBalanceOf(from);
        if (!FHE.isInitialized(balance)) revert NothingToMove();
        _transfer(from, to, balance);
    }
}

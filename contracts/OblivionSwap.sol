// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ConfidentialUSDT} from "./ConfidentialUSDT.sol";

contract OblivionSwap is ZamaEthereumConfig {
    ConfidentialUSDT public immutable cusdt;
    address public immutable owner;

    uint256 public constant CUSDT_PER_ETH = 2_500_000_000; // 2500 * 10^6 (cUSDT has 6 decimals)
    uint256 private constant WEI_PER_ETH = 1e18;

    error InvalidValue();
    error AmountTooLarge();
    error Unauthorized();

    event Swapped(address indexed buyer, address indexed recipient, uint256 ethAmount, uint64 cusdtAmount);
    event Withdrawn(address indexed to, uint256 amount);

    constructor(address cusdtAddress) {
        if (cusdtAddress == address(0)) {
            revert InvalidValue();
        }
        cusdt = ConfidentialUSDT(cusdtAddress);
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) {
            revert Unauthorized();
        }
        _;
    }

    function swap() external payable returns (uint64) {
        return _swap(msg.sender);
    }

    function swapTo(address recipient) external payable returns (uint64) {
        if (recipient == address(0)) {
            revert InvalidValue();
        }
        return _swap(recipient);
    }

    function quoteEthToCusdt(uint256 ethAmountWei) external pure returns (uint256) {
        return (ethAmountWei * CUSDT_PER_ETH) / WEI_PER_ETH;
    }

    function withdraw(address payable to, uint256 amount) external onlyOwner {
        if (to == address(0)) {
            revert InvalidValue();
        }
        uint256 balance = address(this).balance;
        if (amount > balance) {
            amount = balance;
        }
        (bool sent, ) = to.call{value: amount}("");
        require(sent, "Withdraw failed");
        emit Withdrawn(to, amount);
    }

    function _swap(address recipient) internal returns (uint64) {
        if (msg.value == 0) {
            revert InvalidValue();
        }

        uint256 rawAmount = (msg.value * CUSDT_PER_ETH) / WEI_PER_ETH;
        if (rawAmount == 0 || rawAmount > type(uint64).max) {
            revert AmountTooLarge();
        }

        uint64 mintedAmount = uint64(rawAmount);
        cusdt.mint(recipient, mintedAmount);
        emit Swapped(msg.sender, recipient, msg.value, mintedAmount);
        return mintedAmount;
    }
}

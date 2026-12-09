// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {DateLib} from "../libraries/DateLib.sol";
/// @dev Uniquement pour les tests.
contract DateLibHarness { function ymd(uint256 t) external pure returns (uint256) { return DateLib.ymd(t); } }

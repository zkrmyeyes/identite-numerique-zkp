// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Interface commune des verifiers générés par snarkjs (5 signaux publics).
interface IGroth16Verifier {
    function verifyProof(
        uint256[2] calldata _pA,
        uint256[2][2] calldata _pB,
        uint256[2] calldata _pC,
        uint256[5] calldata _pubSignals
    ) external view returns (bool);
}

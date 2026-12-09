// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {DateLib} from "./libraries/DateLib.sol";
import {CredentialRegistry} from "./CredentialRegistry.sol";
import {IGroth16Verifier} from "./interfaces/IGroth16Verifier.sol";

/**
 * @title ProofVerifier  (Partie C, branche le verifier Groth16 de la Partie B)
 * @notice Vérifie on-chain une preuve ZKP et applique les règles du protocole :
 *   pubSignals = [nullifier, commitment, currentDate, verifier, scope]
 *   1. la preuve Groth16 est valide ;
 *   2. l'attestation existe, n'est pas révoquée, l'émetteur est de confiance, le type correspond au prédicat ;
 *   3. currentDate est la date du bloc (±1 jour) : empêche de rejouer une vieille date ;
 *   4. verifier == msg.sender : une preuve interceptée dans le mempool est inutilisable par un tiers ;
 *   5. le nullifier n'a jamais servi : anti-rejeu.
 */
contract ProofVerifier is Ownable2Step {
    uint8 public constant PRED_AGE_18 = 1;
    uint8 public constant PRED_STUDENT = 2;

    enum Status { OK, UNKNOWN_PREDICATE, BAD_DATE, CREDENTIAL_INVALID, WRONG_CREDENTIAL_TYPE, WRONG_VERIFIER, NULLIFIER_USED, BAD_PROOF }

    struct Predicate {
        IGroth16Verifier verifier;
        uint8 credType;
    }

    CredentialRegistry public immutable credentials;
    mapping(uint8 => Predicate) public predicates;
    mapping(uint256 => bool) public usedNullifiers;

    error ProofRejected(Status status);
    error ZeroAddress();

    event PredicateRegistered(uint8 indexed predicateId, address verifier, uint8 credType);
    event ProofAccepted(uint8 indexed predicateId, address indexed verifier, uint256 indexed nullifier);

    constructor(CredentialRegistry _credentials, address admin) Ownable(admin) {
        credentials = _credentials;
    }

    function registerPredicate(uint8 predicateId, IGroth16Verifier verifier, uint8 credType) external onlyOwner {
        if (address(verifier) == address(0)) revert ZeroAddress();
        predicates[predicateId] = Predicate(verifier, credType);
        emit PredicateRegistered(predicateId, address(verifier), credType);
    }

    /// @notice Vérifie ET enregistre le nullifier. L'appelant doit être le `verifier` signé dans la preuve.
    function submitProof(
        uint8 predicateId,
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[5] calldata pub
    ) external {
        Status s = _check(predicateId, a, b, c, pub, msg.sender);
        if (s != Status.OK) revert ProofRejected(s);
        usedNullifiers[pub[0]] = true;
        emit ProofAccepted(predicateId, msg.sender, pub[0]);
    }

    /// @notice Simulation sans écriture (utile à l'interface pour afficher la raison d'un refus).
    function check(
        uint8 predicateId,
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[5] calldata pub,
        address caller
    ) external view returns (Status) {
        return _check(predicateId, a, b, c, pub, caller);
    }

    function _check(
        uint8 predicateId,
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[5] calldata pub,
        address caller
    ) internal view returns (Status) {
        Predicate memory p = predicates[predicateId];
        if (address(p.verifier) == address(0)) return Status.UNKNOWN_PREDICATE;
        if (pub[3] != uint256(uint160(caller))) return Status.WRONG_VERIFIER;
        if (!_dateInWindow(pub[2])) return Status.BAD_DATE;
        if (!credentials.isValid(pub[1])) return Status.CREDENTIAL_INVALID;
        if (credentials.getCredential(pub[1]).credType != p.credType) return Status.WRONG_CREDENTIAL_TYPE;
        if (usedNullifiers[pub[0]]) return Status.NULLIFIER_USED;
        if (!p.verifier.verifyProof(a, b, c, pub)) return Status.BAD_PROOF;
        return Status.OK;
    }

    // ---------- Dates (YYYYMMDD depuis le timestamp du bloc) ----------

    function _dateInWindow(uint256 ymd) internal view returns (bool) {
        return ymd == DateLib.ymd(block.timestamp) || ymd == DateLib.ymd(block.timestamp - 1 days) || ymd == DateLib.ymd(block.timestamp + 1 days);
    }

    /// @notice Exposé pour les tests / l'interface.
    function todayYMD() external view returns (uint256) {
        return DateLib.ymd(block.timestamp);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {DIDRegistry} from "./DIDRegistry.sol";

/**
 * @title CredentialRegistry  (Partie C)
 * @notice Émission et révocation des attestations (Verifiable Credentials).
 *         Seul l'ENGAGEMENT `commitment = Poseidon(type, attribut, idCommitment)` est publié :
 *         aucune donnée personnelle, et l'engagement ne révèle ni l'attribut ni le titulaire.
 *         Le VC complet (JSON-LD) est remis hors chaîne au titulaire.
 */
contract CredentialRegistry is Ownable2Step {
    uint256 internal constant SNARK_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    uint8 public constant TYPE_BIRTHDATE = 1;
    uint8 public constant TYPE_STUDENT = 2;

    struct Credential {
        address issuer;
        uint8 credType;
        uint64 issuedAt;
        uint64 revokedAt; // 0 = non révoquée
    }

    DIDRegistry public immutable didRegistry;
    mapping(address => bool) public trustedIssuers;
    mapping(uint256 => Credential) private _credentials;

    error NotTrustedIssuer();
    error IssuerHasNoActiveDID();
    error InvalidCommitment();
    error InvalidType();
    error AlreadyIssued();
    error UnknownCredential();
    error AlreadyRevoked();
    error NotAuthorizedToRevoke();

    event IssuerAdded(address indexed issuer);
    event IssuerRemoved(address indexed issuer);
    event CredentialIssued(uint256 indexed commitment, address indexed issuer, uint8 credType);
    event CredentialRevoked(uint256 indexed commitment, address indexed by);

    constructor(DIDRegistry _didRegistry, address admin) Ownable(admin) {
        didRegistry = _didRegistry;
    }

    // ---------- Gouvernance des émetteurs ----------

    function addIssuer(address issuer) external onlyOwner {
        if (!didRegistry.isActive(issuer)) revert IssuerHasNoActiveDID();
        trustedIssuers[issuer] = true;
        emit IssuerAdded(issuer);
    }

    function removeIssuer(address issuer) external onlyOwner {
        trustedIssuers[issuer] = false;
        emit IssuerRemoved(issuer);
    }

    // ---------- Cycle de vie ----------

    function issue(uint256 commitment, uint8 credType) external {
        if (!trustedIssuers[msg.sender]) revert NotTrustedIssuer();
        if (!didRegistry.isActive(msg.sender)) revert IssuerHasNoActiveDID();
        if (commitment == 0 || commitment >= SNARK_FIELD) revert InvalidCommitment();
        if (credType != TYPE_BIRTHDATE && credType != TYPE_STUDENT) revert InvalidType();
        if (_credentials[commitment].issuedAt != 0) revert AlreadyIssued();
        _credentials[commitment] = Credential(msg.sender, credType, uint64(block.timestamp), 0);
        emit CredentialIssued(commitment, msg.sender, credType);
    }

    /// @notice Révocation par l'émetteur d'origine (ou par l'admin en cas de compromission).
    function revoke(uint256 commitment) external {
        Credential storage c = _credentials[commitment];
        if (c.issuedAt == 0) revert UnknownCredential();
        if (c.revokedAt != 0) revert AlreadyRevoked();
        if (msg.sender != c.issuer && msg.sender != owner()) revert NotAuthorizedToRevoke();
        c.revokedAt = uint64(block.timestamp);
        emit CredentialRevoked(commitment, msg.sender);
    }

    // ---------- Lecture ----------

    function getCredential(uint256 commitment) external view returns (Credential memory) {
        return _credentials[commitment];
    }

    /// @return true si l'attestation existe, n'est pas révoquée, et que son émetteur est toujours
    ///         de confiance ET possède encore un DID actif (désactiver son DID = clé compromise).
    function isValid(uint256 commitment) public view returns (bool) {
        Credential storage c = _credentials[commitment];
        return c.issuedAt != 0 && c.revokedAt == 0 && trustedIssuers[c.issuer] && didRegistry.isActive(c.issuer);
    }

    function isRevoked(uint256 commitment) external view returns (bool) {
        return _credentials[commitment].revokedAt != 0;
    }
}

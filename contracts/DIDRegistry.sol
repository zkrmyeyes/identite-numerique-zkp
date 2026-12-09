// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/**
 * @title DIDRegistry  (Partie A)
 * @notice Registre de DID pour la méthode `did:ethr`.
 *         Aucune donnée personnelle n'est stockée : uniquement
 *         - le contrôleur du DID (clé qui peut le modifier),
 *         - l'engagement d'identité `idCommitment = Poseidon(secret)` (utilisé par les circuits ZKP),
 *         - un pointeur optionnel vers un DID Document étendu (ex. IPFS).
 *
 *  did:ethr:<chainId>:<adresse>  <->  identities[adresse]
 */
contract DIDRegistry {
    struct Identity {
        address controller;
        uint256 idCommitment;
        string docURI;
        uint64 createdAt;
        uint64 updatedAt;
        bool active;
    }

    mapping(address => Identity) private _identities;

    error AlreadyRegistered();
    error NotRegistered();
    error NotController();
    error Deactivated();
    error ZeroAddress();

    event DIDCreated(address indexed identity, address indexed controller, uint256 idCommitment);
    event DIDUpdated(address indexed identity, uint256 idCommitment, string docURI);
    event DIDControllerChanged(address indexed identity, address indexed previousController, address indexed newController);
    event DIDDeactivated(address indexed identity);

    modifier onlyController(address identity) {
        Identity storage id = _identities[identity];
        if (id.createdAt == 0) revert NotRegistered();
        if (id.controller != msg.sender) revert NotController();
        if (!id.active) revert Deactivated();
        _;
    }

    /// @notice Crée le DID de l'appelant (did:ethr:<msg.sender>).
    function createIdentity(uint256 idCommitment, string calldata docURI) external {
        Identity storage id = _identities[msg.sender];
        if (id.createdAt != 0) revert AlreadyRegistered();
        id.controller = msg.sender;
        id.idCommitment = idCommitment;
        id.docURI = docURI;
        id.createdAt = uint64(block.timestamp);
        id.updatedAt = uint64(block.timestamp);
        id.active = true;
        emit DIDCreated(msg.sender, msg.sender, idCommitment);
    }

    function updateIdentity(address identity, uint256 idCommitment, string calldata docURI) external onlyController(identity) {
        Identity storage id = _identities[identity];
        id.idCommitment = idCommitment;
        id.docURI = docURI;
        id.updatedAt = uint64(block.timestamp);
        emit DIDUpdated(identity, idCommitment, docURI);
    }

    /// @notice Rotation de clé : transfère le contrôle du DID.
    function changeController(address identity, address newController) external onlyController(identity) {
        if (newController == address(0)) revert ZeroAddress();
        Identity storage id = _identities[identity];
        emit DIDControllerChanged(identity, id.controller, newController);
        id.controller = newController;
        id.updatedAt = uint64(block.timestamp);
    }

    function deactivateIdentity(address identity) external onlyController(identity) {
        _identities[identity].active = false;
        _identities[identity].updatedAt = uint64(block.timestamp);
        emit DIDDeactivated(identity);
    }

    // ---------- Résolution ----------

    function resolve(address identity) external view returns (Identity memory) {
        Identity memory id = _identities[identity];
        if (id.createdAt == 0) revert NotRegistered();
        return id;
    }

    function exists(address identity) external view returns (bool) {
        return _identities[identity].createdAt != 0;
    }

    function isActive(address identity) external view returns (bool) {
        return _identities[identity].active;
    }

    function didOf(address identity) public view returns (string memory) {
        return string.concat("did:ethr:", Strings.toString(block.chainid), ":", Strings.toHexString(identity));
    }

    /// @notice DID Document JSON conforme à W3C DID Core (résolution on-chain).
    function resolveDocument(address identity) external view returns (string memory) {
        Identity memory id = _identities[identity];
        if (id.createdAt == 0) revert NotRegistered();
        string memory did = didOf(identity);
        string memory head = string.concat(
            '{"@context":["https://www.w3.org/ns/did/v1"],"id":"', did, '","controller":"', did, '",'
        );
        string memory methods = string.concat(
            '"verificationMethod":[{"id":"', did, '#controller","type":"EcdsaSecp256k1RecoveryMethod2020","controller":"', did,
            '","blockchainAccountId":"eip155:', Strings.toString(block.chainid), ":", Strings.toHexString(id.controller), '"}],'
        );
        string memory tail = string.concat(
            '"authentication":["', did, '#controller"],"assertionMethod":["', did, '#controller"],',
            '"service":[{"id":"', did, '#zk","type":"ZkIdentityCommitment","serviceEndpoint":"', id.docURI, '"}],'
        );
        string memory extra = string.concat(
            '"zkIdCommitment":"', Strings.toHexString(id.idCommitment, 32), '","deactivated":', id.active ? "false" : "true", "}"
        );
        return string.concat(head, methods, tail, extra);
    }
}

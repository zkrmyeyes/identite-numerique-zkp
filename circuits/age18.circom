pragma circom 2.1.9;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

/*
 * Preuve "âge >= 18" sans révéler la date de naissance.
 *
 * Engagement (publié on-chain par l'émetteur) :
 *    commitment = Poseidon(credType=1, birthDate, Poseidon(secret))
 *
 * Dates au format entier YYYYMMDD (ex. 20000514).
 * Majorité  <=>  birthDate + 180000 <= currentDate
 *
 * Signaux publics (ordre des pubSignals Solidity) :
 *    [0] nullifier   (sortie)  = Poseidon(secret, scope)   -> anti-rejeu
 *    [1] commitment
 *    [2] currentDate           -> contrôlé par le contrat vs block.timestamp
 *    [3] verifier              -> adresse du vérificateur (anti-vol en mempool)
 *    [4] scope                 -> nonce de la requête du vérificateur
 */
template AgeOver18() {
    signal input birthDate;     // privé
    signal input secret;        // privé
    signal input commitment;    // public
    signal input currentDate;   // public
    signal input verifier;      // public
    signal input scope;         // public
    signal output nullifier;

    // Plages : évite les débordements dans le comparateur
    component bBits = Num2Bits(32); bBits.in <== birthDate;
    component cBits = Num2Bits(32); cBits.in <== currentDate;

    // 1. Lien avec l'engagement publié par l'émetteur
    component idHash = Poseidon(1);
    idHash.inputs[0] <== secret;

    component leaf = Poseidon(3);
    leaf.inputs[0] <== 1;               // credType = date de naissance
    leaf.inputs[1] <== birthDate;
    leaf.inputs[2] <== idHash.out;
    leaf.out === commitment;

    // 2. Prédicat : birthDate + 18 ans <= currentDate
    component le = LessEqThan(32);
    le.in[0] <== birthDate + 180000;
    le.in[1] <== currentDate;
    le.out === 1;

    // 3. Nullifier lié à la requête
    component nul = Poseidon(2);
    nul.inputs[0] <== secret;
    nul.inputs[1] <== scope;
    nullifier <== nul.out;

    // 4. Lie la preuve au vérificateur (contrainte factice, standard)
    signal verifierSq;
    verifierSq <== verifier * verifier;
}

component main { public [commitment, currentDate, verifier, scope] } = AgeOver18();

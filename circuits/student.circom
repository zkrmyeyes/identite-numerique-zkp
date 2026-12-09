pragma circom 2.1.9;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

/*
 * Preuve "je suis étudiant(e) (inscription encore valide)".
 *
 * Engagement : commitment = Poseidon(credType=2, expiryDate, Poseidon(secret))
 * expiryDate = fin de validité de l'inscription (YYYYMMDD).
 * Prédicat : currentDate <= expiryDate
 *
 * Mêmes signaux publics que age18.circom, donc même ABI Solidity.
 */
template StudentValid() {
    signal input expiryDate;    // privé
    signal input secret;        // privé
    signal input commitment;    // public
    signal input currentDate;   // public
    signal input verifier;      // public
    signal input scope;         // public
    signal output nullifier;

    component eBits = Num2Bits(32); eBits.in <== expiryDate;
    component cBits = Num2Bits(32); cBits.in <== currentDate;

    component idHash = Poseidon(1);
    idHash.inputs[0] <== secret;

    component leaf = Poseidon(3);
    leaf.inputs[0] <== 2;               // credType = statut étudiant
    leaf.inputs[1] <== expiryDate;
    leaf.inputs[2] <== idHash.out;
    leaf.out === commitment;

    component le = LessEqThan(32);
    le.in[0] <== currentDate;
    le.in[1] <== expiryDate;
    le.out === 1;

    component nul = Poseidon(2);
    nul.inputs[0] <== secret;
    nul.inputs[1] <== scope;
    nullifier <== nul.out;

    signal verifierSq;
    verifierSq <== verifier * verifier;
}

component main { public [commitment, currentDate, verifier, scope] } = StudentValid();

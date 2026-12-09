const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const zk = require("../lib/zk");

async function deployAll() {
  const [admin, issuer, issuer2, user, verifier, attacker] = await ethers.getSigners();
  const did = await (await ethers.getContractFactory("DIDRegistry")).deploy();
  const creds = await (await ethers.getContractFactory("CredentialRegistry")).deploy(await did.getAddress(), admin.address);
  const pv = await (await ethers.getContractFactory("ProofVerifier")).deploy(await creds.getAddress(), admin.address);
  const ageV = await (await ethers.getContractFactory("AgeVerifier")).deploy();
  const stuV = await (await ethers.getContractFactory("StudentVerifier")).deploy();
  await pv.registerPredicate(1, await ageV.getAddress(), 1);
  await pv.registerPredicate(2, await stuV.getAddress(), 2);

  // DIDs : l'émetteur, l'utilisateur
  const secret = zk.randomSecret();
  const idCommit = zk.idCommitment(secret);
  await did.connect(issuer).createIdentity(0, "");
  await did.connect(issuer2).createIdentity(0, "");
  await did.connect(user).createIdentity(idCommit, "");
  await creds.addIssuer(issuer.address);
  return { admin, issuer, issuer2, user, verifier, attacker, did, creds, pv, ageV, stuV, secret, idCommit };
}

const todayYMD = async () => BigInt(zk.toYMD((await time.latest()) * 1000));

// Émet une attestation et retourne ce qu'il faut pour prouver
async function issueCredential(ctx, predicate, attribute) {
  const credType = zk.CIRCUITS[predicate].credType;
  const commitment = zk.credentialCommitment(credType, BigInt(attribute), ctx.idCommit);
  await ctx.creds.connect(ctx.issuer).issue(commitment, credType);
  return { commitment, attribute: BigInt(attribute) };
}

let scopeCounter = 1000n;
async function makeProof(ctx, predicate, cred, { verifier = ctx.verifier, scope = ++scopeCounter, currentDate, secret = ctx.secret } = {}) {
  currentDate = currentDate ?? (await todayYMD());
  const { proof, publicSignals } = await zk.generateProof(predicate, {
    attribute: cred.attribute, secret, commitment: cred.commitment, currentDate, verifier: verifier.address, scope,
  });
  const cd = await zk.toSolidityCalldata(proof, publicSignals);
  return { ...cd, publicSignals, scope };
}

const PRED = { AGE_18: 1, STUDENT: 2 };
const Status = ["OK", "UNKNOWN_PREDICATE", "BAD_DATE", "CREDENTIAL_INVALID", "WRONG_CREDENTIAL_TYPE", "WRONG_VERIFIER", "NULLIFIER_USED", "BAD_PROOF"];

module.exports = { deployAll, issueCredential, makeProof, todayYMD, PRED, Status, zk, ethers, time };

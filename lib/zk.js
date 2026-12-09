// Utilitaires ZK partagés (tests, scripts, démo Node).
const path = require("path");
const snarkjs = require("snarkjs");
const { poseidon1, poseidon2, poseidon3 } = require("poseidon-lite");

const BUILD = path.resolve(__dirname, "../build");
const CRED_TYPE = { AGE: 1n, STUDENT: 2n };
const CIRCUITS = {
  AGE_18: { name: "age18", credType: CRED_TYPE.AGE },
  STUDENT: { name: "student", credType: CRED_TYPE.STUDENT },
};

const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const randomSecret = () => {
  const b = require("crypto").randomBytes(31); // < 2^248 < p
  return BigInt("0x" + b.toString("hex"));
};
const idCommitment = (secret) => poseidon1([secret]);
const credentialCommitment = (credType, attribute, idCommit) => poseidon3([credType, attribute, idCommit]);
const nullifierOf = (secret, scope) => poseidon2([secret, scope]);

// Date -> entier YYYYMMDD
const toYMD = (d) => { const x = new Date(d); return x.getUTCFullYear() * 10000 + (x.getUTCMonth() + 1) * 100 + x.getUTCDate(); };

async function generateProof(predicate, { attribute, secret, commitment, currentDate, verifier, scope }) {
  const c = CIRCUITS[predicate];
  const dir = path.join(BUILD, c.name);
  const input = {
    [predicate === "AGE_18" ? "birthDate" : "expiryDate"]: attribute.toString(),
    secret: secret.toString(),
    commitment: commitment.toString(),
    currentDate: currentDate.toString(),
    verifier: BigInt(verifier).toString(),
    scope: scope.toString(),
  };
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, path.join(dir, `${c.name}_js/${c.name}.wasm`), path.join(dir, `${c.name}_final.zkey`));
  return { proof, publicSignals };
}

async function verifyOffchain(predicate, proof, publicSignals) {
  const vk = require(path.join(BUILD, CIRCUITS[predicate].name, "verification_key.json"));
  return snarkjs.groth16.verify(vk, publicSignals, proof);
}

// Format attendu par le verifier Solidity (note l'inversion des coordonnées de b)
async function toSolidityCalldata(proof, publicSignals) {
  const raw = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const [a, b, c, pub] = JSON.parse("[" + raw + "]");
  return { a, b, c, pub };
}

module.exports = { CRED_TYPE, CIRCUITS, FIELD, randomSecret, idCommitment, credentialCommitment, nullifierOf, toYMD, generateProof, verifyOffchain, toSolidityCalldata };

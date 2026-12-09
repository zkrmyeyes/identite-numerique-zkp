// ZK côté navigateur : Poseidon (même constantes que circomlib) + snarkjs.
import * as snarkjs from "snarkjs";
import { poseidon1, poseidon2, poseidon3 } from "poseidon-lite";

export const PREDICATES = {
  1: { key: "AGE_18", circuit: "age18", credType: 1, attrInput: "birthDate", label: "J'ai 18 ans ou plus", question: "Avez-vous 18 ans ou plus ?" },
  2: { key: "STUDENT", circuit: "student", credType: 2, attrInput: "expiryDate", label: "Je suis étudiant(e)", question: "Êtes-vous étudiant(e) ?" },
};
export const CRED_LABEL = { 1: "Date de naissance", 2: "Statut étudiant" };

export const randomSecret = () => {
  const b = crypto.getRandomValues(new Uint8Array(31)); // < 2^248 < p
  return BigInt("0x" + [...b].map((x) => x.toString(16).padStart(2, "0")).join(""));
};
export const randomScope = () => {
  const b = crypto.getRandomValues(new Uint8Array(15));
  return BigInt("0x" + [...b].map((x) => x.toString(16).padStart(2, "0")).join(""));
};
export const idCommitment = (secret) => poseidon1([secret]);
export const credentialCommitment = (credType, attribute, idCommit) => poseidon3([BigInt(credType), BigInt(attribute), BigInt(idCommit)]);

export const isoToYMD = (iso) => Number(iso.replaceAll("-", ""));
export const ymdToISO = (n) => { const s = String(n); return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`; };
export const ymdFromTimestamp = (sec) => { const d = new Date(sec * 1000); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };

export async function generateProof(predId, { attribute, secret, commitment, currentDate, verifier, scope }) {
  const p = PREDICATES[predId];
  const input = {
    [p.attrInput]: BigInt(attribute).toString(),
    secret: BigInt(secret).toString(),
    commitment: BigInt(commitment).toString(),
    currentDate: String(currentDate),
    verifier: BigInt(verifier).toString(),
    scope: BigInt(scope).toString(),
  };
  const t0 = performance.now();
  const base = `${import.meta.env.BASE_URL}zk/${p.circuit}`;
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, `${base}/${p.circuit}.wasm`, `${base}/${p.circuit}_final.zkey`);
  const durationMs = Math.round(performance.now() - t0);
  const raw = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const [a, b, c, pub] = JSON.parse("[" + raw + "]");
  return { a, b, c, pub, durationMs, proofBytes: JSON.stringify(proof).length };
}

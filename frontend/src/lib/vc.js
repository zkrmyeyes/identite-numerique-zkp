// Verifiable Credential W3C (VC Data Model 1.1), signé par l'émetteur (EthereumPersonalSignature2021).
// Simplification assumée : la signature porte sur un JSON canonique (clés triées),
// pas sur une canonicalisation JSON-LD complète (URDNA2015).
import { verifyMessage } from "ethers";
import { dep, didOf, addrFromDid } from "./chain.js";
import { ymdToISO, credentialCommitment } from "./zk.js";

export const canonical = (o) => JSON.stringify(o, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

export function buildVC({ issuerAddress, holderAddress, credType, attributeYMD, issuerName, commitment }) {
  const subject = { id: didOf(holderAddress) };
  if (credType === 1) subject.birthDate = ymdToISO(attributeYMD);
  else { subject.studentOf = issuerName; subject.enrollmentValidUntil = ymdToISO(attributeYMD); }
  return {
    "@context": ["https://www.w3.org/2018/credentials/v1", "https://example.org/contexts/zk-commitment/v1"],
    type: ["VerifiableCredential", credType === 1 ? "BirthDateCredential" : "StudentCredential"],
    issuer: didOf(issuerAddress),
    issuanceDate: new Date().toISOString(),
    credentialSubject: subject,
    credentialStatus: {
      id: `eip155:${dep.chainId}:${dep.addresses.CredentialRegistry}`,
      type: "EthereumCredentialRegistryStatus2024",
      commitment: "0x" + BigInt(commitment).toString(16).padStart(64, "0"),
    },
  };
}

export async function signVC(signer, vc) {
  const sig = await signer.signMessage(canonical(vc));
  return { ...vc, proof: { type: "EthereumPersonalSignature2021", created: new Date().toISOString(), proofPurpose: "assertionMethod", verificationMethod: `${vc.issuer}#controller`, proofValue: sig } };
}

export const vcCredType = (vc) => (vc.type.includes("BirthDateCredential") ? 1 : 2);
export const vcAttributeYMD = (vc) => Number((vc.credentialSubject.birthDate ?? vc.credentialSubject.enrollmentValidUntil).replaceAll("-", ""));
export const vcCommitment = (vc) => BigInt(vc.credentialStatus.commitment);

// Vérifie : signature de l'émetteur + cohérence de l'engagement avec les données et l'identité du titulaire.
export function verifyVCLocally(vc, holderIdCommitment, holderAddress) {
  const { proof, ...body } = vc;
  if (!proof?.proofValue) throw new Error("Attestation sans signature.");
  const signer = verifyMessage(canonical(body), proof.proofValue);
  if (signer.toLowerCase() !== addrFromDid(vc.issuer).toLowerCase()) throw new Error("Signature de l'émetteur invalide.");
  if (vc.credentialSubject.id.toLowerCase() !== didOf(holderAddress).toLowerCase()) throw new Error("Cette attestation est destinée à un autre titulaire.");
  const expected = credentialCommitment(vcCredType(vc), vcAttributeYMD(vc), holderIdCommitment);
  if (expected !== vcCommitment(vc)) throw new Error("L'engagement de l'attestation ne correspond pas à vos données.");
  return signer;
}

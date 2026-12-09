import { BrowserProvider, JsonRpcProvider, Contract, Interface } from "ethers";
import deployment from "../deployment.json";
import { ymdFromTimestamp } from "./zk.js";

export const dep = deployment;
export const rpc = new JsonRpcProvider(dep.rpcUrl, undefined, { batchMaxCount: 1 });

export const contractsFor = (runner) => ({
  did: new Contract(dep.addresses.DIDRegistry, dep.abis.DIDRegistry, runner),
  creds: new Contract(dep.addresses.CredentialRegistry, dep.abis.CredentialRegistry, runner),
  pv: new Contract(dep.addresses.ProofVerifier, dep.abis.ProofVerifier, runner),
});

export const didOf = (addr) => `did:ethr:${dep.chainId}:${addr.toLowerCase()}`;
export const addrFromDid = (did) => did.split(":").pop();
export const short = (s, n = 6) => (s && s.length > 2 * n + 2 ? `${s.slice(0, n + 2)}…${s.slice(-n)}` : s);

export async function chainToday(provider = rpc) {
  const b = await provider.getBlock("latest");
  return ymdFromTimestamp(b.timestamp);
}

export async function metamaskSigner(requestAccess) {
  if (!window.ethereum) throw new Error("MetaMask n'est pas installé dans ce navigateur.");
  const bp = new BrowserProvider(window.ethereum);
  await bp.send(requestAccess ? "eth_requestAccounts" : "eth_accounts", []);
  const hex = "0x" + dep.chainId.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (e) {
    if (e.code === 4902 || e.code === -32603) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: hex, chainName: "Hardhat local", rpcUrls: [dep.rpcUrl], nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 } }],
      });
    } else throw e;
  }
  return new BrowserProvider(window.ethereum).getSigner();
}

export const STATUS_FR = [
  "Preuve valide",
  "Question inconnue du contrat",
  "Date de la preuve hors de la fenêtre autorisée",
  "Attestation inexistante, révoquée, ou émetteur non reconnu",
  "Mauvais type d'attestation pour cette question",
  "Preuve destinée à un autre vérificateur",
  "Preuve déjà utilisée (rejeu détecté)",
  "Preuve cryptographique invalide",
];

const ERR_FR = {
  AlreadyRegistered: "Une identité existe déjà pour ce compte.",
  NotRegistered: "Aucune identité enregistrée pour cette adresse.",
  NotController: "Ce compte ne contrôle pas cette identité.",
  Deactivated: "Cette identité est désactivée.",
  NotTrustedIssuer: "Ce compte n'est pas un émetteur approuvé.",
  IssuerHasNoActiveDID: "L'émetteur doit d'abord avoir une identité (DID) active.",
  AlreadyIssued: "Cette attestation a déjà été délivrée.",
  AlreadyRevoked: "Déjà révoquée.",
  NotAuthorizedToRevoke: "Seul l'émetteur d'origine peut révoquer.",
  OwnableUnauthorizedAccount: "Réservé à l'administrateur.",
};

// Décode une erreur personnalisée Solidity même quand ethers l'enveloppe ("could not coalesce error").
const ERR_IFACE = new Interface([...dep.abis.DIDRegistry, ...dep.abis.CredentialRegistry, ...dep.abis.ProofVerifier].filter((f) => f.type === "error"));
function decodeRevert(e) {
  const cands = [e?.data, e?.error?.data, e?.info?.error?.data, e?.info?.error?.data?.data, e?.error?.error?.data, e?.revert?.data];
  for (const c of cands) {
    const d = typeof c === "string" ? c : c?.data;
    if (typeof d === "string" && d.startsWith("0x") && d.length >= 10) {
      try { return ERR_IFACE.parseError(d); } catch { /* essai suivant */ }
    }
  }
  return null;
}

export function explainError(e) {
  const parsed = decodeRevert(e);
  const name = parsed?.name || e?.revert?.name || e?.errorName;
  const args = parsed?.args ?? e?.revert?.args ?? e?.errorArgs;
  if (name === "ProofRejected") return STATUS_FR[Number(args?.[0])] ?? "Preuve refusée";
  if (name) return ERR_FR[name] || name;
  const m = e?.shortMessage || e?.message || String(e);
  if (/ECONNREFUSED|failed to detect network|Failed to fetch|NETWORK_ERROR/i.test(m)) return "Nœud blockchain injoignable : lancez `npx hardhat node` puis le déploiement.";
  if (/user rejected|ACTION_REJECTED/i.test(m)) return "Transaction refusée dans le portefeuille.";
  return m.slice(0, 300);
}

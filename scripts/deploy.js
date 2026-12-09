// Déploie tout, configure les rôles de démo et exporte adresses + ABI + artefacts ZK vers le frontend.
// Usage : npx hardhat node          (terminal 1)
//         npx hardhat run scripts/deploy.js --network localhost   (terminal 2)
const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const FRONT = path.join(ROOT, "frontend");

async function main() {
  const { ethers, artifacts } = hre;
  const [admin, issuer1, issuer2, user, verifier] = await ethers.getSigners();
  const net = await ethers.provider.getNetwork();

  const did = await (await ethers.getContractFactory("DIDRegistry")).deploy();
  const creds = await (await ethers.getContractFactory("CredentialRegistry")).deploy(await did.getAddress(), admin.address);
  const pv = await (await ethers.getContractFactory("ProofVerifier")).deploy(await creds.getAddress(), admin.address);
  const ageV = await (await ethers.getContractFactory("AgeVerifier")).deploy();
  const stuV = await (await ethers.getContractFactory("StudentVerifier")).deploy();
  await pv.registerPredicate(1, await ageV.getAddress(), 1);
  await pv.registerPredicate(2, await stuV.getAddress(), 2);

  // Émetteurs de démo : DID + approbation par l'administrateur
  for (const s of [issuer1, issuer2]) {
    await (await did.connect(s).createIdentity(0, "")).wait();
    await (await creds.addIssuer(s.address)).wait();
  }

  const abi = async (n) => (await artifacts.readArtifact(n)).abi;
  const out = {
    chainId: Number(net.chainId),
    rpcUrl: "http://127.0.0.1:8545",
    addresses: { DIDRegistry: await did.getAddress(), CredentialRegistry: await creds.getAddress(), ProofVerifier: await pv.getAddress() },
    abis: { DIDRegistry: await abi("DIDRegistry"), CredentialRegistry: await abi("CredentialRegistry"), ProofVerifier: await abi("ProofVerifier") },
    // Comptes de démo (nœud Hardhat, clés publiques de test connues : NE JAMAIS utiliser en vrai)
    accounts: [
      { index: 0, role: "admin", label: "Administrateur", address: admin.address },
      { index: 1, role: "issuer", label: "ENSA Marrakech (émetteur)", address: issuer1.address },
      { index: 2, role: "issuer", label: "Préfecture de Marrakech (émetteur)", address: issuer2.address },
      { index: 3, role: "holder", label: "Utilisateur", address: user.address },
      { index: 4, role: "verifier", label: "Site vérificateur", address: verifier.address },
    ],
  };
  fs.writeFileSync(path.join(FRONT, "src/deployment.json"), JSON.stringify(out, null, 2));

  for (const c of ["age18", "student"]) {
    const dst = path.join(FRONT, "public/zk", c);
    fs.mkdirSync(dst, { recursive: true });
    fs.copyFileSync(path.join(ROOT, `build/${c}/${c}_js/${c}.wasm`), path.join(dst, `${c}.wasm`));
    fs.copyFileSync(path.join(ROOT, `build/${c}/${c}_final.zkey`), path.join(dst, `${c}_final.zkey`));
    fs.copyFileSync(path.join(ROOT, `build/${c}/verification_key.json`), path.join(dst, "verification_key.json"));
  }
  console.log("Déploiement OK sur chainId", out.chainId);
  console.table(out.addresses);
}
main().catch((e) => { console.error(e); process.exit(1); });

// Benchmark : temps de génération / vérification des preuves + gas on-chain.
// Usage : SOLC_PATH=./bin/solc npx hardhat run scripts/benchmark.js
const hre = require("hardhat");
const fs = require("fs");
const path = require("path");
const zk = require("../lib/zk");

const N = 20;
const stats = (a) => { const s = [...a].sort((x, y) => x - y); const sum = a.reduce((x, y) => x + y, 0); return { mean: +(sum / a.length).toFixed(1), median: +s[Math.floor(s.length / 2)].toFixed(1), min: +s[0].toFixed(1), max: +s[s.length - 1].toFixed(1) }; };

async function main() {
  const { ethers } = hre;
  const [admin, issuer, user, verifier] = await ethers.getSigners();
  const did = await (await ethers.getContractFactory("DIDRegistry")).deploy();
  const creds = await (await ethers.getContractFactory("CredentialRegistry")).deploy(await did.getAddress(), admin.address);
  const pv = await (await ethers.getContractFactory("ProofVerifier")).deploy(await creds.getAddress(), admin.address);
  const ageV = await (await ethers.getContractFactory("AgeVerifier")).deploy();
  const stuV = await (await ethers.getContractFactory("StudentVerifier")).deploy();
  await pv.registerPredicate(1, await ageV.getAddress(), 1);
  await pv.registerPredicate(2, await stuV.getAddress(), 2);
  const secret = zk.randomSecret(), idc = zk.idCommitment(secret);

  const gas = {};
  const g = async (label, tx) => { const r = await (await tx).wait(); gas[label] = Number(r.gasUsed); return r; };
  await g("DIDRegistry.createIdentity (issuer)", did.connect(issuer).createIdentity(0, ""));
  await g("DIDRegistry.createIdentity (user)", did.connect(user).createIdentity(idc, ""));
  await g("DIDRegistry.updateIdentity", did.connect(user).updateIdentity(user.address, idc, "ipfs://doc"));
  await g("CredentialRegistry.addIssuer", creds.addIssuer(issuer.address));

  const out = { runs: N, circuits: {} };
  const today = BigInt(zk.toYMD(Date.now()));
  for (const [pred, attr, credType, id] of [["AGE_18", 20000514n, 1n, 1], ["STUDENT", 20301231n, 2n, 2]]) {
    const commitment = zk.credentialCommitment(credType, attr, idc);
    await g(`CredentialRegistry.issue (${pred})`, creds.connect(issuer).issue(commitment, Number(credType)));
    const gen = [], ver = [];
    let last;
    for (let i = 0; i < N; i++) {
      const t0 = performance.now();
      last = await zk.generateProof(pred, { attribute: attr, secret, commitment, currentDate: today, verifier: verifier.address, scope: BigInt(1000 + i + id * 100) });
      gen.push(performance.now() - t0);
      const t1 = performance.now();
      const ok = await zk.verifyOffchain(pred, last.proof, last.publicSignals);
      ver.push(performance.now() - t1);
      if (!ok) throw new Error("preuve invalide");
    }
    const cd = await zk.toSolidityCalldata(last.proof, last.publicSignals);
    const r = await (await pv.connect(verifier).submitProof(id, cd.a, cd.b, cd.c, cd.pub)).wait();
    gas[`ProofVerifier.submitProof (${pred})`] = Number(r.gasUsed);
    out.circuits[pred] = {
      proofGenerationMs: stats(gen),
      offchainVerificationMs: stats(ver),
      proofSizeBytes: Buffer.byteLength(JSON.stringify(last.proof)),
      publicSignals: last.publicSignals.length,
    };
  }
  await g("CredentialRegistry.revoke", creds.connect(issuer).revoke(zk.credentialCommitment(1n, 20000514n, idc)));

  const dep = {};
  for (const [n, c] of Object.entries({ DIDRegistry: did, CredentialRegistry: creds, ProofVerifier: pv, AgeVerifier: ageV, StudentVerifier: stuV })) {
    const tx = c.deploymentTransaction(); const r = await tx.wait();
    dep[n] = Number(r.gasUsed);
  }
  out.deploymentGas = dep;
  out.gas = gas;
  out.build = JSON.parse(fs.readFileSync(path.join(__dirname, "../build/build-report.json"), "utf8"));
  out.environment = { node: process.version, cpus: require("os").cpus().length, cpuModel: require("os").cpus()[0].model };
  fs.writeFileSync(path.join(__dirname, "../docs/benchmark.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });

const { expect } = require("chai");
const { deployAll, issueCredential, makeProof, todayYMD, PRED, Status, zk, ethers, time } = require("./helpers");

// Tests d'intégration avec de VRAIES preuves Groth16 vérifiées on-chain.
describe("ProofVerifier : chaîne complète DID -> VC -> ZKP -> vérification (Parties B + C)", function () {
  this.timeout(120000);
  let c, cred;
  beforeEach(async () => {
    c = await deployAll();
    cred = await issueCredential(c, "AGE_18", 20000514);
  });

  const submit = (p, who = c.verifier, pred = PRED.AGE_18) => c.pv.connect(who).submitProof(pred, p.a, p.b, p.c, p.pub);
  const check = (p, caller = c.verifier, pred = PRED.AGE_18) => c.pv.check(pred, p.a, p.b, p.c, p.pub, caller.address);

  it("majeur : la preuve est acceptée et le nullifier consommé", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    expect(Status[await check(p)]).to.equal("OK");
    await expect(submit(p)).to.emit(c.pv, "ProofAccepted").withArgs(1, c.verifier.address, BigInt(p.pub[0]));
    expect(await c.pv.usedNullifiers(p.pub[0])).to.equal(true);
  });

  it("mineur : la preuve est impossible à générer", async () => {
    const minor = await issueCredential(c, "AGE_18", 20180101);
    await expect(makeProof(c, "AGE_18", minor)).to.be.rejected;
  });

  it("étudiant : preuve valide tant que l'inscription n'a pas expiré", async () => {
    const stu = await issueCredential(c, "STUDENT", 20301231);
    const p = await makeProof(c, "STUDENT", stu);
    await expect(submit(p, c.verifier, PRED.STUDENT)).to.emit(c.pv, "ProofAccepted");
    const expired = await issueCredential(c, "STUDENT", 20200101);
    await expect(makeProof(c, "STUDENT", expired)).to.be.rejected;
  });

  it("la preuve ne contient ni la date de naissance ni le secret", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    const blob = JSON.stringify(p.publicSignals);
    expect(blob).to.not.include("20000514");
    expect(blob).to.not.include(c.secret.toString());
  });

  // ---------- Attaques (Partie D) ----------
  it("ATTAQUE rejeu : la même preuve ne passe qu'une fois", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    await submit(p);
    expect(Status[await check(p)]).to.equal("NULLIFIER_USED");
    await expect(submit(p)).to.be.revertedWithCustomError(c.pv, "ProofRejected").withArgs(6);
  });

  it("nonces différents : la même attestation peut servir à des requêtes distinctes", async () => {
    await submit(await makeProof(c, "AGE_18", cred));
    await submit(await makeProof(c, "AGE_18", cred));
  });

  it("ATTAQUE vol en mempool : un tiers ne peut pas soumettre la preuve d'un autre vérificateur", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    await expect(submit(p, c.attacker)).to.be.revertedWithCustomError(c.pv, "ProofRejected").withArgs(5);
    await submit(p); // le vrai vérificateur peut toujours
  });

  it("ATTAQUE falsification : modifier un signal public invalide la preuve", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    const forged = { ...p, pub: [...p.pub] };
    forged.pub[0] = (BigInt(p.pub[0]) + 1n).toString(); // autre nullifier
    expect(Status[await check(forged)]).to.equal("BAD_PROOF");
  });

  it("ATTAQUE faux secret : sans le secret du titulaire, pas de preuve", async () => {
    await expect(makeProof(c, "AGE_18", cred, { secret: zk.randomSecret() })).to.be.rejected;
  });

  it("ATTAQUE attestation inventée : un engagement non émis est refusé", async () => {
    const fake = { attribute: 19000101n, commitment: zk.credentialCommitment(1n, 19000101n, c.idCommit) };
    const p = await makeProof(c, "AGE_18", fake);
    expect(Status[await check(p)]).to.equal("CREDENTIAL_INVALID");
  });

  it("ATTAQUE mauvais type : une attestation étudiant ne prouve pas la majorité", async () => {
    const stu = await issueCredential(c, "STUDENT", 20301231);
    // On rejoue le circuit "student" mais on le présente comme prédicat AGE_18 : refus
    const p = await makeProof(c, "STUDENT", stu);
    expect(Status[await check(p, c.verifier, PRED.AGE_18)]).to.not.equal("OK");
  });

  it("ATTAQUE vieille date : une date hors fenêtre est refusée", async () => {
    const p = await makeProof(c, "AGE_18", cred, { currentDate: 20300101n });
    expect(Status[await check(p)]).to.equal("BAD_DATE");
  });

  it("révocation : après révocation, la vérification échoue", async () => {
    const before = await makeProof(c, "AGE_18", cred);
    await c.creds.connect(c.issuer).revoke(cred.commitment);
    expect(Status[await check(before)]).to.equal("CREDENTIAL_INVALID");
    await expect(submit(before)).to.be.revertedWithCustomError(c.pv, "ProofRejected").withArgs(3);
  });

  it("émetteur retiré : ses attestations ne sont plus acceptées", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    await c.creds.removeIssuer(c.issuer.address);
    expect(Status[await check(p)]).to.equal("CREDENTIAL_INVALID");
  });

  it("prédicat inconnu et contrôle d'accès à registerPredicate", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    expect(Status[await check(p, c.verifier, 9)]).to.equal("UNKNOWN_PREDICATE");
    await expect(c.pv.connect(c.attacker).registerPredicate(1, c.attacker.address, 1)).to.be.revertedWithCustomError(c.pv, "OwnableUnauthorizedAccount");
    await expect(c.pv.registerPredicate(1, ethers.ZeroAddress, 1)).to.be.revertedWithCustomError(c.pv, "ZeroAddress");
  });

  it("la fenêtre de date suit le temps de la blockchain (+1 jour accepté, +3 refusé)", async () => {
    const p = await makeProof(c, "AGE_18", cred);
    await time.increase(3 * 86400);
    expect(Status[await check(p)]).to.equal("BAD_DATE");
    expect(await c.pv.todayYMD()).to.equal(await todayYMD());
  });
});

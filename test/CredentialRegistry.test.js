const { expect } = require("chai");
const { deployAll, zk, ethers } = require("./helpers");

describe("CredentialRegistry (Partie C)", () => {
  let c;
  const com = (n) => zk.credentialCommitment(1n, BigInt(n), 5n);
  beforeEach(async () => { c = await deployAll(); });

  it("un émetteur de confiance délivre une attestation", async () => {
    await expect(c.creds.connect(c.issuer).issue(com(20000101), 1)).to.emit(c.creds, "CredentialIssued");
    expect(await c.creds.isValid(com(20000101))).to.equal(true);
    const cr = await c.creds.getCredential(com(20000101));
    expect(cr.issuer).to.equal(c.issuer.address);
  });

  it("refuse un émetteur non approuvé", async () => {
    await expect(c.creds.connect(c.issuer2).issue(com(1), 1)).to.be.revertedWithCustomError(c.creds, "NotTrustedIssuer");
    await expect(c.creds.connect(c.attacker).issue(com(1), 1)).to.be.revertedWithCustomError(c.creds, "NotTrustedIssuer");
  });

  it("seul le propriétaire gère les émetteurs, qui doivent avoir un DID actif", async () => {
    await expect(c.creds.connect(c.attacker).addIssuer(c.attacker.address)).to.be.revertedWithCustomError(c.creds, "OwnableUnauthorizedAccount");
    await expect(c.creds.addIssuer(c.attacker.address)).to.be.revertedWithCustomError(c.creds, "IssuerHasNoActiveDID");
    await c.creds.addIssuer(c.issuer2.address);
    await c.creds.connect(c.issuer2).issue(com(2), 1);
  });

  it("refuse les engagements invalides, doublons et types inconnus", async () => {
    await expect(c.creds.connect(c.issuer).issue(0, 1)).to.be.revertedWithCustomError(c.creds, "InvalidCommitment");
    await expect(c.creds.connect(c.issuer).issue(zk.FIELD, 1)).to.be.revertedWithCustomError(c.creds, "InvalidCommitment");
    await expect(c.creds.connect(c.issuer).issue(com(3), 9)).to.be.revertedWithCustomError(c.creds, "InvalidType");
    await c.creds.connect(c.issuer).issue(com(3), 1);
    await expect(c.creds.connect(c.issuer).issue(com(3), 1)).to.be.revertedWithCustomError(c.creds, "AlreadyIssued");
  });

  it("révoque : par l'émetteur ou l'admin seulement, une seule fois", async () => {
    await c.creds.connect(c.issuer).issue(com(4), 1);
    await expect(c.creds.connect(c.attacker).revoke(com(4))).to.be.revertedWithCustomError(c.creds, "NotAuthorizedToRevoke");
    await expect(c.creds.connect(c.user).revoke(com(4))).to.be.revertedWithCustomError(c.creds, "NotAuthorizedToRevoke");
    await expect(c.creds.connect(c.issuer).revoke(com(4))).to.emit(c.creds, "CredentialRevoked");
    expect(await c.creds.isValid(com(4))).to.equal(false);
    expect(await c.creds.isRevoked(com(4))).to.equal(true);
    await expect(c.creds.connect(c.issuer).revoke(com(4))).to.be.revertedWithCustomError(c.creds, "AlreadyRevoked");
    await expect(c.creds.revoke(com(99))).to.be.revertedWithCustomError(c.creds, "UnknownCredential");
  });

  it("l'admin peut révoquer ; retirer un émetteur invalide ses attestations", async () => {
    await c.creds.connect(c.issuer).issue(com(5), 1);
    await c.creds.connect(c.issuer).issue(com(6), 1);
    await c.creds.revoke(com(5));
    expect(await c.creds.isValid(com(5))).to.equal(false);
    await c.creds.removeIssuer(c.issuer.address);
    expect(await c.creds.isValid(com(6))).to.equal(false);
  });
});

describe("Durcissement issu de l'audit (Partie D)", () => {
  it("désactiver le DID d'un émetteur invalide ses attestations", async () => {
    const c = await deployAll();
    const commitment = zk.credentialCommitment(1n, 20000101n, 5n);
    await c.creds.connect(c.issuer).issue(commitment, 1);
    expect(await c.creds.isValid(commitment)).to.equal(true);
    await c.did.connect(c.issuer).deactivateIdentity(c.issuer.address);
    expect(await c.creds.isValid(commitment)).to.equal(false);
  });

  it("transfert de propriété en 2 étapes (Ownable2Step) : une mauvaise adresse ne prend pas le contrôle", async () => {
    const c = await deployAll();
    await c.creds.transferOwnership(c.attacker.address);
    expect(await c.creds.owner()).to.equal(c.admin.address); // pas encore transféré
    await expect(c.creds.connect(c.user).acceptOwnership()).to.be.reverted;
    await c.creds.connect(c.attacker).acceptOwnership();
    expect(await c.creds.owner()).to.equal(c.attacker.address);
    await c.pv.transferOwnership(c.user.address);
    expect(await c.pv.owner()).to.equal(c.admin.address);
  });
});

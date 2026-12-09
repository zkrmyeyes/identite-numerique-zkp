const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("DIDRegistry (Partie A)", () => {
  let did, a, b;
  beforeEach(async () => {
    [a, b] = await ethers.getSigners();
    did = await (await ethers.getContractFactory("DIDRegistry")).deploy();
  });

  it("crée et résout une identité", async () => {
    await expect(did.connect(a).createIdentity(123n, "ipfs://x")).to.emit(did, "DIDCreated").withArgs(a.address, a.address, 123n);
    const id = await did.resolve(a.address);
    expect(id.controller).to.equal(a.address);
    expect(id.idCommitment).to.equal(123n);
    expect(id.active).to.equal(true);
    expect(await did.exists(a.address)).to.equal(true);
  });

  it("refuse la création en double", async () => {
    await did.createIdentity(1n, "");
    await expect(did.createIdentity(2n, "")).to.be.revertedWithCustomError(did, "AlreadyRegistered");
  });

  it("met à jour (contrôleur uniquement)", async () => {
    await did.connect(a).createIdentity(1n, "");
    await did.connect(a).updateIdentity(a.address, 9n, "ipfs://new");
    expect((await did.resolve(a.address)).idCommitment).to.equal(9n);
    await expect(did.connect(b).updateIdentity(a.address, 5n, "")).to.be.revertedWithCustomError(did, "NotController");
  });

  it("refuse la mise à jour d'une identité inconnue", async () => {
    await expect(did.updateIdentity(b.address, 1n, "")).to.be.revertedWithCustomError(did, "NotRegistered");
    await expect(did.resolve(b.address)).to.be.revertedWithCustomError(did, "NotRegistered");
  });

  it("change de contrôleur (rotation de clé) et révoque l'ancien", async () => {
    await did.connect(a).createIdentity(1n, "");
    await did.connect(a).changeController(a.address, b.address);
    await did.connect(b).updateIdentity(a.address, 7n, "");
    await expect(did.connect(a).updateIdentity(a.address, 8n, "")).to.be.revertedWithCustomError(did, "NotController");
    await expect(did.connect(b).changeController(a.address, ethers.ZeroAddress)).to.be.revertedWithCustomError(did, "ZeroAddress");
  });

  it("désactive l'identité", async () => {
    await did.connect(a).createIdentity(1n, "");
    await did.connect(a).deactivateIdentity(a.address);
    expect(await did.isActive(a.address)).to.equal(false);
    await expect(did.connect(a).updateIdentity(a.address, 2n, "")).to.be.revertedWithCustomError(did, "Deactivated");
  });

  it("produit un DID Document JSON valide (W3C DID Core)", async () => {
    await did.connect(a).createIdentity(255n, "ipfs://doc");
    const doc = JSON.parse(await did.resolveDocument(a.address));
    expect(doc["@context"][0]).to.equal("https://www.w3.org/ns/did/v1");
    expect(doc.id).to.equal(`did:ethr:31337:${a.address.toLowerCase()}`);
    expect(doc.verificationMethod[0].type).to.equal("EcdsaSecp256k1RecoveryMethod2020");
    expect(doc.verificationMethod[0].blockchainAccountId).to.equal(`eip155:31337:${a.address.toLowerCase()}`);
    expect(doc.service[0].serviceEndpoint).to.equal("ipfs://doc");
    expect(BigInt(doc.zkIdCommitment)).to.equal(255n);
    expect(doc.deactivated).to.equal(false);
  });
});

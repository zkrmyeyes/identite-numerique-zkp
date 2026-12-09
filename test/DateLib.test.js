const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("DateLib : conversion timestamp -> YYYYMMDD", () => {
  let h;
  before(async () => { h = await (await ethers.getContractFactory("DateLibHarness")).deploy(); });
  const js = (t) => { const d = new Date(t * 1000); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };

  it("dates remarquables (bissextiles, changements d'année/siècle)", async () => {
    for (const iso of ["1970-01-01", "1999-12-31", "2000-02-29", "2000-03-01", "2024-02-29", "2024-12-31", "2026-12-08", "2100-02-28", "2100-03-01", "2400-02-29"]) {
      const t = Date.parse(iso + "T12:34:56Z") / 1000;
      expect(await h.ymd(t)).to.equal(js(t), iso);
    }
  });

  it("identique à JavaScript sur 500 timestamps aléatoires (1970 à 2100)", async () => {
    for (let i = 0; i < 500; i++) {
      const t = Math.floor(Math.random() * 4.1e9);
      expect(await h.ymd(t)).to.equal(js(t));
    }
  });
});

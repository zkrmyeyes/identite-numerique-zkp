// Compile les circuits, fait la cérémonie (DEV uniquement), exporte clés et verifiers Solidity.
// Usage : node scripts/build-circuits.js
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const BUILD = path.join(ROOT, "build");
const CIRCOM = process.env.CIRCOM || (fs.existsSync(path.join(ROOT, "bin/circom")) ? path.join(ROOT, "bin/circom") : "circom");
const SNARKJS = path.join(ROOT, "node_modules/.bin/snarkjs");
const PTAU_POWER = 13;

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "pipe", cwd: ROOT, ...opts }).toString();
const entropy = () => crypto.randomBytes(32).toString("hex");
const timings = {};
const time = (label, fn) => { const t = process.hrtime.bigint(); const r = fn(); timings[label] = Number(process.hrtime.bigint() - t) / 1e6; return r; };

fs.mkdirSync(BUILD, { recursive: true });
const ptau = path.join(BUILD, `pot${PTAU_POWER}_final.ptau`);

if (!fs.existsSync(ptau)) {
  console.log(`> Powers of Tau (2^${PTAU_POWER}) – DEV ONLY, pas une vraie cérémonie multi-parties`);
  const p0 = path.join(BUILD, "pot_0000.ptau"), p1 = path.join(BUILD, "pot_0001.ptau");
  time("ptau_new", () => run(SNARKJS, ["powersoftau", "new", "bn128", String(PTAU_POWER), p0]));
  time("ptau_contribute", () => run(SNARKJS, ["powersoftau", "contribute", p0, p1, "--name=dev", `-e=${entropy()}`]));
  time("ptau_prepare", () => run(SNARKJS, ["powersoftau", "prepare", "phase2", p1, ptau]));
  fs.rmSync(p0); fs.rmSync(p1);
}

const circuits = [
  { name: "age18", verifier: "AgeVerifier" },
  { name: "student", verifier: "StudentVerifier" },
];
const report = {};

for (const c of circuits) {
  console.log(`> Circuit ${c.name}`);
  const dir = path.join(BUILD, c.name);
  fs.mkdirSync(dir, { recursive: true });
  time(`${c.name}_compile`, () => run(CIRCOM, [`circuits/${c.name}.circom`, "--r1cs", "--wasm", "--sym", "-l", "node_modules", "-o", dir]));
  const r1cs = path.join(dir, `${c.name}.r1cs`);
  const info = run(SNARKJS, ["r1cs", "info", r1cs]);
  const constraints = Number((info.match(/# of Constraints:\s*(\d+)/) || [])[1]);
  const z0 = path.join(dir, `${c.name}_0000.zkey`), zf = path.join(dir, `${c.name}_final.zkey`);
  time(`${c.name}_setup`, () => run(SNARKJS, ["groth16", "setup", r1cs, ptau, z0]));
  time(`${c.name}_contribute`, () => run(SNARKJS, ["zkey", "contribute", z0, zf, "--name=dev", `-e=${entropy()}`]));
  fs.rmSync(z0);
  run(SNARKJS, ["zkey", "export", "verificationkey", zf, path.join(dir, "verification_key.json")]);
  const sol = path.join(ROOT, "contracts/verifiers", `${c.verifier}.sol`);
  run(SNARKJS, ["zkey", "export", "solidityverifier", zf, sol]);
  fs.writeFileSync(sol, fs.readFileSync(sol, "utf8").replace(/contract Groth16Verifier/, `contract ${c.verifier}`));
  report[c.name] = { constraints, zkeyBytes: fs.statSync(zf).size, wasmBytes: fs.statSync(path.join(dir, `${c.name}_js/${c.name}.wasm`)).size };
}
fs.writeFileSync(path.join(BUILD, "build-report.json"), JSON.stringify({ timingsMs: timings, circuits: report }, null, 2));
console.log(JSON.stringify({ timingsMs: timings, circuits: report }, null, 2));

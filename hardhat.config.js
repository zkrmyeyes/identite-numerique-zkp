require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
require("@nomicfoundation/hardhat-network-helpers");
const { subtask } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");

// Sur ta machine : Hardhat télécharge solc tout seul, rien à faire.
// Dans un environnement sans accès à binaries.soliditylang.org, on peut
// pointer vers un binaire local :  SOLC_PATH=./bin/solc npx hardhat test
if (process.env.SOLC_PATH) {
  subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
    if (args.solcVersion === "0.8.24") {
      return {
        compilerPath: require("path").resolve(process.env.SOLC_PATH),
        isSolcJs: false,
        version: "0.8.24",
        longVersion: "0.8.24+commit.e11b9ed9",
      };
    }
    return runSuper();
  });
}

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris" },
  },
  networks: {
    localhost: { url: "http://127.0.0.1:8545" },
  },
  paths: { sources: "./contracts", tests: "./test" },
};

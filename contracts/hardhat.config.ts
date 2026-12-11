import "@fhevm/hardhat-plugin";
import "@nomicfoundation/hardhat-chai-matchers";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-verify";
import "@typechain/hardhat";
import "hardhat-deploy";
import "hardhat-gas-reporter";
import type { HardhatUserConfig } from "hardhat/config";
import { vars } from "hardhat/config";
import "solidity-coverage";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import "./tasks/accounts";

// Run 'npx hardhat vars setup' to see the list of variables that need to be set

const MNEMONIC: string = vars.get("MNEMONIC", "test test test test test test test test test test test junk");
const INFURA_API_KEY: string = vars.get("INFURA_API_KEY", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz");

// The game's test wallet lives in the repo-root .env (PRIVATE_KEY, optional SEPOLIA_RPC_URL). Never logged.
const ROOT_ENV = resolve(__dirname, "../.env");
if (existsSync(ROOT_ENV)) process.loadEnvFile(ROOT_ENV);
/**
 * Accept the key the way people paste it into a host's dashboard: with or without 0x, quotes, or a leading
 * "PRIVATE_KEY=". A malformed key fails loudly (the value itself is never printed).
 */
function normaliseKey(raw: string | undefined): string | undefined {
  const k = raw?.trim().replace(/^PRIVATE_KEY=/, "").replace(/^["']|["']$/g, "").trim();
  if (!k) return undefined;
  const hex = k.startsWith("0x") ? k : `0x${k}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) throw new Error("PRIVATE_KEY is not a 32-byte hex private key (check what was pasted)");
  return hex;
}
const PRIVATE_KEY = normaliseKey(process.env.PRIVATE_KEY);
const SEPOLIA_RPC_URL =
  process.env.SEPOLIA_RPC_URL?.trim() ||
  (INFURA_API_KEY.startsWith("zzz") ? "https://ethereum-sepolia-rpc.publicnode.com" : `https://sepolia.infura.io/v3/${INFURA_API_KEY}`);

const config: HardhatUserConfig = {
  defaultNetwork: "hardhat",
  namedAccounts: {
    deployer: 0,
  },
  // public source verification that needs no API key
  sourcify: {
    enabled: true,
  },
  etherscan: {
    // without a key only Sourcify runs
    enabled: vars.has("ETHERSCAN_API_KEY"),
    apiKey: {
      sepolia: vars.get("ETHERSCAN_API_KEY", ""),
    },
  },
  gasReporter: {
    currency: "USD",
    enabled: process.env.REPORT_GAS ? true : false,
    excludeContracts: [],
  },
  networks: {
    hardhat: {
      accounts: {
        mnemonic: MNEMONIC,
      },
      chainId: 31337,
    },
    anvil: {
      accounts: {
        mnemonic: MNEMONIC,
        path: "m/44'/60'/0'/0/",
        count: 10,
      },
      chainId: 31337,
      url: "http://localhost:8545",
    },
    sepolia: {
      accounts: PRIVATE_KEY
        ? [PRIVATE_KEY]
        : {
            mnemonic: MNEMONIC,
            path: "m/44'/60'/0'/0/",
            count: 10,
          },
      chainId: 11155111,
      url: SEPOLIA_RPC_URL,
    },
  },
  paths: {
    artifacts: "./artifacts",
    cache: "./cache",
    sources: "./contracts",
    tests: "./test",
  },
  solidity: {
    version: "0.8.27",
    settings: {
      metadata: {
        // Not including the metadata hash
        // https://github.com/paulrberg/hardhat-template/issues/31
        bytecodeHash: "none",
      },
      // Disable the optimizer when debugging
      // https://hardhat.org/hardhat-network/#solidity-optimizer-support
      optimizer: {
        enabled: true,
        runs: 800,
      },
      evmVersion: "cancun",
    },
  },
  typechain: {
    outDir: "types",
    target: "ethers-v6",
  },
};

export default config;

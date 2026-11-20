import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const deployed = await hre.deployments.deploy("DustVault", { from: deployer, log: true });
  console.log(`DustVault contract: `, deployed.address);
};
export default func;
func.id = "deploy_dustVault"; // id required to prevent reexecution
func.tags = ["DustVault"];

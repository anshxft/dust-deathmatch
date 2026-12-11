import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const deployed = await hre.deployments.deploy("DustArena", { from: deployer, log: true });
  const arena = await hre.ethers.getContractAt("DustArena", deployed.address);
  console.log(`DustArena contract: `, deployed.address);
  console.log(`DustCoin (ERC-7984): `, await arena.coin());
};
export default func;
func.id = "deploy_dustArena"; // id required to prevent reexecution
func.tags = ["DustArena"];

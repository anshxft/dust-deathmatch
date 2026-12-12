import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  // the market is tied to an arena that already exists; on a test chain the arena script runs first (file order)
  const arena = await hre.deployments.get("DustArena");
  const deployed = await hre.deployments.deploy("BlackMarket", { from: deployer, args: [arena.address], log: true });
  console.log(`BlackMarket contract: `, deployed.address);
};
export default func;
func.id = "deploy_blackMarket"; // id required to prevent reexecution
func.tags = ["BlackMarket"];

import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedDustLoot = await deploy("DustLoot", {
    from: deployer,
    log: true,
  });

  console.log(`DustLoot contract: `, deployedDustLoot.address);
};
export default func;
func.id = "deploy_dustLoot"; // id required to prevent reexecution
func.tags = ["DustLoot"];

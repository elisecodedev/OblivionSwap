import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, log } = hre.deployments;

  const deployment = await deploy("ConfidentialUSDT", {
    from: deployer,
    args: [deployer],
    log: true,
  });

  log(`ConfidentialUSDT contract deployed to ${deployment.address}`);
};

export default func;
func.id = "deploy_confidential_usdt";
func.tags = ["ConfidentialUSDT"];

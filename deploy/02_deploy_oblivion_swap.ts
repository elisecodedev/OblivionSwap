import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, execute, get, log, read } = hre.deployments;

  const cusdt = await get("ConfidentialUSDT");

  const swap = await deploy("OblivionSwap", {
    from: deployer,
    args: [cusdt.address],
    log: true,
  });

  const currentMinter = await read("ConfidentialUSDT", "minter");
  if (currentMinter.toLowerCase() !== swap.address.toLowerCase()) {
    await execute("ConfidentialUSDT", { from: deployer, log: true }, "setMinter", swap.address);
    log(`Updated cUSDT minter to OblivionSwap (${swap.address})`);
  }

  log(`OblivionSwap contract deployed to ${swap.address}`);
};

export default func;
func.id = "deploy_oblivion_swap";
func.tags = ["OblivionSwap"];
func.dependencies = ["ConfidentialUSDT"];

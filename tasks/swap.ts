import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:swap-info", "Prints deployed swap and token addresses").setAction(async function (_args: TaskArguments, hre) {
  const { deployments } = hre;
  const swap = await deployments.get("OblivionSwap");
  const cusdt = await deployments.get("ConfidentialUSDT");
  console.log(`OblivionSwap: ${swap.address}`);
  console.log(`ConfidentialUSDT: ${cusdt.address}`);
});

task("task:swap-quote", "Returns the cUSDT amount for an ETH amount (in ETH units)")
  .addParam("eth", "ETH amount, e.g. 0.1")
  .setAction(async function (taskArgs: TaskArguments, hre) {
    const { deployments, ethers } = hre;
    const swapDeployment = await deployments.get("OblivionSwap");
    const swap = await ethers.getContractAt("OblivionSwap", swapDeployment.address);

    const valueWei = ethers.parseEther(taskArgs.eth as string);
    const quoted = await swap.quoteEthToCusdt(valueWei);
    console.log(`Quote for ${taskArgs.eth} ETH => ${quoted.toString()} cUSDT (6 decimals)`);
  });

task("task:swap", "Swaps ETH for cUSDT using the deployed swap contract")
  .addParam("eth", "ETH amount, e.g. 0.1")
  .addOptionalParam("to", "Optional recipient address")
  .setAction(async function (taskArgs: TaskArguments, hre) {
    const { deployments, ethers } = hre;
    const [signer] = await ethers.getSigners();
    const swapDeployment = await deployments.get("OblivionSwap");
    const swap = await ethers.getContractAt("OblivionSwap", swapDeployment.address);

    const valueWei = ethers.parseEther(taskArgs.eth as string);
    const recipient = (taskArgs.to as string | undefined) ?? signer.address;
    const tx =
      taskArgs.to !== undefined
        ? await swap.connect(signer).swapTo(recipient, { value: valueWei })
        : await swap.connect(signer).swap({ value: valueWei });

    console.log(`Swap tx submitted: ${tx.hash}`);
    const receipt = await tx.wait();
    console.log(`Swap mined: status=${receipt?.status}`);
  });

task("task:cusdt-balance", "Decrypts a cUSDT balance for an address")
  .addOptionalParam("account", "Address to inspect (defaults to first signer)")
  .setAction(async function (taskArgs: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();

    const [signer] = await ethers.getSigners();
    const target = (taskArgs.account as string | undefined) ?? signer.address;

    const cusdtDeployment = await deployments.get("ConfidentialUSDT");
    const cusdt = await ethers.getContractAt("ConfidentialUSDT", cusdtDeployment.address);
    const encrypted = await cusdt.confidentialBalanceOf(target);
    console.log(`Encrypted balance handle for ${target}: ${encrypted}`);

    if (encrypted === ethers.ZeroHash) {
      console.log("Balance is zero (uninitialized)");
      return;
    }

    const clear = await fhevm.userDecryptEuint(FhevmType.euint64, encrypted, cusdtDeployment.address, signer);
    console.log(`Decrypted balance: ${clear.toString()} (6 decimals)`);
  });

import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { ConfidentialUSDT, ConfidentialUSDT__factory, OblivionSwap, OblivionSwap__factory } from "../types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

describe("OblivionSwap", function () {
  let signers: Signers;
  let cusdt: ConfidentialUSDT;
  let swap: OblivionSwap;
  let cusdtAddress: string;

  before(async function () {
    const all = await ethers.getSigners();
    signers = { deployer: all[0], alice: all[1], bob: all[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      this.skip();
    }

    const cusdtFactory = (await ethers.getContractFactory(
      "ConfidentialUSDT",
    )) as unknown as ConfidentialUSDT__factory;
    cusdt = await cusdtFactory.deploy(signers.deployer.address);
    cusdtAddress = await cusdt.getAddress();

    const swapFactory = (await ethers.getContractFactory("OblivionSwap")) as unknown as OblivionSwap__factory;
    swap = await swapFactory.deploy(cusdtAddress);

    await cusdt.connect(signers.deployer).setMinter(await swap.getAddress());
  });

  it("mints cUSDT at the fixed rate for a swap", async function () {
    const value = ethers.parseEther("1");
    await swap.connect(signers.alice).swap({ value });

    const encryptedBalance = await cusdt.confidentialBalanceOf(signers.alice.address);
    const clearBalance = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedBalance,
      cusdtAddress,
      signers.alice,
    );

    expect(clearBalance).to.eq(2500n * 1_000_000n);
  });

  it("allows swapping to a different recipient", async function () {
    const value = ethers.parseEther("0.5");
    await swap.connect(signers.alice).swapTo(signers.bob.address, { value });

    const encryptedBalance = await cusdt.confidentialBalanceOf(signers.bob.address);
    const clearBalance = await fhevm.userDecryptEuint(FhevmType.euint64, encryptedBalance, cusdtAddress, signers.bob);

    expect(clearBalance).to.eq(1250n * 1_000_000n);
  });

  it("quotes the expected output for an ETH amount", async function () {
    const quote = await swap.quoteEthToCusdt(ethers.parseEther("1"));
    expect(quote).to.eq(2500n * 1_000_000n);
  });

  it("reverts when value is zero", async function () {
    await expect(swap.connect(signers.alice).swap({ value: 0 })).to.be.revertedWithCustomError(swap, "InvalidValue");
  });

  it("prevents non-minters from minting cUSDT directly", async function () {
    await expect(cusdt.connect(signers.alice).mint(signers.alice.address, 1)).to.be.revertedWithCustomError(
      cusdt,
      "Unauthorized",
    );
  });
});

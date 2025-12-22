# OblivionSwap

OblivionSwap is a fixed-rate ETH → cUSDT swap that keeps balances encrypted on-chain using Zama FHEVM. Users can swap
ETH at a constant 1 ETH = 2,500 cUSDT rate, view an encrypted balance handle, and decrypt the clear balance on demand
through the Zama relayer.

## At a glance

- Fixed price swap: 1 ETH = 2,500 cUSDT (cUSDT has 6 decimals)
- Confidential balances: encrypted in the ERC7984 token contract
- User-controlled decryption: relayer flow via EIP-712 signatures
- Sepolia deployment flow with Hardhat + hardhat-deploy
- Frontend uses viem for reads and ethers for writes (no Tailwind, no frontend env vars)

## Why this project exists

**Problem**: Most swaps expose balances and trade history directly on-chain, making it trivial to track portfolio size
and activity. Even when the swap price is fixed, users still reveal sensitive information just by interacting with the
contract.

**Solution**: OblivionSwap mints an encrypted ERC7984 token (cUSDT) when a user swaps ETH. Balances remain encrypted on
chain, and only the user (with explicit signatures) can request decryption via the Zama relayer when needed.

## Advantages

- **Privacy by default**: balances are encrypted on-chain, not merely hidden in the UI.
- **Predictable pricing**: fixed exchange rate simplifies UX and removes slippage.
- **Simple contract surface**: two public swap entrypoints plus a pure quote function.
- **Explicit trust boundaries**: only the swap contract can mint cUSDT (minter role).
- **Clear separation of reads/writes**: viem handles reads; ethers handles transactions.
- **Frontend configuration is explicit**: contract addresses and ABIs are set in code, not environment variables.

## What gets built

### Smart contracts

- **ConfidentialUSDT** (`contracts/ConfidentialUSDT.sol`)
  - ERC7984-based token with encrypted balances.
  - Uses Zama FHE library to mint encrypted `euint64` values.
  - Owner-managed `minter` role; only the minter can call `mint`.
- **OblivionSwap** (`contracts/OblivionSwap.sol`)
  - Accepts ETH and mints cUSDT at a constant rate.
  - Functions:
    - `swap()` for self-minting
    - `swapTo(address recipient)` for minting to another address
    - `quoteEthToCusdt(uint256 ethAmountWei)` for deterministic price quotes
  - Owner-only `withdraw` to move collected ETH.

### Frontend

- **Location**: `home/`
- **Framework**: React + Vite
- **Wallet**: RainbowKit + wagmi
- **Reads**: viem (via wagmi hooks)
- **Writes**: ethers v6
- **Relayer**: Zama relayer flow to decrypt the confidential balance
- **No frontend env vars**: addresses and ABIs live in `home/src/config/contracts.ts`
- **No Tailwind**: custom CSS only

## How it works

### Swap flow

1. User enters an ETH amount and optional recipient.
2. UI computes the fixed output: `ethWei * 2,500 * 10^6 / 10^18`.
3. Transaction calls `swap()` or `swapTo(recipient)` on `OblivionSwap`.
4. `OblivionSwap` mints `cUSDT` by calling `ConfidentialUSDT.mint`.
5. The balance is stored encrypted on-chain.

### Decryption flow (frontend)

1. UI reads the encrypted balance handle with `confidentialBalanceOf` (viem).
2. User signs an EIP-712 payload to authorize decryption.
3. Zama relayer returns the clear balance to the client.
4. UI formats the `cUSDT` value with 6 decimals.

## Fixed-rate economics

- **Rate**: `1 ETH = 2,500 cUSDT`
- **Decimals**: cUSDT uses 6 decimals, so `1 ETH → 2,500,000,000` base units.
- **Mint bound**: cUSDT mint amount fits into `uint64` to match encrypted type.

## Project structure

```
OblivionSwap/
├── contracts/                 # Solidity contracts
│   ├── ConfidentialUSDT.sol   # ERC7984 encrypted token
│   └── OblivionSwap.sol       # Fixed-rate swap
├── deploy/                    # Hardhat deploy scripts
├── tasks/                     # Custom Hardhat tasks
├── test/                      # Contract tests
├── deployments/               # Deployment artifacts (ABI source)
├── home/                      # Frontend (React + Vite)
└── hardhat.config.ts          # Hardhat configuration
```

## Tech stack

### Smart contract stack

- Solidity `0.8.27`
- Hardhat + hardhat-deploy
- Zama FHEVM Solidity SDK
- OpenZeppelin ERC7984 confidential token
- TypeChain (ethers v6)

### Frontend stack

- React + Vite
- wagmi + viem (reads)
- ethers v6 (writes)
- RainbowKit (wallet UI)
- Zama relayer SDK

## Local development

### Prerequisites

- Node.js 20+
- npm

### Install dependencies

```bash
npm install
```

### Compile

```bash
npm run compile
```

### Test (local FHEVM mock)

```bash
npm run test
```

### Run tasks

```bash
npx hardhat task:swap-info
npx hardhat task:swap-quote --eth 0.1
npx hardhat task:swap --eth 0.1
npx hardhat task:cusdt-balance --account 0x...
```

## Deployment flow (required order)

1. **Start a local node** (optional, for local testing)
   ```bash
   npx hardhat node
   ```
2. **Deploy locally**
   ```bash
   npx hardhat deploy --network localhost
   ```
3. **Run tasks and tests** (must pass before Sepolia)
   ```bash
   npm run test
   npx hardhat task:swap-quote --eth 0.1
   ```
4. **Configure secrets for Sepolia**
   - `.env`: `INFURA_API_KEY` (required) and `PRIVATE_KEY` (required; hex string without 0x)
   - Hardhat vars (optional): `npx hardhat vars set ETHERSCAN_API_KEY`
5. **Deploy to Sepolia**
   ```bash
   npx hardhat deploy --network sepolia
   ```

## Frontend setup

1. Install dependencies
   ```bash
   cd home
   npm install
   ```
2. Copy contract addresses and ABIs
   - Open `deployments/sepolia/ConfidentialUSDT.json`
   - Copy its ABI into `home/src/config/contracts.ts` (`CONFIDENTIAL_USDT_ABI`)
   - Open `deployments/sepolia/OblivionSwap.json`
   - Copy its ABI into `home/src/config/contracts.ts` (`OBLIVION_SWAP_ABI`)
   - Set `CONFIDENTIAL_USDT_ADDRESS` and `OBLIVION_SWAP_ADDRESS`
3. Start the app
   ```bash
   npm run dev
   ```

## Contract notes

- `ConfidentialUSDT` enforces minting via a single minter (set to `OblivionSwap` in `deploy/02_deploy_oblivion_swap.ts`).
- `OblivionSwap` checks for zero values and bounds mint amounts to `uint64`.
- Owner can withdraw ETH collected in the swap contract.

## Frontend behavior

- Reads: `confidentialBalanceOf` via wagmi/viem.
- Writes: `swap` and `swapTo` via ethers.
- Decryption: Zama relayer with EIP-712 signature.
- No frontend environment variables; configuration lives in code.

## Problems solved

- **On-chain privacy leakage**: balances remain encrypted until the user decrypts them.
- **Unpredictable swap output**: fixed rate removes slippage and pricing ambiguity.
- **Complex user flow**: UI guides swap and decryption with clear status updates.

## Known limitations

- Fixed rate; does not reflect market price.
- ETH liquidity is limited to what the contract holds.
- cUSDT is a demo confidential token, not a stablecoin collateral.
- Decryption requires the relayer to be reachable.

## Future roadmap

- Variable pricing or oracle-driven rate updates.
- Multiple token pairs and configurable swap routes.
- UI support for transferring cUSDT confidentially.
- Improved analytics for encrypted activity without leaking user data.
- Optional on-chain governance for minter/owner controls.

## License

BSD-3-Clause-Clear. See `LICENSE`.

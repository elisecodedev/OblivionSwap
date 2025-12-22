import { useMemo, useState } from 'react';
import { useAccount, useReadContract } from 'wagmi';
import { ethers } from 'ethers';
import { Header } from './Header';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { useEthersSigner } from '../hooks/useEthersSigner';
import {
  CONTRACTS,
  CUSDT_DECIMALS,
  RATE_CUSDT_PER_ETH,
  CONFIDENTIAL_USDT_ADDRESS,
  OBLIVION_SWAP_ADDRESS,
} from '../config/contracts';
import '../styles/Swap.css';

const ZERO_HASH = ethers.ZeroHash;
const WEI_PER_ETH = ethers.WeiPerEther;

function formatCusdt(amount: bigint) {
  const divisor = 10n ** BigInt(CUSDT_DECIMALS);
  const whole = amount / divisor;
  const fraction = amount % divisor;
  const fractionStr = fraction.toString().padStart(CUSDT_DECIMALS, '0').slice(0, 2);
  return `${whole.toString()}.${fractionStr}`;
}

export function SwapApp() {
  const { address, isConnected } = useAccount();
  const signer = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();
  const cusdtAddress = CONTRACTS.cusdt.address || undefined;

  const [ethAmount, setEthAmount] = useState('0.10');
  const [recipient, setRecipient] = useState('');
  const [txStatus, setTxStatus] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSwapping, setIsSwapping] = useState(false);
  const [decrypting, setDecrypting] = useState(false);
  const [clearBalance, setClearBalance] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState('');

  const {
    data: encryptedBalance,
    isLoading: balanceLoading,
    refetch: refetchBalance,
  } = useReadContract({
    address: cusdtAddress as `0x${string}` | undefined,
    abi: CONTRACTS.cusdt.abi,
    functionName: 'confidentialBalanceOf',
    args: address ? [address] : undefined,
    query: {
      enabled: Boolean(address && cusdtAddress),
    },
  });

  const estimatedCusdt = useMemo(() => {
    try {
      const wei = ethers.parseEther(ethAmount || '0');
      return (wei * RATE_CUSDT_PER_ETH) / WEI_PER_ETH;
    } catch (err) {
      console.error('Failed to parse ETH amount', err);
      return 0n;
    }
  }, [ethAmount]);

  const handleSwap = async () => {
    setTxStatus('');
    setTxHash('');
    setClearBalance(null);

    if (!isConnected) {
      setTxStatus('Connect your wallet first.');
      return;
    }
    if (!OBLIVION_SWAP_ADDRESS || !CONFIDENTIAL_USDT_ADDRESS) {
      setTxStatus('Set contract addresses in config/contracts.ts after deploying to Sepolia.');
      return;
    }
    if (!ethAmount || Number(ethAmount) <= 0) {
      setTxStatus('Enter an ETH amount greater than 0.');
      return;
    }

    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setTxStatus('Signer unavailable. Reconnect wallet.');
      return;
    }

    try {
      setIsSwapping(true);
      const valueWei = ethers.parseEther(ethAmount);
      const swapContract = new ethers.Contract(
        OBLIVION_SWAP_ADDRESS,
        CONTRACTS.swap.abi as ethers.InterfaceAbi,
        resolvedSigner
      );
      const to = recipient || address;
      setTxStatus('Submitting swap...');
      const tx =
        recipient.trim().length > 0
          ? await swapContract.swapTo(to, { value: valueWei })
          : await swapContract.swap({ value: valueWei });
      setTxHash(tx.hash);
      setTxStatus('Waiting for confirmation...');
      const receipt = await tx.wait();
      if (receipt?.status === 1) {
        setTxStatus('Swap confirmed. cUSDT minted confidentially.');
        await refetchBalance();
      } else {
        setTxStatus('Swap failed, please retry.');
      }
    } catch (err) {
      console.error('Swap failed:', err);
      setTxStatus(err instanceof Error ? err.message : 'Swap failed');
    } finally {
      setIsSwapping(false);
    }
  };

  const decryptBalance = async () => {
    setDecryptError('');
    setClearBalance(null);

    if (!instance) {
      setDecryptError('Relayer not ready yet.');
      return;
    }
    if (!address) {
      setDecryptError('Connect your wallet to decrypt.');
      return;
    }
    if (!encryptedBalance || (encryptedBalance as string) === ZERO_HASH) {
      setClearBalance('0.00');
      return;
    }
    if (!cusdtAddress) {
      setDecryptError('Set contract addresses in config/contracts.ts after deploying.');
      return;
    }

    try {
      setDecrypting(true);
      const keypair = instance.generateKeypair();
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = [cusdtAddress];
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);

      const resolvedSigner = await signer;
      if (!resolvedSigner) {
        throw new Error('Signer unavailable');
      }

      const signature = await resolvedSigner.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message
      );

      const result = await instance.userDecrypt(
        [
          {
            handle: encryptedBalance as string,
            contractAddress: cusdtAddress,
          },
        ],
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays
      );

      const decryptedValue = result[encryptedBalance as string];
      const asBigInt = typeof decryptedValue === 'bigint' ? decryptedValue : BigInt(decryptedValue);
      setClearBalance(formatCusdt(asBigInt));
    } catch (err) {
      console.error('Decrypt failed:', err);
      setDecryptError(err instanceof Error ? err.message : 'Unable to decrypt balance');
    } finally {
      setDecrypting(false);
    }
  };

  const encryptedBalanceDisplay = useMemo(() => {
    if (!encryptedBalance) return '--';
    const asString = encryptedBalance as string;
    return `${asString.slice(0, 10)}...${asString.slice(-6)}`;
  }, [encryptedBalance]);

  return (
    <div className="page-shell">
      <Header />
      <main className="page-body">
        <section className="hero">
          <div>
            <p className="eyebrow">Private swap</p>
            <h1 className="hero-title">Swap ETH into confidential cUSDT</h1>
            <p className="hero-copy">
              Fixed rate of 1 ETH = 2,500 cUSDT. Balances stay encrypted on-chain while you decrypt them with Zama
              Relayer when needed.
            </p>
            <div className="hero-tags">
              <span className="pill">On-chain FHE</span>
              <span className="pill">No mock data</span>
              <span className="pill">Sepolia ready</span>
            </div>
          </div>
          <div className="hero-rate">
            <div className="rate-card">
              <p className="label">Current rate</p>
              <h3>1 ETH → 2,500 cUSDT</h3>
              <p className="subtext">cUSDT uses 6 decimals</p>
            </div>
          </div>
        </section>

        <section className="grid">
          <div className="panel swap-card">
            <div className="panel-header">
              <div>
                <p className="label">Swap</p>
                <h3>ETH → cUSDT</h3>
              </div>
              <div className="status-dot">Live</div>
            </div>

            <label className="field-label">ETH amount</label>
            <div className="field">
              <input
                value={ethAmount}
                onChange={(e) => setEthAmount(e.target.value)}
                type="number"
                min="0"
                step="0.01"
                placeholder="0.10"
              />
              <span className="suffix">ETH</span>
            </div>

            <label className="field-label">Recipient (optional)</label>
            <div className="field">
              <input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                type="text"
                placeholder={address ?? '0x...'}
              />
              <span className="suffix">address</span>
            </div>

            <div className="preview">
              <div>
                <p className="label">You receive</p>
                <h4>{formatCusdt(estimatedCusdt)} cUSDT</h4>
                <p className="subtext">Encrypted mint at fixed rate</p>
              </div>
              <button className="ghost" onClick={() => refetchBalance()} disabled={balanceLoading}>
                Refresh balance
              </button>
            </div>

            <button className="primary" onClick={handleSwap} disabled={isSwapping || !isConnected}>
              {isSwapping ? 'Swapping...' : isConnected ? 'Swap now' : 'Connect wallet'}
            </button>

            {txStatus && <p className="helper">{txStatus}</p>}
            {txHash && (
              <p className="helper monospace">
                Tx: <span>{txHash}</span>
              </p>
            )}
          </div>

          <div className="panel balance-card">
            <div className="panel-header">
              <div>
                <p className="label">cUSDT balance</p>
                <h3>Encrypted by default</h3>
              </div>
              <div className="chip">Relayer</div>
            </div>

            <div className="balance-row">
              <p className="label">Encrypted handle</p>
              <p className="monospace">{balanceLoading ? 'Loading...' : encryptedBalanceDisplay}</p>
            </div>

            <div className="balance-row">
              <p className="label">Decrypted balance</p>
              <p className="value">{clearBalance ?? 'Hidden'}</p>
            </div>

            <button className="secondary" onClick={decryptBalance} disabled={decrypting || zamaLoading}>
              {decrypting ? 'Decrypting...' : 'Decrypt with Zama'}
            </button>

            {decryptError && <p className="error">{decryptError}</p>}
            {zamaError && <p className="error">{zamaError}</p>}

            <ul className="notes">
              <li>Reads use viem (wagmi). Writes use ethers.</li>
              <li>Use Sepolia contracts; update config with deployed addresses.</li>
              <li>Balances remain encrypted until you request decryption.</li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}

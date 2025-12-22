import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

const walletConnectProjectId = 'oblivion-swap-project';

export const config = getDefaultConfig({
  appName: 'Oblivion Swap',
  projectId: walletConnectProjectId,
  chains: [sepolia],
  ssr: false,
});

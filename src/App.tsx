import "./App.css";
import { SUPPORTED_VELORA_NETWORKS, useVeloraProvider } from "./useVeloraProvider";
import { Widget } from "@velora-dex/widget";
import { env } from "./env";

function App() {
  const veloraProvider = useVeloraProvider()

  return <div style={{ display: 'flex', justifyContent: "center", alignContent: 'center', height: '100vh' }}>
    <Widget config={{
      enableCrossChain: true,
      srcChains: SUPPORTED_VELORA_NETWORKS,
      destChains: SUPPORTED_VELORA_NETWORKS,
      partnerConfig: {
        partnerAddress: undefined,
        partnerFeeBps: 100,
        partnerTakesSurplus: true,
      },
      widgetMode: 'dapp',
      tradeModes: ['swap'],
      excludeUI: ['snackbars', 'activities', 'wallet-management'],
      debug: env.NODE_ENV === 'development',
      theme: 'light',
    }}
      provider={veloraProvider} />
  </div>;
}

export default App;

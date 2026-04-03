import type { EIP1193ProviderLax } from "@velora-dex/widget";
import { ethers } from "ethers";
import { JsonRpcProvider, } from "ethers";
import { useEffect, useMemo, useRef, useState } from "react";
import { env } from "./env";
import type { TransactionResponse } from "ethers";

export const BASE_GAS_LIMIT = 50_000;
export const SUPPORTED_VELORA_NETWORKS = [
  1,
  10,
  56,
  137,
  8453,
  42161,
  43114,
] as (1 | 10 | 56 | 137 | 8453 | 42161 | 43114 | 100 | 130)[]

const address = ethers.computeAddress(env.PRIVATE_KEY)

const publicEvmProviders: Record<string, ethers.JsonRpcProvider> = {
  42161: new JsonRpcProvider(
    "https://arbitrum-one-rpc.publicnode.com",
  ),
  1: new JsonRpcProvider(
    "https://ethereum-rpc.publicnode.com",
  ),
  56: new JsonRpcProvider("https://bsc-rpc.publicnode.com"),
  8453: new JsonRpcProvider("https://base-rpc.publicnode.com"),
  137: new JsonRpcProvider(
    "https://polygon-bor-rpc.publicnode.com",
  ),
  10: new JsonRpcProvider(
    "https://optimism-rpc.publicnode.com",
  ),
  43114: new JsonRpcProvider(
    "https://avalanche-c-chain-rpc.publicnode.com",
  ),
};

export const useVeloraProvider = (): EIP1193ProviderLax => {
  const listenersRef = useRef(new Map<string, Set<(arg: unknown) => void>>());
  const [currentNetwork, setCurrentNetwork] = useState(1)

  useEffect(() => {
    const accountsListeners = listenersRef.current.get('accountsChanged');
    if (accountsListeners) {
      accountsListeners.forEach((cb) => cb(address ? [address] : []));
    }
  }, []);

  useEffect(() => {
    const chainListeners = listenersRef.current.get('chainChanged');
    if (chainListeners) {
      chainListeners.forEach((cb) => cb(`0x${currentNetwork.toString(16)}`));
    }
  }, [currentNetwork]);

  return useMemo((): EIP1193ProviderLax => {
    return {
      request: async ({ method, params }) => {
        switch (method) {
          case 'eth_requestAccounts':
          case 'eth_accounts':
            return address ? [address] : [];

          case 'eth_chainId':
            return `0x${currentNetwork.toString(16)}`;

          case 'net_version':
            return String(currentNetwork)

          case 'eth_signTypedData_v4': {
            if (!address) throw new Error('No account');
            const [, typedDataRaw] = params as [string, string];
            const signer = new ethers.Wallet(env.PRIVATE_KEY, publicEvmProviders[currentNetwork]);
            const typedData = typeof typedDataRaw === 'string' ? JSON.parse(typedDataRaw) : typedDataRaw;
            const types = typedData.types;
            if (typeof types === 'object' && types !== null && 'EIP712Domain' in types) {
              delete types['EIP712Domain'];
            }
            let signResult: string | { error: string };
            try {
              signResult = await signer.signTypedData(typedData.domain, types, typedData.message ?? typedData.value)
            } catch (err) {
              if (err instanceof Error) {
                signResult = { error: err.message }
              } else {
                signResult = { error: `Failed to sign typed data with error: ${err}` }
              }
            }
            if (typeof signResult !== 'string') {
              throw new Error(signResult.error ?? 'Typed data signing failed');
            }
            return signResult;
          }

          case 'eth_sendTransaction': {
            if (!address) throw new Error('No account');
            const rpcProvider = publicEvmProviders[currentNetwork];
            if (!rpcProvider) throw new Error('No RPC provider for this network');
            const txParams = (params as unknown[])[0] as Record<string, unknown>;
            txParams.chainId = currentNetwork;
            try {
              const [estimatedGas, nonce, feeData] = await Promise.all([
                rpcProvider.estimateGas({
                  from: (txParams['address'] as string) || address,
                  to: (txParams['to'] as string) || '0x',
                  data: txParams['data'] as string,
                  value: txParams['value'] as string,
                  chainId: currentNetwork,
                }),
                rpcProvider.getTransactionCount(address),
                rpcProvider.getFeeData(),
              ]);
              txParams.maxFeePerGas = '0x' + feeData.maxFeePerGas?.toString(16);
              txParams.gasPrice = undefined;
              txParams.gasLimit = '0x' + (Number(estimatedGas) * 2).toString(16);
              txParams.nonce = nonce;
            } catch (err) {
              console.error('failed to estimate gas limit for swap', err);
              txParams.gasLimit = '0x' + (BASE_GAS_LIMIT * 2).toString(16);
            }
            const signer = new ethers.Wallet(env.PRIVATE_KEY, publicEvmProviders[currentNetwork]);
            const sendResult: { tx?: TransactionResponse; ok: boolean, message: string } = { ok: false, message: '' }
            try {
              sendResult.tx = await signer.sendTransaction({
                from: address,
                ...txParams,
              });
              sendResult.ok = true
            } catch (err) {
              if (err instanceof Error) {
                sendResult.message = err.message
              } else {
                sendResult.message = 'Transaction signing failed'
              }
            }
            if (!sendResult.ok) {
              throw new Error(sendResult.message);
            }
            return sendResult.tx!.hash;
          }

          case 'wallet_getCapabilities': {
            const result: Record<string, object> = {};
            if (!address) return {};
            for (const chainId of SUPPORTED_VELORA_NETWORKS) {
              result[`eip155:${chainId}`] = {
                atomicBatch: { supported: false },
                paymasterService: { supported: false },
                sessionKeys: { supported: false },
                chainSwitching: { supported: true },
                signTypedData: { supported: true },
              };
            }
            return result;
          }
          case 'wallet_switchEthereumChain': {
            const newChain: string = params[0]?.chainId;

            setCurrentNetwork(parseInt(newChain, 16))
            const chainListeners = listenersRef.current.get('chainChanged');
            if (chainListeners) {
              chainListeners.forEach((cb) => cb(newChain ? newChain : '0x1'));
            }
            return null;
          }
          case 'wallet_revokePermissions': {
            return [
              {
                parentCapability: 'eth_accounts',
              },
            ];
          }
          case 'wallet_requestPermissions': {
            return [
              {
                parentCapability: 'eth_accounts',
                invoker: window.location.href,
              },
            ];
          }
          default: {
            if (method.startsWith('wallet_')) {
              console.error(`Unhandled wallet method: ${method}`);
              return {};
            }
            const rpcProvider = publicEvmProviders[currentNetwork];
            if (!rpcProvider) throw new Error(`No RPC provider available for method: ${method}`);
            return rpcProvider.send(method, (params as unknown[]) ?? []);
          }
        }
      },

      on: (event, callback) => {
        if (!listenersRef.current.has(event)) listenersRef.current.set(event, new Set());
        listenersRef.current.get(event)!.add(callback);
      },

      removeListener: (event, callback) => {
        listenersRef.current.get(event)?.delete(callback);
      },
    };
  }, [currentNetwork]);
};

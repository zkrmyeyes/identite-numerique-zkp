import { useEffect, useState, useCallback } from "react";
import { dep, rpc, metamaskSigner } from "./chain.js";

// Fournit le compte qui agit sur un écran : compte de test Hardhat OU MetaMask.
export function useActor(mode, role) {
  const options = dep.accounts.filter((a) => a.role === role);
  const [idx, setIdx] = useState(options[0]?.index ?? 0);
  const [signer, setSigner] = useState(null);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [bump, setBump] = useState(0);
  const connect = useCallback(() => setBump((b) => b + 1), []);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        setError("");
        const s = mode === "test" ? await rpc.getSigner(idx) : await metamaskSigner(bump > 0);
        const a = await s.getAddress();
        if (!off) { setSigner(s); setAddress(a); }
      } catch (e) {
        if (!off) { setSigner(null); setAddress(""); setError(mode === "metamask" && bump === 0 ? "" : e.shortMessage || e.message); }
      }
    })();
    return () => { off = true; };
  }, [mode, idx, bump]);

  return { signer, address, options, idx, setIdx, error, connect, mode };
}

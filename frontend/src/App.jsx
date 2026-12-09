import { useState, useEffect } from "react";
import Issuer from "./pages/Issuer.jsx";
import Wallet from "./pages/Wallet.jsx";
import Verifier from "./pages/Verifier.jsx";
import { rpc, dep, explainError } from "./lib/chain.js";
import { store } from "./lib/store.js";

const TABS = [
  { id: "issuer", label: "1 · Émetteur" },
  { id: "wallet", label: "2 · Portefeuille" },
  { id: "verifier", label: "3 · Vérificateur" },
];

export default function App() {
  const [tab, setTab] = useState("wallet");
  const [mode, setMode] = useState("test");
  const [epoch, setEpoch] = useState(0);
  const [chain, setChain] = useState({ ok: null, block: 0, error: "" });

  useEffect(() => {
    let off = false;
    const tick = async () => {
      try { const b = await rpc.getBlockNumber(); if (!off) setChain({ ok: true, block: b, error: "" }); }
      catch (e) { if (!off) setChain({ ok: false, block: 0, error: explainError(e) }); }
    };
    tick(); const t = setInterval(tick, 4000);
    return () => { off = true; clearInterval(t); };
  }, []);

  return (
    <div className="app">
      <header>
        <div>
          <h1>Identité numérique décentralisée</h1>
          <p className="muted">DID + attestations W3C + preuves zk-SNARK (Groth16) · réseau Hardhat local (chainId {dep.chainId})</p>
        </div>
        <div className="row">
          <span className={`badge ${chain.ok ? "ok" : "bad"}`}>{chain.ok ? `chaîne connectée · bloc ${chain.block}` : "chaîne injoignable"}</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)} title="Source des comptes">
            <option value="test">Comptes de test</option>
            <option value="metamask">MetaMask</option>
          </select>
          <button className="ghost" onClick={() => { store.clearAll(); setEpoch((e) => e + 1); }}>Réinitialiser les données locales</button>
        </div>
      </header>
      {chain.ok === false && <p className="notice bad">{chain.error}</p>}
      <nav>
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </nav>
      <main key={`${epoch}-${tab}-${mode}`}>
        {tab === "issuer" && <Issuer mode={mode} />}
        {tab === "wallet" && <Wallet mode={mode} />}
        {tab === "verifier" && <Verifier mode={mode} />}
      </main>
    </div>
  );
}

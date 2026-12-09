import { useEffect, useState, useCallback } from "react";
import { useActor } from "../lib/useActor.js";
import { contractsFor, rpc, explainError, short, didOf, dep } from "../lib/chain.js";
import { credentialCommitment, isoToYMD, CRED_LABEL } from "../lib/zk.js";
import { buildVC, signVC } from "../lib/vc.js";
import { store } from "../lib/store.js";
import { ActorBar, Json, CopyBtn, Note } from "../components.jsx";

export default function Issuer({ mode }) {
  const actor = useActor(mode, "issuer");
  const [status, setStatus] = useState({ hasDid: false, trusted: false });
  const [holder, setHolder] = useState(dep.accounts.find((a) => a.role === "holder").address);
  const [type, setType] = useState(1);
  const [date, setDate] = useState("2000-05-14");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [lastVC, setLastVC] = useState(null);
  const [issued, setIssued] = useState([]);
  const [states, setStates] = useState({});

  const issuerName = dep.accounts.find((a) => a.address.toLowerCase() === actor.address.toLowerCase())?.label.replace(" (émetteur)", "") ?? "Émetteur";

  const refresh = useCallback(async () => {
    if (!actor.address) return;
    try {
      const c = contractsFor(rpc);
      setStatus({ hasDid: await c.did.exists(actor.address), trusted: await c.creds.trustedIssuers(actor.address) });
      const list = store.getIssued(actor.address);
      setIssued(list);
      const s = {};
      for (const it of list) s[it.commitment] = { valid: await c.creds.isValid(BigInt(it.commitment)), revoked: await c.creds.isRevoked(BigInt(it.commitment)) };
      setStates(s);
    } catch (e) { setMsg({ kind: "bad", text: explainError(e) }); }
  }, [actor.address]);
  useEffect(() => { refresh(); }, [refresh]);

  const act = async (fn) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ kind: "bad", text: explainError(e) }); }
    setBusy(false); refresh();
  };

  const createDid = () => act(async () => {
    await (await contractsFor(actor.signer).did.createIdentity(0, "")).wait();
    setMsg({ kind: "good", text: "Identité (DID) de l'émetteur créée." });
  });

  const approve = () => act(async () => {
    const admin = await rpc.getSigner(0);
    await (await contractsFor(admin).creds.addIssuer(actor.address)).wait();
    setMsg({ kind: "good", text: "Émetteur approuvé par l'administrateur." });
  });

  const issue = (e) => {
    e.preventDefault();
    act(async () => {
      const c = contractsFor(actor.signer);
      let id;
      try { id = await c.did.resolve(holder); } catch { throw new Error("Ce titulaire n'a pas d'identité : il doit d'abord la créer dans son portefeuille."); }
      const attr = isoToYMD(date);
      const commitment = credentialCommitment(type, attr, id.idCommitment);
      await (await c.creds.issue(commitment, type)).wait();
      const vc = await signVC(actor.signer, buildVC({ issuerAddress: actor.address, holderAddress: holder, credType: type, attributeYMD: attr, issuerName, commitment }));
      store.setInbox(holder, [...store.getInbox(holder), vc]);
      store.setIssued(actor.address, [...store.getIssued(actor.address), { commitment: commitment.toString(), holder, type, label: type === 1 ? `Né(e) le ${date}` : `Étudiant jusqu'au ${date}`, at: Date.now() }]);
      setLastVC(vc);
      setMsg({ kind: "good", text: "Attestation enregistrée sur la chaîne (engagement seulement) et envoyée au portefeuille du titulaire." });
    });
  };

  const revoke = (commitment) => act(async () => {
    await (await contractsFor(actor.signer).creds.revoke(BigInt(commitment))).wait();
    setMsg({ kind: "good", text: "Attestation révoquée." });
  });

  return (
    <div className="grid">
      <section className="card wide">
        <ActorBar actor={actor} title="Émetteur" />
        <p className="muted">DID : <span className="mono">{actor.address ? didOf(actor.address) : "—"}</span></p>
        <div className="row">
          <span className={`badge ${status.hasDid ? "ok" : "bad"}`}>{status.hasDid ? "DID enregistré" : "Pas de DID"}</span>
          <span className={`badge ${status.trusted ? "ok" : "bad"}`}>{status.trusted ? "Émetteur approuvé" : "Non approuvé"}</span>
          {!status.hasDid && <button disabled={busy || !actor.signer} onClick={createDid}>Créer le DID</button>}
          {status.hasDid && !status.trusted && mode === "test" && <button disabled={busy} onClick={approve}>Faire approuver (admin)</button>}
        </div>
        {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      </section>

      <section className="card">
        <h2>Délivrer une attestation</h2>
        <form onSubmit={issue} className="form">
          <label>Adresse du titulaire
            <input value={holder} onChange={(e) => setHolder(e.target.value.trim())} />
          </label>
          <label>Type d'attestation
            <select value={type} onChange={(e) => setType(+e.target.value)}>
              <option value={1}>{CRED_LABEL[1]}</option>
              <option value={2}>{CRED_LABEL[2]}</option>
            </select>
          </label>
          <label>{type === 1 ? "Date de naissance" : "Inscription valide jusqu'au"}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            {type === 1 && <small>Essayez une date récente (mineur) : la preuve « 18 ans » sera impossible.</small>}
          </label>
          <button disabled={busy || !status.trusted || !actor.signer}>{busy ? "Transaction…" : "Délivrer"}</button>
          {!status.trusted && <small>Il faut un DID et l'approbation de l'administrateur.</small>}
        </form>
        <p className="muted">Seul un engagement cryptographique est publié sur la chaîne, pas la date.</p>
      </section>

      <section className="card">
        <h2>Attestations délivrées</h2>
        {issued.length === 0 && <p className="muted">Aucune pour l'instant.</p>}
        <ul className="list">
          {issued.map((it) => (
            <li key={it.commitment}>
              <div><strong>{CRED_LABEL[it.type]}</strong><br /><small>{it.label} → {short(it.holder)}</small><br /><small className="mono">{short("0x" + BigInt(it.commitment).toString(16), 8)}</small></div>
              {states[it.commitment]?.revoked ? <span className="badge bad">Révoquée</span> : <button className="danger" disabled={busy} onClick={() => revoke(it.commitment)}>Révoquer</button>}
            </li>
          ))}
        </ul>
      </section>

      {lastVC && (
        <section className="card wide">
          <h2>Dernière attestation (Verifiable Credential W3C)</h2>
          <Json value={lastVC} /><CopyBtn text={JSON.stringify(lastVC, null, 2)} />
        </section>
      )}
    </div>
  );
}

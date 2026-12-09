import { useEffect, useState, useCallback } from "react";
import { useActor } from "../lib/useActor.js";
import { contractsFor, rpc, explainError, short, STATUS_FR, dep } from "../lib/chain.js";
import { PREDICATES, randomScope } from "../lib/zk.js";
import { store } from "../lib/store.js";
import { ActorBar, Json, Note } from "../components.jsx";

const STATUS_KEYS = ["OK", "UNKNOWN_PREDICATE", "BAD_DATE", "CREDENTIAL_INVALID", "WRONG_CREDENTIAL_TYPE", "WRONG_VERIFIER", "NULLIFIER_USED", "BAD_PROOF"];

export default function Verifier({ mode }) {
  const actor = useActor(mode, "verifier");
  const [predicate, setPredicate] = useState(1);
  const [requests, setRequests] = useState([]);
  const [responses, setResponses] = useState({});
  const [outcomes, setOutcomesState] = useState(() => store.getOutcomes());
  const setOutcomes = (fn) => setOutcomesState((prev) => { const next = typeof fn === "function" ? fn(prev) : fn; store.setOutcomes(next); return next; });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [pasted, setPasted] = useState("");

  const refresh = useCallback(() => { setRequests(store.getRequests()); setResponses(store.getResponses()); }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const mine = requests.filter((r) => actor.address && r.verifier.toLowerCase() === actor.address.toLowerCase());

  const ask = () => {
    const scope = randomScope().toString();
    store.setRequests([...store.getRequests(), { id: crypto.randomUUID(), predicate, verifier: actor.address, scope, chainId: dep.chainId, at: Date.now() }]);
    setMsg({ kind: "good", text: "Question publiée. Le portefeuille de l'utilisateur peut maintenant y répondre." });
    refresh();
  };

  const dryRun = async (req, resp) => {
    const { pv } = contractsFor(rpc);
    if (BigInt(resp.pub[4]) !== BigInt(req.scope)) return { ok: false, text: "La preuve ne répond pas à cette question (nonce différent)." };
    return { code: Number(await pv.check(resp.predicate, resp.a, resp.b, resp.c, resp.pub, actor.address)) };
  };

  const verify = async (req) => {
    setBusy(true); setMsg(null);
    try {
      const resp = store.getResponses()[req.scope];
      const d = await dryRun(req, resp);
      if (d.ok === false) { setOutcomes((o) => ({ ...o, [req.id]: { ok: false, text: d.text } })); return; }
      if (d.code !== 0) { setOutcomes((o) => ({ ...o, [req.id]: { ok: false, text: STATUS_FR[d.code], code: STATUS_KEYS[d.code] } })); return; }
      const tx = await contractsFor(actor.signer).pv.submitProof(resp.predicate, resp.a, resp.b, resp.c, resp.pub);
      const r = await tx.wait();
      setOutcomes((o) => ({ ...o, [req.id]: { ok: true, text: "Accès accordé : preuve valide, enregistrée sur la chaîne.", tx: r.hash, gas: Number(r.gasUsed) } }));
    } catch (e) { setOutcomes((o) => ({ ...o, [req.id]: { ok: false, text: explainError(e) } })); }
    setBusy(false);
  };

  // Démonstration d'attaque : on soumet à nouveau la même preuve.
  const replay = async (req) => {
    setBusy(true);
    try {
      const resp = store.getResponses()[req.scope];
      await (await contractsFor(actor.signer).pv.submitProof(resp.predicate, resp.a, resp.b, resp.c, resp.pub)).wait();
      setOutcomes((o) => ({ ...o, [req.id + "r"]: { ok: true, text: "Rejeu accepté (anormal !)" } }));
    } catch (e) { setOutcomes((o) => ({ ...o, [req.id + "r"]: { ok: false, text: "Rejeu refusé : " + explainError(e) } })); }
    setBusy(false);
  };

  const importPasted = () => {
    try {
      const j = JSON.parse(pasted);
      const req = mine.find((r) => r.scope === String(j.scope));
      if (!req) throw new Error("Aucune question ne correspond à ce nonce.");
      store.setResponses({ ...store.getResponses(), [req.scope]: { predicate: j.predicate, a: j.a, b: j.b, c: j.c, pub: j.pub } });
      setPasted(""); refresh();
    } catch (e) { setMsg({ kind: "bad", text: e.message }); }
  };

  return (
    <div className="grid">
      <section className="card wide">
        <ActorBar actor={actor} title="Site vérificateur" />
        {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      </section>

      <section className="card">
        <h2>Poser une question</h2>
        <div className="form">
          <label>Question
            <select value={predicate} onChange={(e) => setPredicate(+e.target.value)}>
              {Object.entries(PREDICATES).map(([k, p]) => <option key={k} value={k}>{p.question}</option>)}
            </select>
          </label>
          <button disabled={!actor.address} onClick={ask}>Demander une preuve</button>
        </div>
        <p className="muted">Le site ne reçoit jamais la donnée elle-même : seulement une preuve oui/non vérifiable.</p>
        <details><summary>Coller une preuve (autre navigateur)</summary>
          <textarea rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder='{"scope":"…","predicate":1,"a":…,"b":…,"c":…,"pub":…}' />
          <button onClick={importPasted}>Importer</button>
        </details>
      </section>

      <section className="card">
        <h2>Demandes</h2>
        <button className="ghost" onClick={refresh}>Actualiser</button>
        {mine.length === 0 && <p className="muted">Aucune demande.</p>}
        <ul className="list">
          {[...mine].reverse().map((r) => {
            const resp = responses[r.scope]; const o = outcomes[r.id]; const rep = outcomes[r.id + "r"];
            return (
              <li key={r.id} className="col">
                <div><strong>{PREDICATES[r.predicate].question}</strong> <span className="badge">{o ? (o.ok ? "accepté" : "refusé") : resp ? "preuve reçue" : "en attente"}</span><br /><small className="mono">nonce {short("0x" + BigInt(r.scope).toString(16), 5)}</small></div>
                {resp && !o && <button disabled={busy} onClick={() => verify(r)}>{busy ? "Vérification…" : "Vérifier la preuve"}</button>}
                {o && <div className={`verdict ${o.ok ? "good" : "bad"}`}><strong>{o.ok ? "✔ " : "✘ "}{o.text}</strong>{o.tx && <><br /><small className="mono">tx {short(o.tx, 8)} · {o.gas.toLocaleString("fr-FR")} gas</small></>}</div>}
                {o?.ok && !rep && <button className="danger" disabled={busy} onClick={() => replay(r)}>Test d'attaque : rejouer cette preuve</button>}
                {rep && <div className={`verdict ${rep.ok ? "bad" : "good"}`}>{rep.text}</div>}
                {resp && <details><summary>Preuve reçue</summary><Json value={{ pubSignals: resp.pub }} /></details>}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

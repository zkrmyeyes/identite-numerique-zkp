import { useEffect, useState, useCallback } from "react";
import { useActor } from "../lib/useActor.js";
import { contractsFor, rpc, explainError, short, didOf, chainToday } from "../lib/chain.js";
import { randomSecret, idCommitment, generateProof, PREDICATES, CRED_LABEL } from "../lib/zk.js";
import { verifyVCLocally, vcCredType, vcAttributeYMD, vcCommitment } from "../lib/vc.js";
import { store } from "../lib/store.js";
import { ActorBar, Json, Note } from "../components.jsx";

export default function Wallet({ mode }) {
  const actor = useActor(mode, "holder");
  const [identity, setIdentity] = useState(null);
  const [doc, setDoc] = useState("");
  const [vcs, setVcs] = useState([]);
  const [states, setStates] = useState({});
  const [requests, setRequests] = useState([]);
  const [reqId, setReqId] = useState("");
  const [vcIdx, setVcIdx] = useState(0);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [result, setResult] = useState(null);
  const secretHex = actor.address ? store.getSecret(actor.address) : null;

  const refresh = useCallback(async () => {
    if (!actor.address) return;
    try {
      const c = contractsFor(rpc);
      let id = null;
      if (await c.did.exists(actor.address)) { id = await c.did.resolve(actor.address); setDoc(await c.did.resolveDocument(actor.address)); } else setDoc("");
      setIdentity(id);
      const list = store.getVCs(actor.address);
      setVcs(list);
      const s = {};
      for (const vc of list) { const k = vc.credentialStatus.commitment; s[k] = { valid: await c.creds.isValid(vcCommitment(vc)), revoked: await c.creds.isRevoked(vcCommitment(vc)) }; }
      setStates(s);
      const all = store.getRequests();
      const responses = store.getResponses();
      setRequests(all.filter((r) => !responses[r.scope]));
    } catch (e) { setMsg({ kind: "bad", text: explainError(e) }); }
  }, [actor.address]);
  useEffect(() => { refresh(); }, [refresh]);

  const act = async (fn) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ kind: "bad", text: explainError(e) }); }
    setBusy(false); refresh();
  };

  const createId = () => act(async () => {
    const secret = randomSecret();
    await (await contractsFor(actor.signer).did.createIdentity(idCommitment(secret), "")).wait();
    store.setSecret(actor.address, "0x" + secret.toString(16));
    setMsg({ kind: "good", text: "Identité créée. Votre secret reste dans ce navigateur, seul son empreinte est publique." });
  });

  const rotateSecret = () => act(async () => {
    const secret = randomSecret();
    await (await contractsFor(actor.signer).did.updateIdentity(actor.address, idCommitment(secret), "")).wait();
    store.setSecret(actor.address, "0x" + secret.toString(16));
    store.setVCs(actor.address, []);
    setMsg({ kind: "good", text: "Nouveau secret enregistré. Les anciennes attestations ne sont plus utilisables : redemandez-les." });
  });

  const importVC = (vc) => {
    const idc = identity.idCommitment;
    verifyVCLocally(vc, idc, actor.address);
    return vc;
  };

  const fetchInbox = () => act(async () => {
    const inbox = store.getInbox(actor.address);
    if (!inbox.length) { setMsg({ kind: "", text: "Aucune nouvelle attestation." }); return; }
    const c = contractsFor(rpc);
    const have = store.getVCs(actor.address);
    const added = [];
    for (const vc of inbox) {
      importVC(vc);
      const onchain = await c.creds.getCredential(vcCommitment(vc));
      if (onchain.issuedAt === 0n) throw new Error("Cette attestation n'est pas enregistrée sur la chaîne.");
      if (!have.some((h) => h.credentialStatus.commitment === vc.credentialStatus.commitment)) added.push(vc);
    }
    store.setVCs(actor.address, [...have, ...added]);
    store.setInbox(actor.address, []);
    setMsg({ kind: "good", text: `${added.length} attestation(s) vérifiée(s) (signature + engagement + registre) et ajoutée(s).` });
  });

  const importManual = () => act(async () => {
    const vc = JSON.parse(manual);
    importVC(vc);
    const have = store.getVCs(actor.address);
    store.setVCs(actor.address, [...have.filter((h) => h.credentialStatus.commitment !== vc.credentialStatus.commitment), vc]);
    setManual("");
    setMsg({ kind: "good", text: "Attestation importée et vérifiée." });
  });

  const request = requests.find((r) => r.id === reqId) ?? requests[0];
  const matching = request ? vcs.filter((vc) => vcCredType(vc) === PREDICATES[request.predicate].credType) : [];

  const prove = () => act(async () => {
    setResult(null);
    if (!secretHex) throw new Error("Secret local introuvable : régénérez-le (bouton « Nouveau secret »).");
    const vc = matching[vcIdx] ?? matching[0];
    if (!vc) throw new Error("Aucune attestation adaptée à cette question.");
    try {
      const out = await generateProof(request.predicate, {
        attribute: vcAttributeYMD(vc), secret: BigInt(secretHex), commitment: vcCommitment(vc),
        currentDate: await chainToday(), verifier: request.verifier, scope: BigInt(request.scope),
      });
      setResult({ request, ...out });
    } catch (e) {
      if (/Assert Failed/i.test(e.message || "")) setResult({ error: "Preuve impossible : la condition n'est pas satisfaite (le circuit refuse de produire une preuve)." });
      else throw e;
    }
  });

  const send = () => {
    store.setResponses({ ...store.getResponses(), [result.request.scope]: { predicate: result.request.predicate, a: result.a, b: result.b, c: result.c, pub: result.pub } });
    setResult(null); setMsg({ kind: "good", text: "Preuve envoyée au site vérificateur." });
    refresh();
  };

  return (
    <div className="grid">
      <section className="card wide">
        <ActorBar actor={actor} title="Portefeuille" />
        <p className="muted">DID : <span className="mono">{actor.address ? didOf(actor.address) : "—"}</span></p>
        {identity ? (
          <div className="row">
            <span className="badge ok">Identité enregistrée sur la chaîne</span>
            <span className={`badge ${secretHex ? "ok" : "bad"}`}>{secretHex ? "Secret présent dans ce navigateur" : "Secret absent"}</span>
            <button className="ghost" disabled={busy} onClick={rotateSecret}>Nouveau secret (mise à jour DID)</button>
          </div>
        ) : (
          <button disabled={busy || !actor.signer} onClick={createId}>Créer mon identité</button>
        )}
        {msg && <Note kind={msg.kind}>{msg.text}</Note>}
        {doc && <details><summary>DID Document (résolu depuis la blockchain)</summary><Json value={JSON.stringify(JSON.parse(doc), null, 2)} /></details>}
      </section>

      <section className="card">
        <h2>Mes attestations</h2>
        <div className="row">
          <button disabled={busy || !identity} onClick={fetchInbox}>Récupérer les nouvelles attestations</button>
          <button className="ghost" onClick={refresh}>Actualiser</button>
        </div>
        {vcs.length === 0 && <p className="muted">Aucune attestation.</p>}
        <ul className="list">
          {vcs.map((vc) => {
            const st = states[vc.credentialStatus.commitment] ?? {};
            const t = vcCredType(vc);
            return (
              <li key={vc.credentialStatus.commitment} className="col">
                <div>
                  <strong>{CRED_LABEL[t]}</strong>{st.revoked && <span className="badge bad">Révoquée</span>}{st.valid && <span className="badge ok">Valide</span>}<br />
                  <small>Émise par {short(vc.issuer, 10)}</small><br />
                  <small className="mono">{t === 1 ? `née le ${vc.credentialSubject.birthDate}` : `${vc.credentialSubject.studentOf} · jusqu'au ${vc.credentialSubject.enrollmentValidUntil}`}</small>
                </div>
              </li>
            );
          })}
        </ul>
        <details><summary>Importer une attestation (JSON)</summary>
          <textarea rows={5} value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Collez ici un Verifiable Credential" />
          <button disabled={busy || !manual || !identity} onClick={importManual}>Importer</button>
        </details>
      </section>

      <section className="card">
        <h2>Répondre à un site</h2>
        {requests.length === 0 && <p className="muted">Aucune question en attente. Un site vérificateur doit d'abord en poser une.</p>}
        {request && (
          <div className="form">
            <label>Question reçue
              <select value={request.id} onChange={(e) => { setReqId(e.target.value); setVcIdx(0); }}>
                {requests.map((r) => <option key={r.id} value={r.id}>{PREDICATES[r.predicate].question} (site {short(r.verifier)})</option>)}
              </select>
            </label>
            <label>Attestation utilisée
              <select value={vcIdx} onChange={(e) => setVcIdx(+e.target.value)}>
                {matching.map((vc, i) => <option key={i} value={i}>{CRED_LABEL[vcCredType(vc)]} · {short(vc.credentialStatus.commitment, 5)}</option>)}
              </select>
            </label>
            <button disabled={busy || matching.length === 0} onClick={prove}>{busy ? "Calcul de la preuve…" : `Prouver : ${PREDICATES[request.predicate].label}`}</button>
          </div>
        )}
        {result?.error && <Note kind="bad">{result.error}</Note>}
        {result && !result.error && (
          <>
            <Note kind="good">Preuve générée dans votre navigateur en {result.durationMs} ms. Elle ne contient ni votre date de naissance ni votre secret.</Note>
            <Json value={{ pubSignals: result.pub }} />
            <button onClick={send}>Envoyer au site vérificateur</button>
          </>
        )}
      </section>
    </div>
  );
}

import { short } from "./lib/chain.js";

export function ActorBar({ actor, title }) {
  return (
    <div className="actorbar">
      <strong>{title}</strong>
      {actor.mode === "test" ? (
        <select value={actor.idx} onChange={(e) => actor.setIdx(+e.target.value)}>
          {actor.options.map((o) => <option key={o.index} value={o.index}>{o.label}</option>)}
        </select>
      ) : (
        <button className="ghost" onClick={actor.connect}>Connecter MetaMask</button>
      )}
      <span className="mono">{actor.address ? short(actor.address) : "non connecté"}</span>
      {actor.error && <span className="badge bad">{actor.error}</span>}
    </div>
  );
}

export const Json = ({ value }) => <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>;

export function CopyBtn({ text, label = "Copier" }) {
  return <button className="ghost" onClick={() => navigator.clipboard?.writeText(text)}>{label}</button>;
}

export const Note = ({ kind = "", children }) => <p className={`notice ${kind}`}>{children}</p>;

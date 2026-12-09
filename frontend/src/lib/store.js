// Stockage local (démo). Les secrets du titulaire restent dans SON navigateur.
const P = "idapp:";
const read = (k, d) => { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { /* ignore */ } };

export const store = {
  getSecret: (addr) => read(`secret:${addr.toLowerCase()}`, null),
  setSecret: (addr, hex) => write(`secret:${addr.toLowerCase()}`, hex),
  getVCs: (addr) => read(`vcs:${addr.toLowerCase()}`, []),
  setVCs: (addr, list) => write(`vcs:${addr.toLowerCase()}`, list),
  getInbox: (addr) => read(`inbox:${addr.toLowerCase()}`, []),
  setInbox: (addr, list) => write(`inbox:${addr.toLowerCase()}`, list),
  getIssued: (addr) => read(`issued:${addr.toLowerCase()}`, []),
  setIssued: (addr, list) => write(`issued:${addr.toLowerCase()}`, list),
  getRequests: () => read("requests", []),
  setRequests: (l) => write("requests", l),
  getOutcomes: () => read("outcomes", {}),
  setOutcomes: (o) => write("outcomes", o),
  getResponses: () => read("responses", {}),
  setResponses: (o) => write("responses", o),
  clearAll: () => { try { Object.keys(localStorage).filter((k) => k.startsWith(P)).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } },
};

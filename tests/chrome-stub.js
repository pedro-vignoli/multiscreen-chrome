// Imitação mínima da API chrome.* para abrir multiscreen.html fora da extensão.
// ?seed=<json> pré-carrega o storage local; ?sync=<json> pré-carrega o storage sync; ?run=<js> roda um trecho depois.
(() => {
  window.__errors = [];
  window.addEventListener("error", (e) => window.__errors.push(String(e.message || e.error)));
  window.addEventListener("unhandledrejection", (e) => window.__errors.push("promise: " + String(e.reason && (e.reason.stack || e.reason))));

  const params = new URLSearchParams(location.search);
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const listeners = [];
  function area(name, data) {
    const emit = (changes) => { if (Object.keys(changes).length) listeners.forEach((f) => f(clone(changes), name)); };
    return {
      get(keys) {
        const list = keys == null ? Object.keys(data) : Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of list) if (k in data) out[k] = clone(data[k]);
        return Promise.resolve(out);
      },
      set(obj) {
        const ch = {};
        for (const [k, v] of Object.entries(obj)) { ch[k] = { oldValue: clone(data[k]), newValue: clone(v) }; data[k] = clone(v); }
        setTimeout(() => emit(ch), 0);
        return Promise.resolve();
      },
      remove(k) {
        const ch = {};
        for (const x of [].concat(k)) if (x in data) { ch[x] = { oldValue: clone(data[x]) }; delete data[x]; }
        setTimeout(() => emit(ch), 0);
        return Promise.resolve();
      },
    };
  }
  window.__storage = params.get("seed") ? JSON.parse(params.get("seed")) : {};
  window.__sync = params.get("sync") ? JSON.parse(params.get("sync")) : {};
  window.__sent = [];
  window.__injected = [];

  const stub = {
    storage: {
      local: area("local", window.__storage),
      sync: area("sync", window.__sync),
      onChanged: { addListener: (f) => listeners.push(f) },
    },
    runtime: {
      id: "teste",
      getURL: (p) => "/" + String(p).replace(/^\//, ""),
      // registra as mensagens; window.__reply decide a resposta (padrão: tudo certo)
      sendMessage: (m) => { window.__sent.push(m); return Promise.resolve(window.__reply ? window.__reply(m) : { ok: true, failed: [] }); },
      onMessage: { addListener: (f) => { window.__onMessage = f; } },
    },
    tabs: { getCurrent: () => Promise.resolve({ id: 1, windowId: 7 }), create() {} },
    webNavigation: { onCommitted: { addListener: (f) => { window.__onCommitted = f; } }, onErrorOccurred: { addListener: (f) => { window.__onError = f; } } },
    scripting: { executeScript: (o) => { window.__injected.push(o); return Promise.resolve(); } },
    system: { display: { getInfo: () => Promise.resolve([
      { bounds: { left: 1920, top: 0, width: 1920, height: 1080 }, workArea: { left: 1920, top: 0, width: 1920, height: 1040 } },
      { bounds: { left: 0, top: 0, width: 1920, height: 1080 }, workArea: { left: 0, top: 0, width: 1920, height: 1040 } },
    ]) } },
  };
  // não mexe no window.chrome de verdade: o servidor troca "chrome." por "__chromeStub." no multiscreen.js servido
  window.__chromeStub = stub;

  // ?run=<js> roda um trecho depois que a página montou (para fotografar estados)
  if (params.get("run")) setTimeout(() => { try { (0, eval)(params.get("run")); } catch (e) { window.__errors.push("run: " + e); } }, 600);
})();

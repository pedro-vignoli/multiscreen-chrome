// Layouts como árvore: ["H"|"V", filhos...]. H = lado a lado, V = empilhados. Número = índice da tela.
const LAYOUTS = {
  cols2: ["H", 0, 1],
  rows2: ["V", 0, 1],
  cols3: ["H", 0, 1, 2],
  cols4: ["H", 0, 1, 2, 3],
  grid4: ["V", ["H", 0, 1], ["H", 2, 3]],
  main2: ["H", 0, ["V", 1, 2]],
  grid5: ["V", ["H", 0, 1, 2], ["H", 3, 4]],
};
const DEFAULT_W = { main2: { "": [2, 1] } }; // pesos iniciais diferentes do igualitário
const countOf = (n) => n.slice(1).reduce((s, c) => s + (Array.isArray(c) ? countOf(c) : 1), 0);
const COUNT = Object.fromEntries(Object.entries(LAYOUTS).map(([k, v]) => [k, countOf(v)]));
const MAX = 5;
// layout para N telas quando os endereços chegam prontos (abas abertas, "Abrir no MultiScreen")
const LAYOUT_FOR = { 1: "cols2", 2: "cols2", 3: "cols3", 4: "grid4", 5: "grid5" };

const SHORTCUTS = `Atalhos (funcionam também com o foco dentro de uma tela):
Alt+1..5          Priorizar a tela N (de novo = voltar)
Alt+0 ou Esc      Voltar ao layout
Alt+,  /  Alt+.   Tela anterior / próxima em destaque
Alt+Shift+1..9    Aplicar o preset N (na ordem da lista)
Alt+M             Silenciar / reativar a tela em destaque (ou todas)
Alt+R             Recarregar tudo
Alt+P             Ir para o seletor de presets
Alt+D             Descansar / acordar todas as telas
Alt+B             Ocultar / mostrar a barra superior`;

// "ver como": largura da página (e altura, nos aparelhos) antes de encolher para caber na tela
const DEVICES = {
  phone: { w: 390, h: 844, name: "📱 Celular" },
  tablet: { w: 820, h: 1180, name: "📱 Tablet" },
  desktop: { w: 1920, name: "🖥 Desktop Full HD" },
};
const SEARCH = {
  google: "https://www.google.com/search?igu=1&q=",
  bing: "https://www.bing.com/search?q=",
  duckduckgo: "https://duckduckgo.com/?q=",
};
const DEFAULT_SETTINGS = { autoRest: 15, search: "google" }; // autoRest em minutos (0 = nunca)
const PRESET_KEY = "preset:"; // cada preset é um item do chrome.storage.sync (vai junto com a conta Google)

const LAYOUT_NAMES = {
  cols2: "2 colunas", rows2: "2 linhas", cols3: "3 colunas", grid4: "Grade 2x2",
  main2: "1 grande + 2", cols4: "4 colunas", grid5: "5 telas (3 + 2)",
};
const ZOOM_OPTS = [["", "Zoom: global"], ["auto", "Auto"], ["1", "100%"], ["0.75", "75%"], ["0.5", "50%"], ["0.35", "35%"], ["0.25", "25%"]];

const grid = document.getElementById("grid");

// se algo der errado ao abrir, avisa na própria página em vez de deixar o painel vazio sem explicação
// (registrado logo no começo, para pegar erro em qualquer linha deste arquivo)
let started = false;
function showStartupError(msg) {
  if (started) return;
  grid.innerHTML = `<div class="fatal"><b>Não deu para abrir as telas.</b><span>Recarregue esta aba (F5). Se continuar, mande esta mensagem:</span><code></code></div>`;
  grid.querySelector(".fatal code").textContent = msg;
}
window.addEventListener("error", (e) => showStartupError(String(e.message || e.error)));
window.addEventListener("unhandledrejection", (e) => showStartupError(String((e.reason && (e.reason.stack || e.reason.message)) || e.reason)));

const layoutPicker = document.getElementById("layoutPicker");
const zoomSel = document.getElementById("zoom");
const presetSel = document.getElementById("preset");
const restAllBtn = document.getElementById("restAll");
const starBtn = document.getElementById("defaultPreset");
const deletePresetBtn = document.getElementById("deletePreset");
const barToggle = document.getElementById("barToggle");

const PANE_KEYS = ["urls", "zooms", "muted", "resting", "anon", "pinned"]; // dados guardados por tela
const blank = () => ({
  layout: "cols2", zoom: "auto", sizes: {}, order: [], barHidden: false,
  zooms: [], muted: [], resting: [], anon: [], pinned: [],
  urls: ["https://www.google.com/webhp?igu=1", "https://pt.wikipedia.org", "", "", ""],
});
function normState(s) {
  const o = { ...blank(), ...s };
  if (!COUNT[o.layout]) o.layout = "cols2";
  for (const k of PANE_KEYS) if (!Array.isArray(o[k])) o[k] = [];
  if (!o.sizes || typeof o.sizes !== "object") o.sizes = {};
  if (!Array.isArray(o.order)) o.order = [];
  return o;
}
let state = blank();
let settings = { ...DEFAULT_SETTINGS };
let focused = -1; // índice da tela em destaque
let panes = [];   // { el, input, frame, view, hist, ... } por tela
let gutterEls = [];
let geo = { panes: [], gutters: [] };
let presets = {};
let defaultPreset = "";
let myTab = null, myWindow = null;

// o que foi digitado na barra de uma tela: endereço (com ou sem https://) ou pesquisa
function toUrl(text) {
  const t = String(text || "").trim();
  if (!t) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return t;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(t)) return "http://" + t;
  if (/^[^\s/?#]+\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(t)) return "https://" + t;
  return (SEARCH[settings.search] || SEARCH.google) + encodeURIComponent(t);
}

// cada aba do MultiScreen tem seu próprio id (no #hash, sobrevive a recarregar) e seu próprio estado
const tabId = location.hash.slice(1) || Math.random().toString(36).slice(2, 8);
if (!location.hash) history.replaceState(null, "", "#" + tabId);
const KEY = "state:" + tabId;

// lastState = as últimas telas usadas: um MultiScreen aberto do zero continua de onde parou
function save() { chrome.storage.local.set({ [KEY]: state, lastState: state }); }
let saveTimer;
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); };

/* ---------- geometria (layout + divisórias arrastáveis) ---------- */

function weightsFor(path, n, layout = state.layout, sizes = state.sizes) {
  const w = sizes[path];
  if (Array.isArray(w) && w.length === n && w.every((x) => x > 0)) return w;
  return (DEFAULT_W[layout] || {})[path] || Array(n).fill(1);
}

function geometry(layout = state.layout, sizes = state.sizes) {
  const out = { panes: [], gutters: [] };
  (function walk(node, r, path) {
    const dir = node[0], kids = node.slice(1), w = weightsFor(path, kids.length, layout, sizes);
    const sum = w.reduce((a, b) => a + b, 0);
    let pos = 0;
    kids.forEach((k, j) => {
      const f = w[j] / sum;
      const cr = dir === "H"
        ? { x: r.x + r.w * pos, y: r.y, w: r.w * f, h: r.h }
        : { x: r.x, y: r.y + r.h * pos, w: r.w, h: r.h * f };
      pos += f;
      if (Array.isArray(k)) walk(k, cr, path ? path + "." + j : String(j));
      else out.panes[k] = cr;
      if (j < kids.length - 1) {
        out.gutters.push(dir === "H"
          ? { dir, path, j, n: kids.length, r, x: cr.x + cr.w, y: r.y, len: r.h }
          : { dir, path, j, n: kids.length, r, x: r.x, y: cr.y + cr.h, len: r.w });
      }
    });
  })(LAYOUTS[layout], { x: 0, y: 0, w: 1, h: 1 }, "");
  return out;
}

// miniatura SVG de um layout, desenhada com a mesma geometria das telas
function layoutIcon(name) {
  const W = 22, H = 15, gap = 1.6;
  const rects = geometry(name, {}).panes.map((r) =>
    `<rect x="${(r.x * W + gap / 2).toFixed(2)}" y="${(r.y * H + gap / 2).toFixed(2)}" width="${(r.w * W - gap).toFixed(2)}" height="${(r.h * H - gap).toFixed(2)}" rx="1.6"/>`);
  return `<svg class="li" viewBox="0 0 ${W} ${H}" aria-hidden="true">${rects.join("")}</svg>`;
}

layoutPicker.innerHTML = Object.entries(LAYOUT_NAMES).map(([k, name]) =>
  `<button type="button" role="radio" aria-checked="false" data-layout="${k}" title="${name}" aria-label="${name}">${layoutIcon(k)}</button>`).join("");

function syncLayoutPicker() {
  for (const b of layoutPicker.children) {
    const on = b.dataset.layout === state.layout;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", String(on));
  }
}

/* ordem: state.order[slot] = índice da tela que aparece naquela posição (muda ao arrastar a barra) */
function fixOrder() {
  const n = COUNT[state.layout];
  const o = (Array.isArray(state.order) ? state.order : []).filter((x, k, a) => Number.isInteger(x) && x >= 0 && x < n && a.indexOf(x) === k);
  for (let i = 0; i < n; i++) if (!o.includes(i)) o.push(i);
  state.order = o;
}
const slotOf = (i) => state.order.indexOf(i);
const paneAt = (slot) => state.order[slot];
// dados na ordem em que aparecem na tela (para presets, janelas por monitor e troca de layout)
const inSlotOrder = (arr) => state.order.map((i) => arr[i]);
function materializeOrder() {
  for (const k of PANE_KEYS) {
    const n = state.order.length;
    state[k] = [...inSlotOrder(state[k]), ...state[k].slice(n)];
  }
  state.order = [];
}

const FULL = { x: 0, y: 0, w: 1, h: 1 };
function positionAll() {
  geo = geometry();
  panes.forEach((p, i) => {
    const r = focused === i ? FULL : geo.panes[slotOf(i)];
    Object.assign(p.el.style, {
      left: `calc(${r.x * 100}% + 2px)`, top: `calc(${r.y * 100}% + 2px)`,
      width: `calc(${r.w * 100}% - 4px)`, height: `calc(${r.h * 100}% - 4px)`,
    });
  });
  gutterEls.forEach((g, k) => {
    const m = geo.gutters[k];
    Object.assign(g.style, m.dir === "H"
      ? { left: `calc(${m.x * 100}% - 4px)`, top: `${m.y * 100}%`, width: "8px", height: `${m.len * 100}%` }
      : { top: `calc(${m.y * 100}% - 4px)`, left: `${m.x * 100}%`, height: "8px", width: `${m.len * 100}%` });
  });
}

function makeGutter(k) {
  const g = document.createElement("div");
  g.className = "gutter g" + geometry().gutters[k].dir;
  g.title = "Arraste para redimensionar (duplo clique restaura)";
  g.onpointerdown = (e) => {
    const m = geo.gutters[k];
    const w0 = [...weightsFor(m.path, m.n)];
    const sum = w0.reduce((a, b) => a + b, 0);
    const start = m.dir === "H" ? e.clientX : e.clientY;
    const total = m.dir === "H" ? grid.clientWidth * m.r.w : grid.clientHeight * m.r.h;
    const min = sum * 0.06;
    g.setPointerCapture(e.pointerId);
    g.classList.add("drag");
    document.body.classList.add("dragging");
    g.onpointermove = (ev) => {
      let d = (((m.dir === "H" ? ev.clientX : ev.clientY) - start) / total) * sum;
      d = Math.max(-(w0[m.j] - min), Math.min(w0[m.j + 1] - min, d));
      const w = [...w0];
      w[m.j] += d; w[m.j + 1] -= d;
      state.sizes[m.path] = w;
      positionAll();
    };
    g.onpointerup = () => {
      g.onpointermove = g.onpointerup = null;
      g.classList.remove("drag");
      document.body.classList.remove("dragging");
      save();
    };
  };
  g.ondblclick = () => { delete state.sizes[geo.gutters[k].path]; positionAll(); save(); };
  return g;
}

/* ---------- arrastar a barra de uma tela para trocá-la de lugar ---------- */

function makeDraggable(p) {
  const handles = [p.el.querySelector(".bar"), p.el.querySelector(".meta")];
  for (const h of handles) h.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || focused >= 0 || e.target.closest("input, button, select")) return;
    const from = slotOf(p.i);
    const sx = e.clientX, sy = e.clientY;
    const box = grid.getBoundingClientRect();
    let started = false, target = from;
    h.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!started) {
        if (Math.hypot(dx, dy) < 5) return;
        started = true;
        p.el.classList.add("moving");
        document.body.classList.add("dragging");
      }
      p.el.style.transform = `translate(${dx}px, ${dy}px)`;
      const fx = (ev.clientX - box.left) / box.width, fy = (ev.clientY - box.top) / box.height;
      const hit = geo.panes.findIndex((r) => fx >= r.x && fx < r.x + r.w && fy >= r.y && fy < r.y + r.h);
      target = hit < 0 ? from : hit;
      panes.forEach((q) => q.el.classList.toggle("drop-target", q !== p && slotOf(q.i) === target));
    };
    const up = () => {
      h.removeEventListener("pointermove", move);
      h.removeEventListener("pointerup", up);
      h.removeEventListener("pointercancel", up);
      if (!started) return;
      p.el.classList.remove("moving");
      p.el.style.transform = "";
      document.body.classList.remove("dragging");
      panes.forEach((q) => q.el.classList.remove("drop-target"));
      if (target === from) return;
      [state.order[from], state.order[target]] = [state.order[target], state.order[from]];
      grid.classList.add("anim");
      positionAll();
      setTimeout(() => grid.classList.remove("anim"), 250);
      save();
    };
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", up);
    h.addEventListener("pointercancel", up);
  });
}

/* ---------- zoom e "ver como" (celular, tablet, desktop) ---------- */

// "auto" = renderiza numa largura virtual de 1280px e encolhe para caber no painel
function applyZoom(i) {
  const p = panes[i];
  if (!p) return;
  const w = p.view.clientWidth, h = p.view.clientHeight;
  if (!w || !h) return;
  const z = String(state.zooms[i] || state.zoom || "auto");
  const dev = z.startsWith("dev:") ? DEVICES[z.slice(4)] : null;
  let s, vw, vh, x = 0, y = 0;
  if (dev && dev.h) {
    // aparelho inteiro (largura e altura), encolhido para caber e centralizado
    s = Math.min(1, w / dev.w, h / dev.h);
    vw = dev.w; vh = dev.h;
    x = (w - vw * s) / 2; y = (h - vh * s) / 2;
  } else {
    s = dev ? Math.min(1, w / dev.w) : z === "auto" ? Math.min(1, w / 1280) : +z;
    vw = dev ? dev.w : w / s; vh = h / s;
  }
  p.frame.style.width = vw + "px";
  p.frame.style.height = vh + "px";
  p.frame.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  p.el.classList.toggle("device", !!(dev && dev.h));
}
const applyAllZoom = () => panes.forEach((_, i) => applyZoom(i));

/* ---------- telas ---------- */

const ERRORS = {
  "net::ERR_BLOCKED_BY_RESPONSE": "Este site não permite ser exibido dentro de outra página.",
  "net::ERR_BLOCKED_BY_CLIENT": "O carregamento foi bloqueado (extensão ou regra do navegador).",
  "net::ERR_NAME_NOT_RESOLVED": "Endereço não encontrado. Confira a URL.",
  "net::ERR_INTERNET_DISCONNECTED": "Sem conexão com a internet.",
  "net::ERR_CONNECTION_REFUSED": "O site recusou a conexão.",
  "net::ERR_CONNECTION_TIMED_OUT": "O site demorou demais para responder.",
};

function showErr(i, error) {
  const p = panes[i];
  p.err.hidden = !error;
  if (error) p.errMsg.textContent = ERRORS[error] || `Não foi possível carregar a página (${error}).`;
}

function setMeta(i, title, url) {
  const p = panes[i];
  p.title.textContent = title || "";
  p.rtitle.textContent = title || "";
  p.el.title = title || "";
  if (url) {
    p.fav.onerror = () => { p.fav.hidden = true; };
    p.fav.src = chrome.runtime.getURL("/_favicon/") + "?pageUrl=" + encodeURIComponent(url) + "&size=32";
    p.fav.hidden = false;
  } else {
    p.fav.hidden = true;
  }
}

function sendMute(i) {
  const p = panes[i];
  try { p.frame.contentWindow.postMessage({ __ms: "mute", muted: !!state.muted[i] }, "*"); } catch {}
  p.muteBtn.textContent = state.muted[i] ? "🔇" : "🔊";
  p.muteBtn.title = state.muted[i] ? "Reativar som desta tela" : "Silenciar esta tela";
}

function toggleMute(i) {
  if (!panes[i]) return;
  state.muted[i] = !state.muted[i];
  sendMute(i); save();
}

function toggleMuteAll() {
  const mute = panes.some((_, i) => !state.muted[i]);
  panes.forEach((_, i) => { state.muted[i] = mute; sendMute(i); });
  save();
}

/* ---------- tela anônima (escolha por tela) ----------
   No painel usa iframe "credentialless": a página abre sem os logins e cookies do usuário, numa sessão
   temporária que some quando a aba do MultiScreen fecha. Fora do painel, a tela abre numa janela anônima. */

const ANON_OK = "credentialless" in HTMLIFrameElement.prototype;

function setAnon(i, on, reload = true) {
  const p = panes[i];
  if (!p) return;
  on = on && ANON_OK;
  state.anon[i] = on;
  p.el.classList.toggle("is-anon", on);
  p.anonChip.disabled = !ANON_OK;
  p.anonChip.setAttribute("aria-pressed", String(on));
  p.anonChip.title = !ANON_OK ? "Seu Chrome não suporta telas anônimas dentro do painel (precisa do Chrome 110 ou mais novo)"
    : on ? "Tela anônima: sem seus logins e cookies; o que ela guardar some ao fechar o MultiScreen. Clique para voltar ao normal"
    : "Tornar esta tela anônima (abre sem seus logins e cookies)";
  p.openBtn.title = on ? "Abrir numa janela anônima" : "Abrir numa aba normal";
  p.openErrBtn.textContent = p.openBtn.title;
  p.frame.toggleAttribute("credentialless", on);
  if (reload) { save(); reloadPane(i); } // o modo anônimo só vale a partir da próxima navegação
}

// 📌 fixada: a tela nunca descansa sozinha
function setPinned(i, on) {
  const p = panes[i];
  if (!p) return;
  state.pinned[i] = on;
  p.pinChip.setAttribute("aria-pressed", String(on));
  p.pinChip.title = on ? "Fixada: esta tela nunca descansa sozinha. Clique para soltar" : "Fixar: esta tela nunca descansa sozinha";
}

// 🔥 a página está usando muito o processador (medido de dentro dela)
function setHeavy(i, on) {
  const p = panes[i];
  if (!p) return;
  p.heavy = on;
  p.heavyChip.hidden = !on;
}

// abre a página da tela fora do painel: aba normal, ou janela anônima se a tela for anônima
function openOutside(i) {
  const p = panes[i];
  const url = p.curUrl || toUrl(p.input.value);
  if (!url) return;
  chrome.runtime.sendMessage({ type: "openUrl", url, incognito: !!state.anon[i] })
    .then((r) => r && r.error && alert(r.error));
}

/* ---------- navegação e histórico próprio de cada tela (voltar / avançar) ----------
   O histórico do Chrome é um só para a aba inteira (todas as telas juntas), então cada tela guarda o seu. */

function syncNav(p) {
  p.backBtn.disabled = p.hi <= 0;
  p.fwdBtn.disabled = p.hi < 0 || p.hi >= p.hist.length - 1;
}

function histPush(p, url) {
  if (url === p.hist[p.hi]) return;
  p.hist = p.hist.slice(0, p.hi + 1);
  p.hist.push(url);
  if (p.hist.length > 50) p.hist.shift();
  p.hi = p.hist.length - 1;
}

// carrega um endereço na tela (quem chama cuida do histórico)
function load(i, url) {
  const p = panes[i];
  dequeue(p);
  p.curUrl = url;
  p.pendingNav = !!url; // a próxima "info" da página confirma o endereço (ou o corrige, se houve redirecionamento)
  showErr(i, null); setMeta(i, "", ""); setHeavy(i, false);
  p.input.value = url;
  p.frame.src = url || "about:blank";
  if (state.urls[i] !== url) { state.urls[i] = url; save(); }
}

// abrir algo novo na tela: endereço ou pesquisa (entra no histórico dela)
function openIn(i, text) {
  const p = panes[i];
  const url = toUrl(text);
  if (url) histPush(p, url);
  syncNav(p);
  markActive(i);
  load(i, url);
}

function goBack(i) {
  const p = panes[i];
  if (p.hi <= 0) return;
  p.hi--; syncNav(p); markActive(i); load(i, p.hist[p.hi]);
}

function goForward(i) {
  const p = panes[i];
  if (p.hi >= p.hist.length - 1) return;
  p.hi++; syncNav(p); markActive(i); load(i, p.hist[p.hi]);
}

function reloadPane(i) {
  const p = panes[i];
  markActive(i);
  load(i, p.curUrl || toUrl(p.input.value));
}

// a página da tela avisou título/endereço (content.js): links clicados lá dentro entram no histórico da tela
function onInfo(p, d) {
  if (p.pendingNav) { p.pendingNav = false; if (p.hi >= 0) p.hist[p.hi] = d.url; else histPush(p, d.url); }
  else histPush(p, d.url);
  syncNav(p);
  p.curUrl = d.url;
  p.el.classList.remove("queued");
  showErr(p.i, null);
  setMeta(p.i, d.title || d.url, d.url);
  if (document.activeElement !== p.input) p.input.value = d.url;
  if (state.urls[p.i] !== d.url) { state.urls[p.i] = d.url; saveSoon(); }
}

/* ---------- abrir as telas uma de cada vez (na ordem em que aparecem) ----------
   Vários sites pesados carregando juntos travam o PC; aqui cada tela espera a anterior terminar (no máximo 3 s). */

const loadQueue = [];
let loadBusy = false, loadGen = 0;

function enqueueLoad(i, url) {
  const p = panes[i];
  dequeue(p);
  p.el.classList.add("queued");
  loadQueue.push({ p, url });
  pumpLoads();
}

function dequeue(p) {
  const k = loadQueue.findIndex((x) => x.p === p);
  if (k >= 0) loadQueue.splice(k, 1);
  p.el.classList.remove("queued");
}

function pumpLoads() {
  if (loadBusy) return;
  const item = loadQueue.shift();
  if (!item) return;
  if (!item.p.el.isConnected) return pumpLoads(); // tela que não existe mais
  loadBusy = true;
  const gen = loadGen;
  let done = false;
  const next = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    setTimeout(() => { if (gen !== loadGen) return; loadBusy = false; pumpLoads(); }, 250);
  };
  const timer = setTimeout(next, 3000); // site lento não segura a fila
  item.p.frame.addEventListener("load", next, { once: true });
  load(item.p.i, item.url);
}

function resetLoads() { loadQueue.length = 0; loadBusy = false; loadGen++; }

function loadPanes(indices) {
  for (const i of state.order) {
    if (!indices.includes(i)) continue;
    const url = state.urls[i] || "";
    if (url) enqueueLoad(i, url); else load(i, "");
  }
}

/* ---------- montar as telas ---------- */

function buildPane(i) {
  const el = document.createElement("div");
  el.className = "pane";
  el.innerHTML = `
    <div class="bar">
      <span class="grip" title="Segure e arraste para mudar a tela de lugar">⠿</span>
      <button class="back" title="Voltar">←</button>
      <button class="fwd" title="Avançar">→</button>
      <button class="reload" title="Recarregar">⟳</button>
      <input placeholder="Pesquise ou digite um endereço">
      <button class="mute">🔊</button>
      <button class="rest">💤</button>
      <button class="open">↗</button>
      <button class="focus" title="Priorizar: ocupar o navegador todo (Esc volta)">⛶</button>
    </div>
    <div class="meta">
      <img class="fav" hidden alt=""><span class="title"></span>
      <button class="chip heavy" hidden title="Esta página está usando muito o processador. Clique para descansar a tela (ela para de ser desenhada)">🔥 Pesada</button>
      <button class="chip anonchip" aria-pressed="false">🕶<span class="lbl">Anônima</span></button>
      <button class="chip pinchip" aria-pressed="false">📌<span class="lbl">Fixada</span></button>
      <select class="pzoom" title="Zoom desta tela, ou ver o site como celular, tablet ou desktop"></select>
    </div>
    <div class="view">
      <iframe allow="autoplay; fullscreen; clipboard-write"></iframe>
      <div class="restov" title="Clique para acordar"><div class="zz">💤</div><b>Em descanso</b><span class="rtitle"></span><small class="rnote"></small><button>Acordar</button></div>
      <div class="err" hidden><p></p><button class="openerr"></button> <button class="retry">Tentar de novo</button></div>
      <div class="drop"><span>Solte para abrir nesta tela</span></div>
    </div>`;
  const q = (s) => el.querySelector(s);
  const p = {
    el, i,
    input: q("input"), frame: q("iframe"), view: q(".view"), fav: q(".fav"), title: q(".title"),
    err: q(".err"), errMsg: q(".err p"), openErrBtn: q(".openerr"), muteBtn: q(".mute"), restBtn: q(".rest"),
    rtitle: q(".rtitle"), rnote: q(".rnote"), openBtn: q(".open"), backBtn: q(".back"), fwdBtn: q(".fwd"),
    anonChip: q(".anonchip"), pinChip: q(".pinchip"), heavyChip: q(".heavy"), drop: q(".drop"),
    curUrl: "", hist: [], hi: -1, pendingNav: false, heavy: false,
  };
  panes[i] = p;

  const pz = q(".pzoom");
  for (const [v, t] of ZOOM_OPTS) pz.add(new Option(t, v));
  const og = document.createElement("optgroup");
  og.label = "Ver como";
  for (const [k, d] of Object.entries(DEVICES)) og.append(new Option(d.name, "dev:" + k));
  pz.append(og);
  pz.value = state.zooms[i] || "";
  pz.onchange = () => { state.zooms[i] = pz.value; save(); applyZoom(i); };

  const url = state.urls[i] || "";
  p.input.value = url;
  p.curUrl = url;
  if (url) { p.hist = [url]; p.hi = 0; }
  syncNav(p);
  setAnon(i, !!state.anon[i], false); // antes de carregar: o modo anônimo vale para a navegação
  setPinned(i, !!state.pinned[i]);
  p.frame.addEventListener("load", () => sendMute(i));
  new ResizeObserver(() => applyZoom(i)).observe(p.view);

  p.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { openIn(i, p.input.value); p.input.blur(); } });
  p.backBtn.onclick = () => goBack(i);
  p.fwdBtn.onclick = () => goForward(i);
  q(".reload").onclick = () => reloadPane(i);
  p.openBtn.onclick = () => openOutside(i);
  p.openErrBtn.onclick = () => openOutside(i);
  q(".retry").onclick = () => reloadPane(i);
  q(".focus").onclick = () => setFocus(focused === i ? -1 : i);
  p.muteBtn.onclick = () => toggleMute(i);
  p.restBtn.onclick = () => setRest(i, !state.resting[i]);
  q(".restov").onclick = () => setRest(i, false);
  p.anonChip.onclick = () => setAnon(i, !state.anon[i]);
  p.pinChip.onclick = () => { setPinned(i, !state.pinned[i]); save(); };
  p.heavyChip.onclick = () => setRest(i, true);
  for (const ev of ["pointerdown", "keydown"]) el.addEventListener(ev, () => markActive(i), true);
  wireDrop(p);
  setRest(i, !!state.resting[i], false);
  sendMute(i);
  makeDraggable(p);
  markActive(i);
  grid.append(el);
  return p;
}

// monta tudo do zero (abrir a aba, aplicar preset, diminuir o número de telas)
function render() {
  syncLayoutPicker();
  zoomSel.value = state.zoom;
  focused = -1;
  grid.classList.remove("focus");
  grid.innerHTML = "";
  panes = [];
  gutterEls = [];
  resetLoads();
  fixOrder();
  const n = COUNT[state.layout];
  for (let i = 0; i < n; i++) buildPane(i);
  finishLayout();
  loadPanes([...Array(n).keys()]);
}

function finishLayout() {
  gutterEls.forEach((g) => g.remove());
  gutterEls = geometry().gutters.map((_, k) => grid.appendChild(makeGutter(k)));
  setBar(!!state.barHidden, false);
  positionAll();
  applyAllZoom(); // já no tamanho certo, sem esperar o ResizeObserver
  updateRestAll();
}

// trocar de layout: com o mesmo número de telas (ou mais), as páginas abertas continuam como estão, sem recarregar
function setLayout(name) {
  const nOld = panes.length, nNew = COUNT[name];
  if (nNew < nOld) { materializeOrder(); state.layout = name; state.sizes = {}; save(); render(); return; }
  if (focused >= 0) setFocus(-1);
  state.layout = name;
  state.sizes = {};
  const added = [];
  for (let i = nOld; i < nNew; i++) { buildPane(i); added.push(i); }
  fixOrder(); // as telas novas entram nas últimas posições
  syncLayoutPicker();
  finishLayout();
  save();
  loadPanes(added);
}

// "Abrir no MultiScreen": usa a primeira tela vazia; sem nenhuma, ganha uma tela nova (até 5);
// com 5 cheias, abre na última (o endereço que estava nela fica no voltar ←)
function addUrlToPanel(url) {
  if (focused >= 0) setFocus(-1);
  const isEmpty = (i) => !(panes[i].curUrl || panes[i].input.value.trim());
  const slot = state.order.findIndex(isEmpty);
  let i;
  if (slot >= 0) {
    i = state.order[slot];
    openIn(i, url);
  } else if (panes.length < MAX) {
    i = panes.length;
    for (const k of PANE_KEYS) state[k][i] = k === "urls" ? url : k === "zooms" ? "" : false;
    setLayout(LAYOUT_FOR[panes.length + 1]);
  } else {
    i = state.order[state.order.length - 1];
    openIn(i, url);
  }
  flash(i);
}

function flash(i) {
  const el = panes[i].el;
  el.classList.remove("flash");
  void el.offsetWidth; // reinicia a animação
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1300);
}

/* ---------- barra superior: ocultar (as telas ganham o espaço) / mostrar ---------- */

const header = document.querySelector("header");
// a altura da barra varia (ela quebra em mais linhas em janelas estreitas); o CSS usa isso para escondê-la inteira
const syncHeaderHeight = () => document.documentElement.style.setProperty("--hdr-h", header.offsetHeight + "px");
new ResizeObserver(syncHeaderHeight).observe(header);
syncHeaderHeight();

// lembrete síncrono (localStorage) para a aba já abrir com a barra oculta, sem piscar enquanto o estado carrega
const BAR_HINT = KEY + ":barHidden";
try { if (localStorage.getItem(BAR_HINT) === "1") document.body.classList.add("bar-hidden"); } catch {}

let barAnimTimer;
function setBar(hidden, animate = true) {
  state.barHidden = hidden;
  syncHeaderHeight();
  if (animate) {
    document.body.classList.add("bar-anim");
    clearTimeout(barAnimTimer);
    barAnimTimer = setTimeout(() => { document.body.classList.remove("bar-anim"); applyAllZoom(); }, 300);
  }
  document.body.classList.toggle("bar-hidden", hidden);
  barToggle.setAttribute("aria-expanded", String(!hidden));
  barToggle.setAttribute("aria-label", hidden ? "Mostrar a barra" : "Ocultar a barra");
  barToggle.title = hidden ? "Mostrar a barra (Alt+B)" : "Ocultar a barra (Alt+B)";
  if (hidden) closePopovers(false);
  try { localStorage.setItem(BAR_HINT, hidden ? "1" : "0"); } catch {}
}
const toggleBar = () => { setBar(!state.barHidden); save(); };

/* ---------- descanso: a tela some do desenho (iframe com display:none), mas a página segue rodando ---------- */

const minutesText = (m) => (m >= 60 ? (m === 60 ? "1 hora" : `${m / 60} horas`) : `${m} min`);

function setRest(i, on, persist = true, reason = "") {
  const p = panes[i];
  if (!p) return;
  state.resting[i] = on;
  p.el.classList.toggle("resting", on);
  p.restBtn.textContent = on ? "☀" : "💤";
  p.restBtn.title = on ? "Acordar esta tela" : "Descansar esta tela (fica em segundo plano, gasta menos CPU)";
  p.rnote.textContent = reason === "auto"
    ? `Descansou sozinha depois de ${minutesText(settings.autoRest)} sem uso. A página continua aberta.`
    : "A página continua aberta em segundo plano, sem ser desenhada.";
  if (!on) { applyZoom(i); markActive(i); }
  if (persist) { save(); updateRestAll(); }
}

function updateRestAll() {
  const all = panes.length > 0 && panes.every((_, i) => state.resting[i]);
  restAllBtn.classList.toggle("on", all);
  restAllBtn.setAttribute("aria-pressed", String(all));
  restAllBtn.querySelector(".lbl").textContent = all ? "Acordar" : "Descansar";
  restAllBtn.title = all
    ? "Acordar todas as telas (Alt+D)"
    : "Descansar todas as telas: ficam em segundo plano e gastam menos CPU (Alt+D)";
}

function toggleRestAll() {
  const on = !panes.every((_, i) => state.resting[i]);
  panes.forEach((_, i) => setRest(i, on, false));
  save(); updateRestAll();
}

/* ---------- descanso automático: tela sem uso há X minutos descansa sozinha ----------
   Contam como uso: clicar, teclar ou rolar na tela (avisado pelo content.js), mexer na barra dela,
   priorizá-la e vídeo/áudio tocando. Telas fixadas (📌), em destaque ou vazias não descansam sozinhas. */

const lastActive = [];
function markActive(i) { lastActive[i] = Date.now(); }

function checkIdle() {
  const min = +settings.autoRest || 0;
  if (!min) return;
  const now = Date.now();
  panes.forEach((p, i) => {
    if (!p || state.resting[i] || state.pinned[i] || focused === i || !p.curUrl) return;
    if (now - (lastActive[i] || now) >= min * 60000) setRest(i, true, true, "auto");
  });
}
setInterval(checkIdle, 30000);

function setFocus(i) {
  if (i >= 0 && state.resting[i]) setRest(i, false); // priorizar uma tela em descanso acorda ela
  if (i >= 0) markActive(i);
  focused = i;
  grid.classList.toggle("focus", i >= 0);
  panes.forEach((p, k) => {
    const on = k === i;
    p.el.classList.toggle("focused", on);
    const b = p.el.querySelector(".focus");
    b.textContent = on ? "✕" : "⛶";
    b.title = on ? "Voltar ao layout (Esc)" : "Priorizar: ocupar o navegador todo (Esc volta)";
  });
  positionAll();
}

/* ---------- arrastar um link para uma tela ----------
   Os iframes "engolem" o arraste, então ao perceber um link sendo arrastado (aqui ou avisado pelo content.js)
   cada tela ganha uma área por cima para soltar. A tela de onde o arraste saiu fica de fora. */

let dropTimer = 0, dragSource = -1, dragSourceAt = 0;
const hasLink = (e) => { const t = e.dataTransfer && e.dataTransfer.types; return !!t && [...t].includes("text/uri-list"); };
const elementOf = (e) => (e.target instanceof Element ? e.target : null);

function showDropTargets() {
  const src = Date.now() - dragSourceAt < 30000 ? dragSource : -1;
  document.body.classList.add("dropping");
  panes.forEach((p) => p.drop.classList.toggle("source", p.i === src));
  keepDropTargets();
}
function keepDropTargets() { clearTimeout(dropTimer); dropTimer = setTimeout(hideDropTargets, 1200); }
function hideDropTargets() {
  clearTimeout(dropTimer);
  document.body.classList.remove("dropping");
  dragSource = -1;
  panes.forEach((p) => p.drop.classList.remove("over", "source"));
}

function droppedText(dt) {
  const first = (dt.getData("text/uri-list") || "").split(/\r?\n/).find((l) => l.trim() && !l.startsWith("#"));
  return (first || dt.getData("text/plain") || "").trim();
}

function wireDrop(p) {
  p.drop.addEventListener("dragover", (e) => {
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = "link";
    p.drop.classList.add("over");
    keepDropTargets();
  });
  p.drop.addEventListener("dragleave", () => p.drop.classList.remove("over"));
  p.drop.addEventListener("drop", (e) => {
    e.preventDefault(); e.stopPropagation();
    const text = droppedText(e.dataTransfer);
    hideDropTargets();
    if (focused >= 0 && focused !== p.i) setFocus(-1);
    if (text) openIn(p.i, text);
  });
}

document.addEventListener("dragenter", (e) => { if (hasLink(e)) showDropTargets(); });
// soltar um link fora das telas faria o Chrome trocar a aba do MultiScreen pelo link: isso é evitado aqui
document.addEventListener("dragover", (e) => {
  const el = elementOf(e);
  if (!hasLink(e) || (el && el.closest("input, textarea, .drop"))) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "none";
  if (document.body.classList.contains("dropping")) keepDropTargets();
});
document.addEventListener("drop", (e) => {
  const el = elementOf(e);
  if (!(el && el.closest("input, textarea"))) e.preventDefault();
  hideDropTargets();
});
document.addEventListener("dragend", hideDropTargets);

/* ---------- mensagens das telas (content.js) e do background ---------- */

window.addEventListener("message", (e) => {
  const d = e.data;
  if (!d || typeof d !== "object" || !d.__ms) return;
  if (d.__ms === "key") return handleKey(d);
  if (d.__ms === "drag") return showDropTargets();
  const p = panes.find((x) => x && x.frame.contentWindow === e.source);
  if (!p) return;
  if (d.__ms === "info") onInfo(p, d);
  else if (d.__ms === "activity") markActive(p.i);
  else if (d.__ms === "perf") setHeavy(p.i, !!d.heavy);
  else if (d.__ms === "dragsrc") { dragSource = p.i; dragSourceAt = Date.now(); }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "addUrl" && msg.tabId === myTab && /^https?:/i.test(msg.url || "")) addUrlToPanel(msg.url);
});

// (webNavigation e scripting só existem com a permissão; sem ela — extensão ainda não recarregada — o painel abre igual)
if (chrome.webNavigation) {
  // o script das telas é injetado aqui, só nas páginas abertas dentro deste painel (não roda nas outras abas do Chrome)
  chrome.webNavigation.onCommitted.addListener((d) => {
    if (d.tabId !== myTab || d.frameId === 0 || !/^https?:/i.test(d.url) || !chrome.scripting) return;
    chrome.scripting.executeScript({ target: { tabId: d.tabId, frameIds: [d.frameId] }, files: ["content.js"], injectImmediately: true })
      .catch(() => {}); // página de erro, quadro que já sumiu etc.
  });

  // uma tela (iframe direto do painel) não conseguiu carregar
  chrome.webNavigation.onErrorOccurred.addListener((d) => {
    if (d.tabId !== myTab || d.parentFrameId !== 0 || d.error === "net::ERR_ABORTED") return;
    let o; try { o = new URL(d.url).origin; } catch { return; }
    const org = (u) => { try { return new URL(u).origin; } catch { return ""; } };
    const p = panes.find((x) => x && (org(x.curUrl) === o || org(x.frame.src) === o));
    if (p) { p.curUrl = d.url; showErr(p.i, d.error); }
  });
}

/* ---------- atalhos ---------- */

function handleKey(k) {
  const digit = /^Digit(\d)$/.exec(k.code);
  if (k.code === "Escape" && !k.alt) { if (focused >= 0) setFocus(-1); return; }
  if (!k.alt) return;
  if (digit) {
    const n = +digit[1];
    if (k.shift) return applyPresetByNumber(n);
    if (n === 0) return setFocus(-1);
    if (n > panes.length) return;
    const i = paneAt(n - 1);
    return setFocus(focused === i ? -1 : i);
  }
  const len = panes.length;
  const cur = focused < 0 ? -1 : slotOf(focused);
  if (k.code === "Period") setFocus(paneAt(cur < 0 ? 0 : (cur + 1) % len));
  else if (k.code === "Comma") setFocus(paneAt(cur < 0 ? len - 1 : (cur - 1 + len) % len));
  else if (k.code === "KeyR") reloadAll();
  else if (k.code === "KeyM") { if (focused >= 0) toggleMute(focused); else toggleMuteAll(); }
  else if (k.code === "KeyP") { if (state.barHidden) { setBar(false); save(); } presetSel.focus(); }
  else if (k.code === "KeyD") toggleRestAll();
  else if (k.code === "KeyB") toggleBar();
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && popovers.some((p) => !p.panel.hidden)) { e.preventDefault(); closePopovers(true); return; }
  const k = { code: e.code, alt: e.altKey && !e.ctrlKey, shift: e.shiftKey };
  if (!k.alt && e.code !== "Escape") return;
  if (k.alt && /^(Digit\d|Comma|Period|Key[RMPDB])$/.test(e.code)) e.preventDefault();
  handleKey(k);
});

// recarregar tudo também vai uma tela de cada vez
function reloadAll() {
  for (const i of state.order) { const p = panes[i]; markActive(i); if (p.curUrl) enqueueLoad(i, p.curUrl); }
}

/* ---------- painéis que abrem de um botão da barra (configurações, janelas) ---------- */

const popovers = [];
function makePopover(btn, panel, onOpen) {
  const pop = {
    btn, panel,
    open() {
      closePopovers(false);
      if (onOpen) onOpen();
      panel.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      panel.focus(); // foco no painel, não num botão: um Enter apressado não faz nada
    },
    close(returnFocus = true) {
      if (panel.hidden) return;
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      if (returnFocus) btn.focus();
    },
  };
  btn.onclick = () => (panel.hidden ? pop.open() : pop.close());
  popovers.push(pop);
  return pop;
}
function closePopovers(returnFocus = false) { popovers.forEach((p) => p.close(returnFocus)); }

// fecha ao clicar fora; clicar dentro de uma tela (iframe) tira o foco da página, então "blur" também fecha
document.addEventListener("pointerdown", (e) => {
  for (const p of popovers) if (!p.panel.hidden && !p.panel.contains(e.target) && !p.btn.contains(e.target)) p.close(false);
});
window.addEventListener("blur", () => {
  closePopovers(false);
  // o clique foi dentro de uma tela: conta como uso dela (descanso automático)
  setTimeout(() => {
    const f = document.activeElement;
    const p = f && f.tagName === "IFRAME" && panes.find((x) => x && x.frame === f);
    if (p) markActive(p.i);
  }, 0);
});

/* ---------- cabeçalho ---------- */

zoomSel.onchange = () => { state.zoom = zoomSel.value; save(); applyAllZoom(); };
layoutPicker.onclick = (e) => {
  const b = e.target.closest("[data-layout]");
  if (b && b.dataset.layout !== state.layout) setLayout(b.dataset.layout);
};
restAllBtn.onclick = toggleRestAll;
barToggle.onclick = toggleBar;
document.getElementById("reload").onclick = reloadAll;
document.getElementById("shortcuts").onclick = () => alert(SHORTCUTS);

/* configurações (valem para todas as abas do MultiScreen e vão junto com a conta Google) */

const autoRestSel = document.getElementById("autoRestSel");
const searchSel = document.getElementById("searchSel");
function syncSettingsUI() {
  autoRestSel.value = String(settings.autoRest);
  searchSel.value = settings.search;
}
makePopover(document.getElementById("settingsBtn"), document.getElementById("settingsPanel"), syncSettingsUI);
function saveSettings(patch) {
  settings = { ...settings, ...patch };
  chrome.storage.sync.set({ settings }).catch(() => {});
}
autoRestSel.onchange = () => { saveSettings({ autoRest: +autoRestSel.value }); checkIdle(); };
searchSel.onchange = () => saveSettings({ search: searchSel.value });

/* abrir em janelas separadas: nada abre no primeiro clique; o usuário escolhe as telas e confirma em "Abrir N janelas" */

const winBtn = document.getElementById("windowsBtn");
const winPanel = document.getElementById("windowsPanel");
const winList = document.getElementById("windowsList");
const winInfo = document.getElementById("monitorsInfo");
const winMsg = document.getElementById("windowsMsg");
const winOpen = document.getElementById("windowsOpen");
let winRows = []; // { slot, url, title, include, anon }

const winPop = makePopover(winBtn, winPanel, () => {
  winRows = state.order.map((i, slot) => {
    const p = panes[i];
    const url = p ? p.curUrl || toUrl(p.input.value) : "";
    // começa com a escolha de anônima de cada tela; mudar aqui vale só para esta abertura
    return { slot, url, title: p ? p.title.textContent : "", include: !!url, anon: !!state.anon[i] };
  });
  renderWindowsList();
  winMsg.hidden = true;
  if (chrome.system && chrome.system.display) chrome.system.display.getInfo().then((ds) => {
    winInfo.textContent = ds.length > 1
      ? `${ds.length} monitores detectados: as janelas são distribuídas entre eles, na ordem das telas.`
      : "1 monitor detectado: as janelas ficam lado a lado nele.";
  }).catch(() => {});
});

function renderWindowsList() {
  winList.innerHTML = "";
  for (const r of winRows) {
    const li = document.createElement("li");
    li.className = "wrow" + (r.url ? "" : " empty");
    li.innerHTML = `
      <label class="wcheck"><input type="checkbox"><span class="box"><svg class="i"><use href="#i-check"/></svg></span></label>
      <span class="wnum">${r.slot + 1}</span>
      <img class="wfav" alt="" hidden>
      <span class="wtitle"></span>
      <button type="button" class="wanon" aria-pressed="false"><svg class="i"><use href="#i-incognito"/></svg><span>Anônima</span></button>`;
    const cb = li.querySelector("input"), an = li.querySelector(".wanon"), t = li.querySelector(".wtitle");
    t.textContent = r.url ? r.title || r.url : "Tela vazia";
    t.title = r.url;
    cb.setAttribute("aria-label", `Abrir a tela ${r.slot + 1}`);
    cb.checked = r.include;
    cb.disabled = an.disabled = !r.url;
    if (r.url) {
      const fav = li.querySelector(".wfav");
      fav.onerror = () => { fav.hidden = true; };
      fav.src = chrome.runtime.getURL("/_favicon/") + "?pageUrl=" + encodeURIComponent(r.url) + "&size=32";
      fav.hidden = false;
    }
    const syncAnon = () => {
      an.setAttribute("aria-pressed", String(r.anon));
      an.title = r.anon ? "Vai abrir numa janela anônima. Clique para abrir numa janela normal" : "Abrir esta tela numa janela anônima";
    };
    cb.onchange = () => { r.include = cb.checked; updateWindowsOpen(); };
    an.onclick = () => { r.anon = !r.anon; syncAnon(); };
    syncAnon();
    winList.append(li);
  }
  updateWindowsOpen();
}

function updateWindowsOpen() {
  const n = winRows.filter((r) => r.include && r.url).length;
  winOpen.disabled = n === 0;
  winOpen.textContent = n === 1 ? "Abrir 1 janela" : `Abrir ${n} janelas`;
}

document.getElementById("windowsCancel").onclick = () => winPop.close();
winOpen.onclick = async () => {
  const items = winRows.filter((r) => r.include && r.url).map((r) => ({ url: r.url, incognito: r.anon }));
  if (!items.length) return;
  winOpen.disabled = true;
  const res = await chrome.runtime.sendMessage({ type: "tile", items })
    .catch((e) => ({ failed: items.map((it) => ({ ...it, error: String(e) })) }));
  const failed = (res && res.failed) || [];
  if (!failed.length) return winPop.close(false);
  winMsg.textContent = (failed.length === 1 ? "1 janela não abriu: " : `${failed.length} janelas não abriram: `) + failed[0].error + ".";
  winMsg.hidden = false;
  updateWindowsOpen();
};
document.getElementById("importTabs").onclick = () => {
  chrome.runtime.sendMessage({ type: "importTabs", windowId: myWindow }).catch(() => {});
  winPop.close(false);
};

/* ---------- presets (no chrome.storage.sync: aparecem em todo computador com a mesma conta Google) ---------- */

function readPresets(all) {
  const out = {};
  for (const [k, v] of Object.entries(all || {})) if (k.startsWith(PRESET_KEY) && v && LAYOUTS[v.layout]) out[k.slice(PRESET_KEY.length)] = v;
  return out;
}
const sortedPresetNames = () => Object.keys(presets).sort((a, b) => a.localeCompare(b));

function renderPresets(selected = "") {
  presetSel.innerHTML = "<option value=\"\">Presets…</option>";
  for (const name of sortedPresetNames()) presetSel.add(new Option((name === defaultPreset ? "★ " : "") + name, name));
  presetSel.value = presets[selected] ? selected : "";
  updatePresetButtons();
}

// estrela preenchida = o preset selecionado é o padrão; estrela e lixeira só valem com um preset selecionado
function updatePresetButtons() {
  const name = presetSel.value;
  const on = !!name && name === defaultPreset;
  starBtn.disabled = deletePresetBtn.disabled = !name;
  starBtn.setAttribute("aria-pressed", String(on));
  starBtn.title = !name ? "Escolha um preset para marcá-lo como padrão"
    : on ? "Este é o preset padrão (abre sozinho em toda aba nova). Clique para desmarcar"
    : "Marcar como padrão: abre sozinho em toda aba nova";
}

const presetOf = () => ({
  layout: state.layout, zoom: state.zoom, sizes: structuredClone(state.sizes),
  zooms: inSlotOrder(state.zooms).map((z) => z || ""),
  urls: inSlotOrder(state.urls).map((u) => u || ""),
  anon: inSlotOrder(state.anon).map(Boolean),
  pinned: inSlotOrder(state.pinned).map(Boolean),
});

function applyPreset(name) {
  state = normState({ ...structuredClone(presets[name]), muted: [], resting: [], barHidden: state.barHidden });
  save(); render();
}

function applyPresetByNumber(n) {
  const name = sortedPresetNames()[n - 1];
  if (!name) return;
  presetSel.value = name;
  updatePresetButtons();
  applyPreset(name);
}

presetSel.onchange = () => {
  updatePresetButtons();
  if (presets[presetSel.value]) applyPreset(presetSel.value);
};

document.getElementById("savePreset").onclick = async () => {
  const name = (prompt("Nome do preset:", presetSel.value) || "").trim().slice(0, 80);
  if (!name) return;
  if (presets[name] && !confirm(`Já existe "${name}". Substituir?`)) return;
  const p = presetOf();
  try { await chrome.storage.sync.set({ [PRESET_KEY + name]: p }); }
  catch (e) { return alert("Não deu para salvar o preset: " + e.message); }
  presets[name] = p;
  renderPresets(name);
};

deletePresetBtn.onclick = () => {
  const name = presetSel.value;
  if (!name || !confirm(`Excluir o preset "${name}"?`)) return;
  delete presets[name];
  chrome.storage.sync.remove(PRESET_KEY + name).catch(() => {});
  if (defaultPreset === name) { defaultPreset = ""; chrome.storage.sync.remove("defaultPreset").catch(() => {}); }
  renderPresets();
};

starBtn.onclick = () => {
  const name = presetSel.value;
  if (!name) return;
  defaultPreset = defaultPreset === name ? "" : name;
  chrome.storage.sync.set({ defaultPreset }).catch(() => {});
  renderPresets(name);
};

document.getElementById("exportPresets").onclick = () => {
  const blob = new Blob([JSON.stringify({ multiscreenPresets: 1, presets, defaultPreset }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "multiscreen-presets.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const importFile = document.getElementById("importFile");
document.getElementById("importPresets").onclick = () => importFile.click();
importFile.onchange = async () => {
  const f = importFile.files[0];
  importFile.value = "";
  if (!f) return;
  let ok;
  try {
    const data = JSON.parse(await f.text());
    const src = data.presets && typeof data.presets === "object" ? data.presets : null;
    if (!src) throw new Error("formato");
    ok = {};
    for (const [name, p] of Object.entries(src)) {
      if (!p || !LAYOUTS[p.layout] || !Array.isArray(p.urls)) continue;
      const bools = (a) => (Array.isArray(a) ? a.slice(0, MAX).map((x) => x === true) : []);
      ok[String(name).slice(0, 80)] = {
        layout: p.layout, zoom: typeof p.zoom === "string" ? p.zoom : "auto",
        zooms: Array.isArray(p.zooms) ? p.zooms.slice(0, MAX).map(String) : [],
        anon: bools(p.anon), pinned: bools(p.pinned),
        sizes: p.sizes && typeof p.sizes === "object" ? p.sizes : {},
        urls: p.urls.slice(0, MAX).map((u) => String(u)),
      };
    }
    if (!Object.keys(ok).length) throw new Error("vazio");
  } catch {
    return alert("Arquivo inválido. Use um .json exportado pelo MultiScreen.");
  }
  const names = Object.keys(ok);
  const dup = names.filter((n) => presets[n]);
  if (dup.length && !confirm(`${dup.length} preset(s) já existem (${dup.join(", ")}). Substituir?`)) return;
  try { await chrome.storage.sync.set(Object.fromEntries(names.map((n) => [PRESET_KEY + n, ok[n]]))); }
  catch (e) { return alert("Não deu para salvar os presets: " + e.message); }
  Object.assign(presets, ok);
  renderPresets();
  alert(`${names.length} preset(s) importado(s).`);
};

// presets e configurações mudados em outro computador (ou em outra aba do MultiScreen)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  let presetsChanged = false;
  for (const [k, c] of Object.entries(changes)) {
    if (k.startsWith(PRESET_KEY)) {
      const name = k.slice(PRESET_KEY.length);
      if (c.newValue && LAYOUTS[c.newValue.layout]) presets[name] = c.newValue; else delete presets[name];
      presetsChanged = true;
    } else if (k === "defaultPreset") {
      defaultPreset = c.newValue || "";
      presetsChanged = true;
    } else if (k === "settings") {
      settings = { ...DEFAULT_SETTINGS, ...(c.newValue || {}) };
      syncSettingsUI();
    }
  }
  if (presetsChanged) renderPresets(presetSel.value);
});

// presets da versão anterior (salvos só neste computador) vão para a conta Google, uma vez
async function migrateLocalPresets(loc) {
  const copy = {};
  for (const [name, p] of Object.entries(loc.presets || {})) if (!presets[name] && p && LAYOUTS[p.layout]) copy[PRESET_KEY + name] = p;
  if (!defaultPreset && loc.defaultPreset && (presets[loc.defaultPreset] || copy[PRESET_KEY + loc.defaultPreset])) copy.defaultPreset = loc.defaultPreset;
  try {
    if (Object.keys(copy).length) await chrome.storage.sync.set(copy);
    Object.assign(presets, readPresets(copy));
    if (copy.defaultPreset) defaultPreset = copy.defaultPreset;
    chrome.storage.local.set({ presetsMigrated: true });
  } catch {} // sem acesso ao sync agora: tenta de novo na próxima abertura
}

/* ---------- início ---------- */

// a pasta da extensão tem uma versão mais nova do que a que o Chrome carregou (falta clicar em ↻ em chrome://extensions):
// avisa, porque permissões novas, o background e o script das telas só passam a valer depois disso
async function checkOutdated() {
  try {
    const disk = await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json();
    const loaded = chrome.runtime.getManifest();
    const missing = (disk.permissions || []).filter((p) => !(loaded.permissions || []).includes(p));
    if (disk.version === loaded.version && !missing.length) return;
    const n = document.createElement("div");
    n.className = "notice";
    n.setAttribute("role", "alert");
    n.innerHTML = `<span><b>Falta recarregar a extensão.</b> O Chrome ainda está usando uma versão antiga do MultiScreen, então algumas funções ficam desligadas. Em chrome://extensions, clique em ↻ no MultiScreen.</span>
      <button type="button" class="go">Abrir chrome://extensions</button><button type="button" class="x" aria-label="Fechar aviso">✕</button>`;
    n.querySelector(".go").onclick = () => chrome.tabs.create({ url: "chrome://extensions/?id=" + chrome.runtime.id });
    n.querySelector(".x").onclick = () => n.remove();
    document.body.append(n);
  } catch {}
}

// "esta aba está aberta" (renovado a cada 30 s): depois de atualizar ou recarregar a extensão, o Chrome fecha as abas
// dela, e o background reabre as que estavam abertas há pouco, com as mesmas telas
const SEEN_KEY = "seen:" + tabId;
const heartbeat = () => chrome.storage.local.set({ [SEEN_KEY]: { t: Date.now(), windowId: myWindow } }).catch(() => {});

// há outro MultiScreen aberto agora? (aí a aba nova não duplica as telas dele)
async function otherPanelOpen() {
  try {
    const ctx = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
    const panelUrl = chrome.runtime.getURL("multiscreen.html");
    return ctx.some((c) => c.documentUrl && c.documentUrl.startsWith(panelUrl) && c.tabId !== myTab);
  } catch { return false; }
}

// endereços que chegam pelo background: ?urls=[...] (abas abertas) ou ?add=url ("Abrir no MultiScreen")
const params = new URLSearchParams(location.search);
let incoming = [];
try { incoming = JSON.parse(params.get("urls") || "[]").filter((u) => typeof u === "string" && /^https?:/i.test(u)).slice(0, MAX); } catch {}
let addOne = /^https?:/i.test(params.get("add") || "") ? params.get("add") : "";
if (location.search) history.replaceState(null, "", location.pathname + location.hash);

Promise.all([
  chrome.storage.local.get([KEY, "lastState", "presets", "defaultPreset", "presetsMigrated"]),
  chrome.storage.sync.get(null).catch(() => ({})),
  chrome.tabs.getCurrent().catch(() => null),
]).then(async ([loc, syn, tab]) => {
  myTab = tab ? tab.id : null;
  myWindow = tab ? tab.windowId : null;
  presets = readPresets(syn);
  defaultPreset = syn.defaultPreset || "";
  settings = { ...DEFAULT_SETTINGS, ...(syn.settings || {}) };
  if (!loc.presetsMigrated) await migrateLocalPresets(loc);
  renderPresets();
  syncSettingsUI();
  const preset = defaultPreset && presets[defaultPreset];
  if (loc[KEY]) state = normState(loc[KEY]);
  else if (incoming.length) state = normState({ layout: LAYOUT_FOR[incoming.length], urls: incoming });
  else if (addOne && !preset) { state = normState({ layout: "cols2", urls: [addOne, ""] }); addOne = ""; }
  else if (preset) state = normState({ ...structuredClone(preset), muted: [], resting: [] }); // aba nova abre com o preset padrão
  else if (loc.lastState && !(await otherPanelOpen())) state = normState({ ...loc.lastState, resting: [] }); // continua de onde parou
  render();
  started = true;
  if (addOne) addUrlToPanel(addOne);
  save();
  heartbeat();
  setInterval(heartbeat, 30000);
  checkOutdated();
});

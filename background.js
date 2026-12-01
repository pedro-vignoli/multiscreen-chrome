const PANEL = chrome.runtime.getURL("multiscreen.html");

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: PANEL });
});

/* ---------- mandar para o MultiScreen (menu do botão direito) ---------- */

// (chrome.contextMenus só existe com a permissão; sem ela o resto do background continua funcionando)
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (chrome.contextMenus) chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "ms-link", title: "Abrir link no MultiScreen", contexts: ["link"] });
    chrome.contextMenus.create({ id: "ms-page", title: "Abrir esta página no MultiScreen", contexts: ["page"] });
    chrome.contextMenus.create({ id: "ms-tabs", title: "Abrir as abas desta janela no MultiScreen", contexts: ["action"] });
  });
  if (reason === "update") reopenPanels();
});

// ao atualizar (ou recarregar) a extensão, o Chrome fecha as abas dela; aqui elas voltam, com as mesmas telas.
// Cada MultiScreen aberto renova "seen:<id>" a cada 30 s; volta quem foi visto nos últimos 90 s.
async function reopenPanels() {
  const all = await chrome.storage.local.get(null);
  // não duplica uma aba que, por algum motivo, continue aberta
  const open = new Set((await chrome.runtime.getContexts({ contextTypes: ["TAB"] }).catch(() => []))
    .filter((c) => c.documentUrl && c.documentUrl.startsWith(PANEL)).map((c) => new URL(c.documentUrl).hash.slice(1)));
  const now = Date.now();
  const old = [];
  for (const [k, v] of Object.entries(all)) {
    if (!k.startsWith("seen:")) continue;
    const t = (v && v.t) || 0;
    if (now - t < 90000 && !open.has(k.slice(5))) {
      const win = v.windowId != null ? await chrome.windows.get(v.windowId).catch(() => null) : null;
      chrome.tabs.create({ url: PANEL + "#" + k.slice(5), windowId: win ? win.id : undefined, active: false }).catch(() => {});
    } else if (now - t > 7 * 86400000 && !open.has(k.slice(5))) old.push(k);
  }
  if (old.length) chrome.storage.local.remove(old);
}

if (chrome.contextMenus) chrome.contextMenus.onClicked.addListener((info, tab) => {
  const windowId = tab ? tab.windowId : undefined;
  if (info.menuItemId === "ms-tabs") return importTabs(windowId);
  const url = info.menuItemId === "ms-link" ? info.linkUrl : info.pageUrl;
  if (/^https?:/i.test(url || "")) sendToPanel(url, windowId);
});

// leva o endereço para um MultiScreen aberto (de preferência nesta janela); sem nenhum aberto, abre um novo com ele
async function sendToPanel(url, windowId) {
  const tabs = (await chrome.runtime.getContexts({ contextTypes: ["TAB"] }).catch(() => []))
    .filter((c) => c.documentUrl && c.documentUrl.startsWith(PANEL) && c.tabId >= 0);
  const target = tabs.find((c) => c.windowId === windowId) || tabs[0];
  if (!target) return chrome.tabs.create({ url: PANEL + "?add=" + encodeURIComponent(url), windowId });
  chrome.runtime.sendMessage({ type: "addUrl", url, tabId: target.tabId }).catch(() => {});
  chrome.tabs.update(target.tabId, { active: true }).catch(() => {});
  chrome.windows.update(target.windowId, { focused: true }).catch(() => {});
}

// abre um MultiScreen novo com as abas da janela (as selecionadas, se houver mais de uma; senão as primeiras), até 5
async function importTabs(windowId) {
  const tabs = await chrome.tabs.query(windowId === undefined ? { currentWindow: true } : { windowId });
  const selected = tabs.filter((t) => t.highlighted);
  const urls = (selected.length > 1 ? selected : tabs).map((t) => t.url || "").filter((u) => /^https?:/i.test(u)).slice(0, 5);
  if (urls.length) chrome.tabs.create({ url: PANEL + "?urls=" + encodeURIComponent(JSON.stringify(urls)), windowId });
}

/* ---------- abrir fora do painel ---------- */

const errText = (e) => String((e && e.message) || e);
// "Incognito mode is disabled": o modo anônimo foi bloqueado neste Chrome (ex.: política da empresa)
const friendly = (err, incognito) => incognito && /incognito/i.test(err)
  ? "o modo anônimo está bloqueado neste Chrome" : err;

// cria a janela na posição pedida; se o Chrome recusar a posição, abre mesmo assim onde ele escolher
async function createWindow(it, bounds) {
  const base = { url: it.url, incognito: !!it.incognito };
  if (!bounds) return chrome.windows.create(base);
  try { return await chrome.windows.create({ ...base, ...bounds }); } catch { return chrome.windows.create(base); }
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.type === "importTabs") { importTabs(msg.windowId); return; }

  // abre a página de uma tela fora do painel: aba normal, ou janela anônima se a tela for anônima
  if (msg.type === "openUrl") {
    const open = msg.incognito
      ? chrome.windows.create({ url: msg.url, incognito: true })
      : chrome.tabs.create({ url: msg.url });
    open.then(() => reply({ ok: true }), (e) => reply({ error: "Não deu para abrir: " + friendly(errText(e), msg.incognito) + "." }));
    return true;
  }

  // abre cada tela numa janela própria, distribuídas pelos monitores (da esquerda para a direita);
  // num monitor com mais de uma janela, elas ficam lado a lado. Cada item escolhe se a janela é anônima.
  if (msg.type !== "tile") return;
  (async () => {
    const items = (msg.items || []).filter((x) => x && x.url);
    const displays = (await chrome.system.display.getInfo().catch(() => []))
      .sort((a, b) => a.bounds.left - b.bounds.left || a.bounds.top - b.bounds.top);
    const m = displays.length, n = items.length;
    // posição de cada janela (sem monitores conhecidos, o Chrome escolhe)
    const slots = [];
    for (let d = 0; d < m && slots.length < n; d++) {
      const count = Math.floor(n / m) + (d < n % m ? 1 : 0);
      const wa = displays[d].workArea;
      const w = Math.floor(wa.width / count);
      for (let c = 0; c < count; c++) slots.push({ left: wa.left + c * w, top: wa.top, width: w, height: wa.height });
    }
    const failed = [];
    let opened = 0;
    for (let k = 0; k < n; k++) {
      try { await createWindow(items[k], slots[k]); opened++; }
      catch (e) { failed.push({ url: items[k].url, incognito: !!items[k].incognito, error: friendly(errText(e), items[k].incognito) }); }
    }
    reply({ ok: !failed.length, opened, failed, monitors: m });
  })();
  return true;
});

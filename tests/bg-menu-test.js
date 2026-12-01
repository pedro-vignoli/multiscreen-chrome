// Testa o menu "Abrir no MultiScreen" e "abas desta janela" do background.js real, com as APIs do Chrome imitadas.
const fs = require("fs");
const vm = require("vm");
const src = fs.readFileSync(process.argv[2], "utf8");
const PANEL = "chrome-extension://abc/multiscreen.html";

function boot({ contexts = [], tabs = [] } = {}) {
  const log = [];
  const h = {};
  const chrome = {
    action: { onClicked: { addListener() {} } },
    runtime: {
      getURL: (p) => "chrome-extension://abc/" + p,
      onInstalled: { addListener: (f) => (h.installed = f) },
      onMessage: { addListener: (f) => (h.message = f) },
      sendMessage: async (m) => { log.push(["runtime.sendMessage", m]); },
      getContexts: async () => contexts,
    },
    contextMenus: {
      removeAll: (cb) => { log.push(["menus.removeAll"]); cb && cb(); },
      create: (o) => log.push(["menus.create", o.id, o.contexts.join(",")]),
      onClicked: { addListener: (f) => (h.clicked = f) },
    },
    tabs: {
      create: async (o) => log.push(["tabs.create", decodeURIComponent(o.url.replace(PANEL, "PAINEL")), o.windowId]),
      update: async (id, o) => log.push(["tabs.update", id, o]),
      query: async () => tabs,
    },
    windows: { update: async (id, o) => log.push(["windows.update", id, o]), create: async () => {} },
    system: { display: { getInfo: async () => [] } },
  };
  vm.runInNewContext(src, { chrome, console, URL, encodeURIComponent, JSON });
  return { h, log };
}
const tick = () => new Promise((r) => setTimeout(r, 20));
const show = (t, log) => { console.log("\n" + t); for (const l of log) console.log("  " + JSON.stringify(l)); };

(async () => {
  let b = boot();
  b.h.installed({ reason: "install" });
  show("ao instalar: cria os 3 itens do menu", b.log);

  b = boot({ contexts: [
    { contextType: "TAB", documentUrl: PANEL + "#aaa", tabId: 10, windowId: 1 },
    { contextType: "TAB", documentUrl: PANEL + "#bbb", tabId: 20, windowId: 2 },
  ] });
  b.h.clicked({ menuItemId: "ms-link", linkUrl: "https://site.com/link" }, { windowId: 2 });
  await tick();
  show("link, com MultiScreen aberto nesta janela (2): vai para a aba 20 e foca nela", b.log);

  b = boot({ contexts: [{ contextType: "TAB", documentUrl: PANEL + "#aaa", tabId: 10, windowId: 1 }] });
  b.h.clicked({ menuItemId: "ms-page", pageUrl: "https://pagina.com/" }, { windowId: 3 });
  await tick();
  show("página, com MultiScreen aberto só em outra janela: usa ele mesmo assim", b.log);

  b = boot();
  b.h.clicked({ menuItemId: "ms-page", pageUrl: "https://pagina.com/x?y=1" }, { windowId: 3 });
  await tick();
  show("página, sem nenhum MultiScreen aberto: abre um novo com ela", b.log);

  b = boot();
  b.h.clicked({ menuItemId: "ms-link", linkUrl: "chrome://settings" }, { windowId: 3 });
  b.h.clicked({ menuItemId: "ms-link", linkUrl: "javascript:alert(1)" }, { windowId: 3 });
  await tick();
  show("links que não são sites (chrome://, javascript:): ignorados", b.log);

  const T = (url, highlighted = false) => ({ url, highlighted });
  b = boot({ tabs: [T("https://a.com"), T(PANEL), T("chrome://newtab"), T("https://b.com"), T("https://c.com"), T("https://d.com"), T("https://e.com"), T("https://f.com")] });
  b.h.clicked({ menuItemId: "ms-tabs" }, { windowId: 4 });
  await tick();
  show("abas desta janela (nenhuma selecionada): as 5 primeiras que são sites", b.log);

  b = boot({ tabs: [T("https://a.com"), T("https://b.com", true), T("https://c.com"), T("https://d.com", true)] });
  b.h.message({ type: "importTabs", windowId: 4 }, {}, () => {});
  await tick();
  show("abas desta janela (2 selecionadas com Ctrl): só as selecionadas", b.log);
})();

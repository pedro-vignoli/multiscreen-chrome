// Roda o background.js real com uma imitação das APIs do Chrome e confere onde cada janela abre.
const fs = require("fs");
const vm = require("vm");
const src = fs.readFileSync(process.argv[2], "utf8");

function run(displays, items, { failIncognito = false, rejectBounds = false, displayError = false } = {}) {
  const created = [];
  let onMessage;
  const chrome = {
    action: { onClicked: { addListener() {} } },
    webNavigation: { onErrorOccurred: { addListener() {} } },
    runtime: { getURL: (p) => p, sendMessage: () => Promise.resolve(), onMessage: { addListener: (f) => (onMessage = f) }, onInstalled: { addListener() {} } },
    contextMenus: { removeAll() {}, create() {}, onClicked: { addListener() {} } },
    system: { display: { getInfo: async () => { if (displayError) throw new Error("sem monitores"); return displays; } } },
    tabs: { create: async (o) => { created.push({ tab: o.url }); } },
    windows: {
      create: async (o) => {
        if (o.incognito && failIncognito) throw new Error("Incognito mode is disabled.");
        if (rejectBounds && "left" in o) throw new Error("Invalid value for bounds.");
        created.push(o);
      },
    },
  };
  vm.runInNewContext(src, { chrome, console });
  return new Promise((resolve) => {
    onMessage({ type: "tile", items }, {}, (res) => resolve({ res, created }));
  });
}

const D = (left, w, h) => ({ bounds: { left, top: 0, width: w, height: h }, workArea: { left, top: 0, width: w, height: h - 40 } });
const it = (n, incognito = false) => ({ url: "https://site" + n + ".com", incognito });
const show = (title, { res, created }) => {
  console.log("\n" + title);
  for (const c of created) console.log("  " + (c.tab ? "aba " + c.tab : `${c.url.padEnd(20)} anon=${c.incognito ? "sim" : "não"}  ` + ("left" in c ? `x=${c.left} y=${c.top} ${c.width}x${c.height}` : "(posição escolhida pelo Chrome)")));
  console.log("  resposta:", JSON.stringify(res));
};

(async () => {
  // dois monitores, listados fora de ordem (o da direita primeiro)
  const dois = [D(1920, 1920, 1080), D(0, 1920, 1080)];
  show("3 telas, 2 monitores (tela 2 anônima):", await run(dois, [it(1), it(2, true), it(3)]));
  show("1 tela, 2 monitores:", await run(dois, [it(1)]));
  show("4 telas, 1 monitor:", await run([D(0, 1920, 1080)], [it(1), it(2), it(3), it(4)]));
  show("2 telas, anônima bloqueada:", await run(dois, [it(1), it(2, true)], { failIncognito: true }));
  show("lista vazia / sem url:", await run(dois, [{ url: "" }]));
  show("posição recusada pelo Chrome (abre mesmo assim):", await run(dois, [it(1), it(2, true)], { rejectBounds: true }));
  show("não deu para ler os monitores (abre mesmo assim):", await run(dois, [it(1), it(2)], { displayError: true }));
})();

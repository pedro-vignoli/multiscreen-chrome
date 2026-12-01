// Recarregar a extensão não pode fazer as telas sumirem: a aba volta sozinha, e abrir pelo ícone continua de onde parou.
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const project = process.argv[2];
const here = __dirname;
const prof = path.join(require("os").tmpdir(), "ms-teste-" + (Date.now() % 100000)); // perfil temporário fora do OneDrive
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

const proc = spawn(CHROME, [
  "--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`,
  "--no-first-run", "--no-default-browser-check", "--window-size=1536,800", "about:blank",
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
proc.on("exit", (code) => log(`[Chrome headless fechou, código 0x${(code >>> 0).toString(16)}]`));

let id = 0; const pending = new Map(); const events = []; let buf = "";
proc.stdio[4].on("data", (c) => {
  buf += c.toString("utf8"); let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const d = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
    else events.push(d);
  }
});
const send = (method, params = {}, sessionId) => {
  const n = ++id; proc.stdio[3].write(JSON.stringify({ id: n, method, params, sessionId }) + "\0");
  return new Promise((res, rej) => pending.set(n, { res, rej }));
};
async function attach(targetId) {
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  return sessionId;
}
async function open(url) { const { targetId } = await send("Target.createTarget", { url }); return { targetId, sessionId: await attach(targetId) }; }
async function ev(sessionId, expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
  return r.result.value;
}
const exc = (sessionId) => events.filter((e) => e.sessionId === sessionId && e.method === "Runtime.exceptionThrown")
  .map((e) => e.params.exceptionDetails.exception ? e.params.exceptionDetails.exception.description : e.params.exceptionDetails.text);
const INFO = `(() => ({ hash: location.hash, layout: state.layout, telas: document.querySelectorAll("#grid .pane").length,
  enderecos: state.urls.slice(0, document.querySelectorAll("#grid .pane").length).map((u) => (u || "").replace("https://", "")),
  aviso: !!document.querySelector(".fatal") }))()`;
const panelTabs = async (PANEL) => (await send("Target.getTargets")).targetInfos.filter((t) => t.type === "page" && t.url.startsWith(PANEL));

(async () => {
  const { id: extId } = await send("Extensions.loadUnpacked", { path: project });
  await sleep(1000);
  const PANEL = `chrome-extension://${extId}/multiscreen.html`;

  // telas montadas pelo usuário
  const a = await open(PANEL + "#minhas");
  await sleep(1500);
  await ev(a.sessionId, `chrome.storage.local.set({ "state:minhas": { layout: "cols3",
    urls: ["https://example.com/um", "https://example.org/dois", "https://example.net/tres"] } }).then(() => "ok")`);
  await ev(a.sessionId, "location.reload(); 'ok'");
  await sleep(3000);
  log("antes:", JSON.stringify(await ev(a.sessionId, INFO)));

  // recarregar a extensão: carregar a mesma pasta de novo (é uma atualização, como o botão de recarregar em chrome://extensions)
  const again = await send("Extensions.loadUnpacked", { path: project }).catch((e) => ({ erro: e.message }));
  log("\ncarregada de novo:", JSON.stringify(again));
  await sleep(5000);
  const ext = (await send("Target.getTargets")).targetInfos.filter((t) => t.url.includes(extId)).map((t) => t.type + " " + t.url.replace(PANEL, "PAINEL").replace(`chrome-extension://${extId}/`, ""));
  log("alvos da extensão agora:", JSON.stringify(ext));
  const depois = await panelTabs(PANEL);
  log("\ndepois de recarregar a extensão, abas do MultiScreen:", JSON.stringify(depois.map((t) => t.url.replace(PANEL, ""))),
    "| é a mesma aba de antes?", depois.some((t) => t.targetId === a.targetId) ? "sim (o Chrome não fechou)" : "não (foi fechada e reaberta pela extensão)");

  // a função de reabrir, chamada direto no service worker: "seen" recente volta, antigo não
  const sw = (await send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && t.url.includes(extId));
  if (sw) {
    const s = await attach(sw.targetId);
    await ev(s, `chrome.storage.local.set({ "seen:recente": { t: Date.now() - 20000 }, "seen:antigo": { t: Date.now() - 600000 },
      "state:recente": { layout: "cols2", urls: ["https://example.com/recente", ""] } }).then(() => reopenPanels()).then(() => "ok")`);
    await sleep(2500);
    log("reopenPanels direto: abas agora", JSON.stringify((await panelTabs(PANEL)).map((t) => t.url.replace(PANEL, ""))));
  }
  for (const t of depois) {
    const s = await attach(t.targetId);
    await sleep(800);
    log("  aba reaberta:", JSON.stringify(await ev(s, INFO)), "| erros:", JSON.stringify(exc(s)));
  }

  // fecha tudo e abre pelo ícone (aba nova, sem #id): continua de onde parou
  for (const t of await panelTabs(PANEL)) await send("Target.closeTarget", { targetId: t.targetId });
  await sleep(1000);
  const b = await open(PANEL);
  await sleep(3000);
  log("\nabrindo pelo ícone sem nenhum aberto:", JSON.stringify(await ev(b.sessionId, INFO)), "| erros:", JSON.stringify(exc(b.sessionId)));

  // com um aberto, uma segunda aba nova não duplica as telas
  const c = await open(PANEL);
  await sleep(3000);
  log("segunda aba com outra já aberta:", JSON.stringify(await ev(c.sessionId, INFO)), "| erros:", JSON.stringify(exc(c.sessionId)));
})().catch((e) => log("FALHOU:", e.message)).finally(async () => {
  try { await send("Browser.close"); } catch {}
  await sleep(800);
  try { proc.kill(); } catch {}
  process.exit(0);
});

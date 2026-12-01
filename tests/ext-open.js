// Abre o painel de uma pasta de extensão (argumento) num Chrome headless isolado e conta telas, erros e avisos.
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const [project, shotName = "open.png", newManifest] = process.argv.slice(2);
const here = __dirname;
const prof = path.join(require("os").tmpdir(), "ms-teste-" + (Date.now() % 100000)); // perfil temporário fora do OneDrive
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

const proc = spawn(CHROME, [
  "--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`,
  "--no-first-run", "--no-default-browser-check", "--window-size=1536,700", "about:blank",
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });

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

(async () => {
  const { id: extId } = await send("Extensions.loadUnpacked", { path: project });
  await sleep(800);
  // simula "arquivos atualizados na pasta, mas a extensão não recarregada": troca o manifesto depois de carregar
  if (newManifest) fs.copyFileSync(newManifest, path.join(project, "manifest.json"));
  const { targetId } = await send("Target.createTarget", { url: `chrome-extension://${extId}/multiscreen.html` });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  await sleep(4000);
  const r = await send("Runtime.evaluate", { returnByValue: true, expression: `({
    telas: document.querySelectorAll("#grid .pane").length,
    presets: document.getElementById("preset").options.length,
    layoutAtivo: !!document.querySelector("#layoutPicker .on"),
    avisoErro: (document.querySelector(".fatal") || {}).innerText || null,
    avisoRecarregar: (document.querySelector(".notice") || {}).innerText || null,
  })` }, sessionId);
  log("painel:", JSON.stringify(r.result.value));
  const errs = events.filter((e) => e.sessionId === sessionId && e.method === "Runtime.exceptionThrown")
    .map((e) => e.params.exceptionDetails.exception ? e.params.exceptionDetails.exception.description.split("\n")[0] : e.params.exceptionDetails.text);
  log("erros:", JSON.stringify(errs));
  const s = await send("Page.captureScreenshot", { format: "png" }, sessionId);
  fs.writeFileSync(path.join(here, shotName), Buffer.from(s.data, "base64"));
})().catch((e) => log("FALHOU:", e.message)).finally(async () => {
  try { await send("Browser.close"); } catch {}
  await sleep(600);
  try { proc.kill(); } catch {}
  process.exit(0);
});

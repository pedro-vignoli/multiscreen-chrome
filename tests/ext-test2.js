// Testa a extensão de verdade (Chrome headless isolado, conexão por pipe + Extensions.loadUnpacked).
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const project = process.argv[2];
const here = __dirname;
const prof = path.join(require("os").tmpdir(), "ms-teste-" + (Date.now() % 100000)); // perfil temporário fora do OneDrive
const logFile = path.join(here, "log.txt");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
fs.writeFileSync(logFile, "");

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
async function open(url) {
  const { targetId } = await send("Target.createTarget", { url });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  return { targetId, sessionId };
}
async function attach(targetId) {
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  return sessionId;
}
async function ev(sessionId, expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
  return r.result.value;
}
const serverLog = () => fs.readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean);
// mundos isolados de extensão criados numa aba (cada script de extensão rodando num quadro cria um)
const isolatedWorlds = (sessionId) => events.filter((e) => e.sessionId === sessionId && e.method === "Runtime.executionContextCreated"
  && e.params.context.auxData && e.params.context.auxData.type === "isolated" && e.params.context.name === "MultiScreen").length;

(async () => {
  log("Chrome:", (await send("Browser.getVersion")).product);
  const { id: extId } = await send("Extensions.loadUnpacked", { path: project });
  log("extensão carregada:", extId);
  await sleep(800);

  // 1) aba comum: o script do MultiScreen NÃO deve entrar mais nela
  const comum = await open("http://127.0.0.1:8765/__cookie?p=aba-comum");
  await sleep(1500);
  log("\n[6] aba comum — scripts do MultiScreen rodando nela:", isolatedWorlds(comum.sessionId));

  // 2) painel com 3 telas: lenta, anônima, pesada
  const painel = await open(`chrome-extension://${extId}/multiscreen.html#teste`);
  await sleep(1000);
  await ev(painel.sessionId, `chrome.storage.local.set({ "state:teste": { layout: "cols3", anon: [false, true, false],
    urls: ["http://127.0.0.1:8765/__slow?ms=1500&p=E1", "http://127.0.0.1:8765/__slow?ms=1500&p=E2", "http://127.0.0.1:8765/__heavy"] } }).then(() => "ok")`);
  fs.writeFileSync(logFile, "");
  await ev(painel.sessionId, "location.reload(); 'ok'");
  await sleep(6500);
  const p1 = await ev(painel.sessionId, `(() => ({
    titulos: panes.map((p) => p.title.textContent), anonima: panes.map((p) => p.frame.hasAttribute("credentialless")),
    naFila: panes.map((p) => p.el.classList.contains("queued")),
  }))()`);
  log("\n[6] painel — scripts injetados nas telas:", isolatedWorlds(painel.sessionId), "| títulos vindos de dentro das telas:", JSON.stringify(p1.titulos), "| anônima:", JSON.stringify(p1.anonima));
  log("[4] ordem no servidor:\n   " + serverLog().filter((l) => /\[E\d\]/.test(l)).join("\n   "));

  // 3) voltar / avançar com navegação de verdade na tela 1
  const titulo0 = () => ev(painel.sessionId, "panes[0].title.textContent");
  await ev(painel.sessionId, `openIn(0, "127.0.0.1:8765/__cookie?p=nav1"); "ok"`); await sleep(1500);
  await ev(painel.sessionId, `openIn(0, "127.0.0.1:8765/__cookie?p=nav2"); "ok"`); await sleep(1500);
  const t2 = await titulo0();
  await ev(painel.sessionId, `panes[0].backBtn.click(); "ok"`); await sleep(1500);
  const tVoltar = await titulo0();
  await ev(painel.sessionId, `panes[0].fwdBtn.click(); "ok"`); await sleep(1500);
  const tAvancar = await titulo0();
  const navState = await ev(painel.sessionId, `({ tam: panes[0].hist.length, idx: panes[0].hi, voltar: !panes[0].backBtn.disabled, avancar: !panes[0].fwdBtn.disabled })`);
  log(`\n[8] tela 1: "${t2}" → ← "${tVoltar}" → → "${tAvancar}" | histórico ${JSON.stringify(navState)}`);

  // 4) pesquisa pela barra (só confere o endereço montado; não depende de internet)
  log("[9] pesquisa:", await ev(painel.sessionId, `new URL(toUrl("receita de bolo")).host + " q=" + new URL(toUrl("receita de bolo")).searchParams.get("q")`));

  // 5) tela pesada: o aviso 🔥 aparece (a medição leva ~20 s)
  let pesada = false;
  for (let t = 0; t < 40 && !pesada; t++) { await sleep(1000); pesada = await ev(painel.sessionId, "!panes[2].heavyChip.hidden"); }
  const leves = await ev(painel.sessionId, "[panes[0].heavyChip.hidden, panes[1].heavyChip.hidden]");
  log(`\n[5] tela 3 (página pesada) com 🔥: ${pesada} | telas 1 e 2 sem 🔥: ${JSON.stringify(leves)}`);

  // 6) trazer as abas desta janela para um MultiScreen novo (pelo link do painel "Janelas")
  const antes = new Set((await send("Target.getTargets")).targetInfos.map((t) => t.targetId));
  // (sem abrir o painel "Janelas": ele lê os monitores, o que derruba o Chrome headless)
  await ev(painel.sessionId, `document.getElementById("importTabs").click(); "ok"`);
  await sleep(3000);
  const novo = (await send("Target.getTargets")).targetInfos.find((t) => !antes.has(t.targetId) && t.type === "page" && t.url.includes("multiscreen.html"));
  if (novo) {
    const s = await attach(novo.targetId);
    await sleep(500);
    log("\n[13] abas trazidas para um MultiScreen novo:", JSON.stringify(await ev(s, "({ layout: state.layout, telas: state.urls.filter(Boolean) })")));
  } else log("\n[13] trazer abas: nenhum MultiScreen novo apareceu");

  // 7) "Abrir no MultiScreen" (menu do botão direito) chamando a função real no service worker
  const sw = (await send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && t.url.includes(extId));
  if (sw) {
    const s = await attach(sw.targetId);
    await ev(s, `sendToPanel("http://127.0.0.1:8765/__cookie?p=via-menu", undefined).then(() => "ok")`);
    await sleep(2000);
    const r = await ev(painel.sessionId, "({ telas: panes.length, tem: state.urls.some((u) => (u || '').includes('via-menu')) })");
    let r2 = null;
    if (novo) { const s2 = await attach(novo.targetId); r2 = await ev(s2, "({ telas: panes.length, tem: state.urls.some((u) => (u || '').includes('via-menu')) })"); }
    log("[13] \"Abrir no MultiScreen\": painel 1", JSON.stringify(r), "| painel 2", JSON.stringify(r2));
  } else log("[13] service worker não encontrado");

  const errs = events.filter((e) => e.method === "Runtime.exceptionThrown" && e.sessionId === painel.sessionId)
    .map((e) => e.params.exceptionDetails.exception ? e.params.exceptionDetails.exception.description : e.params.exceptionDetails.text);
  log("\nerros de JS no painel:", errs.length ? errs : "nenhum");
  const shot = await send("Page.captureScreenshot", { format: "png" }, painel.sessionId);
  fs.writeFileSync(path.join(here, "ext2-painel.png"), Buffer.from(shot.data, "base64"));
  log("foto: ext2-painel.png");
})().catch((e) => log("FALHOU:", e.message)).finally(async () => {
  try { await send("Browser.close"); } catch {}
  await sleep(800);
  try { proc.kill(); } catch {}
  process.exit(0);
});

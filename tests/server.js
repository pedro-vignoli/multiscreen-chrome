// Servidor de teste: serve os arquivos do projeto e /harness.html (multiscreen.html + stub da API chrome).
const http = require("http");
const fs = require("fs");
const path = require("path");

const project = process.argv[2];
const here = __dirname;
const port = +process.argv[3] || 8765;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file;
  if (url.pathname === "/harness.html") {
    const html = fs.readFileSync(path.join(project, "multiscreen.html"), "utf8")
      .replace('<script src="multiscreen.js">', '<script src="/__h/chrome-stub.js"></script>\n<script src="multiscreen.js">');
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(html);
  }
  const stamp = () => new Date().toISOString().slice(11, 23);
  if (url.pathname === "/__slow") {
    // página que demora para responder (para ver as telas abrindo uma de cada vez)
    const ms = Math.min(5000, +url.searchParams.get("ms") || 1000), p = url.searchParams.get("p");
    fs.appendFileSync(path.join(here, "log.txt"), `${stamp()} pedido[${p}]\n`);
    return setTimeout(() => {
      fs.appendFileSync(path.join(here, "log.txt"), `${stamp()} pronto[${p}]\n`);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(`<title>Lenta ${p}</title><body style="font:20px sans-serif">página lenta ${p}</body>`);
    }, ms);
  }
  if (url.pathname === "/__heavy") {
    // página que ocupa o processador (tarefas longas de ~400 ms a cada 500 ms) para testar o aviso 🔥
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(`<title>Pesada</title><body style="font:20px sans-serif">página pesada<script>
      setInterval(() => { const t = performance.now(); while (performance.now() - t < 400) {} }, 500);
    </script></body>`);
  }
  if (url.pathname === "/__cookie") {
    // anota se a página (tela) chegou com cookie — para provar que a tela anônima vai sem cookies
    fs.appendFileSync(path.join(here, "log.txt"), `${stamp()} cookie[${url.searchParams.get("p")}]: ${req.headers.cookie || "(nenhum)"}\n`);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(`<title>Teste ${url.searchParams.get("p")}</title><body style="font:20px sans-serif">cookie: ${req.headers.cookie ? "sim" : "não"}</body>`);
  }
  if (url.pathname === "/__log") {
    fs.appendFileSync(path.join(here, "log.txt"), (url.searchParams.get("d") || "") + "\n");
    res.writeHead(204); return res.end();
  }
  if (url.pathname.startsWith("/__h/")) file = path.join(here, url.pathname.slice(5));
  else file = path.join(project, decodeURIComponent(url.pathname));
  if (!file.startsWith(project) && !file.startsWith(here)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("404"); }
    if (file === path.join(project, "multiscreen.js")) buf = Buffer.from(buf.toString("utf8").replace(/\bchrome\./g, "__chromeStub."));
    res.writeHead(200, { "content-type": (types[path.extname(file)] || "application/octet-stream") + "; charset=utf-8", "cache-control": "no-store" });
    res.end(buf);
  });
}).listen(port, "127.0.0.1", () => console.log("ok http://127.0.0.1:" + port + "/harness.html"));

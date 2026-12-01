const src = require("fs").readFileSync(process.argv[2], "utf8");
const pick = (name) => src.slice(src.indexOf(name), src.indexOf("\n}\n", src.indexOf(name)) + 2);
const head = src.slice(0, src.indexOf("const MAX"));
eval(head + pick("function weightsFor") + pick("function geometry") + `
globalThis.LAYOUTS = LAYOUTS; globalThis.COUNT = COUNT; globalThis.run = (layout, sizes = {}) => { state = { layout, sizes }; return geometry(); };`.replace(/^/, "var state;"));
let fails = 0;
for (const l of Object.keys(LAYOUTS)) {
  const g = run(l);
  const area = g.panes.reduce((a, r) => a + r.w * r.h, 0);
  const ok = g.panes.length === COUNT[l] && Math.abs(area - 1) < 1e-9 && g.panes.every(Boolean);
  if (!ok) fails++;
  console.log(l.padEnd(6), "telas", g.panes.length, "divisórias", g.gutters.length, "área", area.toFixed(3), ok ? "OK" : "FALHOU");
}
const m = run("main2"); console.log("main2 tela0 largura", m.panes[0].w.toFixed(3), "(esperado 0.667)");
const s = run("grid5", { "1": [3, 1] }); console.log("grid5 com peso [3,1] na linha de baixo: tela3 largura", s.panes[3].w.toFixed(3), "(esperado 0.75)");
console.log("COUNT máx", Math.max(...Object.values(COUNT)));
process.exit(fails);


// Injetado pelo painel do MultiScreen só nas páginas das telas dele (não roda nas suas outras abas).
// Faz: silenciar mídia, mandar título/endereço, repassar atalhos, avisar que a tela está em uso (descanso
// automático), medir se a página está pesada e avisar quando um link é arrastado (para soltar numa tela).
(() => {
  if (window.__multiscreen) return; // já injetado neste documento
  window.__multiscreen = true;
  const ext = "chrome-extension://" + chrome.runtime.id;
  const ao = location.ancestorOrigins;
  if (window.parent === window || !ao || ao[ao.length - 1] !== ext) return;
  const topLevel = ao.length === 1; // a página da tela (não um iframe dentro dela)
  const toPanel = (msg) => { try { window.top.postMessage(msg, ext); } catch {} };

  /* ---------- som: silencia vídeo e áudio (o observador só fica ligado enquanto a tela está muda) ---------- */
  let muted = false;
  const touched = new WeakSet();
  const isMedia = (m) => m && (m.tagName === "VIDEO" || m.tagName === "AUDIO");
  const applyMute = () => document.querySelectorAll("video,audio").forEach((m) => {
    if (muted) { if (!m.muted) { m.muted = true; touched.add(m); } }
    else if (touched.has(m)) { m.muted = false; touched.delete(m); }
  });
  const observer = new MutationObserver(applyMute);
  const setMuted = (on) => {
    muted = on;
    applyMute();
    if (on) observer.observe(document, { childList: true, subtree: true }); else observer.disconnect();
  };
  // mídia que começa a tocar depois, ou que o site tenta reativar
  for (const ev of ["play", "playing", "volumechange"]) {
    document.addEventListener(ev, (e) => {
      if (muted && isMedia(e.target) && !e.target.muted) { e.target.muted = true; touched.add(e.target); }
    }, true);
  }

  /* ---------- uso da tela (descanso automático): avisa no máximo a cada 15 s; mídia tocando também conta ---------- */
  let lastUse = 0;
  const used = () => {
    const now = Date.now();
    if (now - lastUse < 15000) return;
    lastUse = now;
    // iframes internos avisam a página da tela, que repassa ao painel
    try { window.parent.postMessage({ __ms: "activity" }, topLevel ? ext : "*"); } catch {}
  };
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(ev, used, { capture: true, passive: true });
  setInterval(() => {
    for (const m of document.querySelectorAll("video,audio")) if (!m.paused && !m.ended) return used();
  }, 30000);

  window.addEventListener("message", (e) => {
    const d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.__ms === "mute" && e.source === window.parent) {
      setMuted(!!d.muted);
      // repassa para iframes dentro da página (ex.: vídeos incorporados)
      document.querySelectorAll("iframe").forEach((f) => { try { f.contentWindow.postMessage(d, "*"); } catch {} });
    } else if (d.__ms === "activity" && e.source && e.source !== window.parent) {
      try { if (e.source.parent === window) used(); } catch {}
    }
  });

  /* ---------- atalhos do MultiScreen mesmo com o foco dentro da página ---------- */
  window.addEventListener("keydown", (e) => {
    const alt = e.altKey && !e.ctrlKey;
    if (!(alt && /^(Digit\d|Comma|Period|Key[RMPDB])$/.test(e.code)) && !(e.key === "Escape" && !e.altKey && !e.ctrlKey && !e.shiftKey)) return;
    if (alt) e.preventDefault();
    toPanel({ __ms: "key", code: e.code, alt, shift: e.shiftKey });
  }, true);

  /* ---------- arrastar link: o painel mostra onde soltar (a tela de onde o arraste saiu fica de fora) ---------- */
  let lastDrag = 0;
  document.addEventListener("dragenter", (e) => {
    const t = e.dataTransfer && e.dataTransfer.types;
    if (!t || ![...t].includes("text/uri-list")) return;
    const now = Date.now();
    if (now - lastDrag < 300) return;
    lastDrag = now;
    toPanel({ __ms: "drag" });
  }, true);

  if (!topLevel) return;
  document.addEventListener("dragstart", () => toPanel({ __ms: "dragsrc" }), true);

  /* ---------- título e endereço atuais (para a barra da tela e o voltar/avançar) ---------- */
  let last = "";
  const sendInfo = () => {
    const key = document.title + "\n" + location.href;
    if (key === last) return;
    last = key;
    toPanel({ __ms: "info", title: document.title, url: location.href });
  };
  sendInfo();
  window.addEventListener("load", sendInfo);
  if (window.navigation) navigation.addEventListener("currententrychange", () => setTimeout(sendInfo, 0)); // navegação interna
  document.addEventListener("DOMContentLoaded", () => {
    sendInfo();
    if (document.head) new MutationObserver(sendInfo).observe(document.head, { childList: true, subtree: true, characterData: true });
  });
  setInterval(sendInfo, 5000); // reserva, caso algo escape dos eventos acima

  /* ---------- página pesada: soma das tarefas longas (> 50 ms); avisa quando passa de 25% do tempo por 20 s ---------- */
  try {
    let busy = 0, hot = 0, calm = 0, heavy = false, tick = performance.now();
    new PerformanceObserver((list) => { for (const en of list.getEntries()) busy += en.duration; }).observe({ type: "longtask" });
    toPanel({ __ms: "perf", heavy: false });
    setInterval(() => {
      const now = performance.now();
      const r = busy / Math.max(1, now - tick);
      busy = 0; tick = now;
      if (r >= 0.25) { hot++; calm = 0; } else if (r < 0.1) { calm++; hot = 0; }
      if (!heavy && hot >= 2) { heavy = true; toPanel({ __ms: "perf", heavy }); }
      else if (heavy && calm >= 3) { heavy = false; toPanel({ __ms: "perf", heavy }); }
    }, 10000);
  } catch {}
})();

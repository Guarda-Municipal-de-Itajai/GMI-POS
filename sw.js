/* App sem internet (GMI): guarda no celular as páginas e os arquivos do sistema para abrir mesmo sem sinal.
   Sempre tenta a internet primeiro (as atualizações chegam na hora); só usa a cópia guardada se a rede falhar
   ou demorar mais de 6 s. Não guarda dados: login, Firestore, fotos e mapas passam direto, sem cópia.
   Desligar: Central › Gestão › Funções do sistema › "Abrir sem internet" (remove esta cópia dos aparelhos). */
const CACHE = "gmi-app-v1";   // sw.js v2 (29/12/2026)
const CDN = [/^https:\/\/www\.gstatic\.com\/firebasejs\//, /^https:\/\/unpkg\.com\//, /^https:\/\/cdn\.jsdelivr\.net\//];
const NAO = /versao\.json|apk\.json|\/modelos\/|\/leis\//;   // versão sempre da rede; modelos e leis já têm cache próprio
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
function guardavel(req) {
  if (req.method !== "GET") return false;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) return !NAO.test(u.pathname) && /\.(html|js|mjs|css|png|svg|jpg|webp|json|woff2?)$|\/$/.test(u.pathname);
  return CDN.some(r => r.test(req.url));
}
async function guardar(req, res) {
  try {
    const c = await caches.open(CACHE), u = new URL(req.url);
    if (u.origin === self.location.origin && u.searchParams.has("v")) {   // tira as versões antigas do mesmo arquivo
      for (const k of await c.keys()) { const x = new URL(k.url); if (x.pathname === u.pathname && k.url !== req.url) await c.delete(k); }
    }
    await c.put(req, res);
  } catch (_) { }
}
self.addEventListener("fetch", e => {
  const req = e.request;
  if (!guardavel(req)) return;
  const nav = req.mode === "navigate";
  e.respondWith((async () => {
    const rede = fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) guardar(req, r.clone()); return r; });
    const copia = async () => { const c = await caches.open(CACHE); return (await c.match(req)) || (nav ? (await c.match(req, { ignoreSearch: true })) : null); };
    try {
      // página (navegação): só a rede; a cópia guardada só entra sem internet. Senão, numa rede lenta, abria a versão antiga
      // e a faixa "Atualizar agora" voltava em seguida (29/12/2026). Arquivos: rede, ou a cópia se demorar mais de 6 s.
      if (nav) return await rede;
      return await Promise.race([rede, new Promise((_, rej) => setTimeout(() => rej(new Error("lento")), 6000))]);
    } catch (err) {
      const c = await copia(); if (c) return c;
      try { return await rede; } catch (_) { }
      if (nav) return new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;padding:24px;background:#001A67;color:#fff"><h2>Sem internet</h2><p>Esta página ainda não foi aberta neste aparelho com internet. Conecte e abra de novo.</p></body>', { headers: { "Content-Type": "text/html; charset=utf-8" } });
      return Response.error();
    }
  })());
});

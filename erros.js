/* GMI – registro de erros de todas as páginas (app das viaturas, Central, escala, instruções, horas extras, psicologia).
   Pega: erros de JavaScript, promessas recusadas, console.error, arquivos que não carregaram, alertas e avisos de erro mostrados ao usuário.
   Grava na coleção "erros" (só o Adm lê). Sem login ou sem internet, guarda no aparelho e envia depois.
   Repetições do mesmo erro são agrupadas: envia a 1ª vez e depois no máximo a cada 10 min, com a contagem. */
(function () {
  "use strict";
  if (window.GMI_ERR) return;
  const PAG = (location.pathname.split("/").pop() || "index.html").replace(/\?.*$/, "");
  const FILA_K = "gmi_err_fila", MAX_SESSAO = 40, JANELA = 10 * 60 * 1000;
  const vistos = {}, PERFIL = {}; let enviados = 0, ocupado = false, dentro = false;
  const IGNORA = /ResizeObserver loop|Non-Error promise rejection captured with value: undefined|^Script error\.?$|chrome-extension:|moz-extension:|Failed to obtain primary lease|onnxruntime|graph\.cc:\d+ Graph\]|appears in graph inputs and will not be treated as constant/i;   // "primary lease": aviso do Firestore com o app aberto em mais de uma aba (não é falha)
  const AVISO = /\berro\b|não foi possível|nao foi possivel|falh|recusad|sem acesso|permission|denied|not allowed|tente de novo/i;
  const corta = (s, n) => { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) + "…" : s; };
  const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  function lerFila() { try { return JSON.parse(localStorage.getItem(FILA_K) || "[]"); } catch (e) { return []; } }
  function salvarFila(L) { try { localStorage.setItem(FILA_K, JSON.stringify(L.slice(-30))); } catch (e) { } }

  function registra(origem, msg, stack, extra) {
    if (dentro) return; dentro = true;
    try {
      msg = corta(msg || "(sem mensagem)", 500);
      if (IGNORA.test(msg)) return;
      const k = hash(PAG + "|" + origem + "|" + msg.replace(/\d{3,}/g, "#")), ag = Date.now(), v = vistos[k] || (vistos[k] = { n: 0, ult: 0 });
      v.n++;
      if (v.ult && ag - v.ult < JANELA) return;   // repetição: conta e manda depois
      if (enviados >= MAX_SESSAO) return;
      const n = v.n; v.n = 0; v.ult = ag; enviados++;
      const L = lerFila();
      L.push(Object.assign({
        k, origem, msg, stack: corta(stack || "", 2000), pagina: PAG, tela: corta(location.hash || "", 60),
        versao: corta(window.VERSAO_APP || ((document.querySelector('script[src*="comum.js"]') || {}).src || "").split("v=")[1] || "", 30),
        ua: corta(navigator.userAgent, 220), nativo: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()),
        online: navigator.onLine !== false, n, t: ag, data: hoje()
      }, extra || {}));
      salvarFila(L);
      setTimeout(enviar, 300);
    } catch (e) { } finally { dentro = false; }
  }

  async function enviar() {
    if (ocupado) return; const L = lerFila(); if (!L.length) return;
    let u = null, db = null; try { if (window.firebase && firebase.apps && firebase.apps.length) { u = firebase.auth().currentUser; db = firebase.firestore(); } } catch (e) { }
    if (!u || !db) return;   // sem login: fica guardado até entrar
    ocupado = true;
    try {
      if (!PERFIL[u.uid]) { PERFIL[u.uid] = {}; try { const d = await db.collection("users").doc(u.uid).get(); if (d.exists) PERFIL[u.uid] = d.data(); } catch (e) { } }
      const perfil = PERFIL[u.uid];
      const resto = [];
      for (const x of L) {
        const doc = Object.assign({}, x, { uid: u.uid, email: corta(u.email || "", 80), nome: corta(perfil.nome || "", 80), role: corta(perfil.role || "", 20) });
        try { db.collection("erros").add(doc).catch(() => { }); } catch (e) { resto.push(x); }   // sem internet: o Firestore guarda e envia depois
      }
      salvarFila(resto);
    } finally { ocupado = false; }
  }

  /* captura */
  window.addEventListener("error", e => {
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) { registra("arquivo", "Não carregou: " + (e.target.src || e.target.href).replace(/\?.*$/, ""), ""); return; }
    registra("erro", e.message || String(e.error || ""), (e.error && e.error.stack) || (e.filename ? e.filename.split("/").pop() + ":" + e.lineno + ":" + e.colno : ""));
  }, true);
  window.addEventListener("unhandledrejection", e => { const r = e.reason || {}; registra("promessa", (r.code ? r.code + ": " : "") + (r.message || String(r)), r.stack || ""); });
  const ce = console.error.bind(console);
  console.error = function (...a) { try { registra("console", a.map(x => x && x.message ? (x.code ? x.code + ": " : "") + x.message : typeof x === "object" ? (() => { try { return JSON.stringify(x); } catch (_) { return String(x); } })() : String(x)).join(" "), (a.find(x => x && x.stack) || {}).stack || ""); } catch (e) { } return ce(...a); };
  const al = window.alert ? window.alert.bind(window) : null;
  if (al) window.alert = function (m) { try { if (AVISO.test(String(m))) registra("aviso", String(m), new Error().stack); } catch (e) { } return al(m); };

  /* avisos mostrados na tela (toast do app etc.): as páginas chamam GMI_ERR.aviso(texto) */
  function aviso(t, extra) { if (AVISO.test(String(t))) registra("aviso", String(t), new Error().stack, extra); }

  /* mensagens de erro escritas na tela (elementos .err, como "Erro ao salvar: …") */
  const ultErr = new WeakMap();
  /* onde a mensagem apareceu: elemento (#id), seção da página e aba aberta – para saber qual tela deu erro */
  function onde(el) {
    try {
      const id = el.id || ((el.closest("[id]") || {}).id) || "", sec = (el.closest("section[id],.modal[id],.abM[id]") || {}).id || "";
      let aba = ""; try { aba = localStorage.gmiCentralAba || ""; } catch (e) { }
      return corta(["#" + id, sec && sec !== id ? "em #" + sec : "", aba ? "aba " + aba : "", location.hash || ""].filter(Boolean).join(" "), 60);
    } catch (e) { return ""; }
  }
  function olhaErr(el) { if (!el || !el.classList || !el.classList.contains("err")) return; const t = (el.textContent || "").trim(); if (!t || ultErr.get(el) === t) return; ultErr.set(el, t); aviso(t, { tela: onde(el) }); }
  try { new MutationObserver(ms => { for (const m of ms) { const el = m.target.nodeType === 3 ? m.target.parentElement : m.target; if (el && el.closest) olhaErr(el.closest(".err")); } }).observe(document.documentElement, { childList: true, characterData: true, subtree: true }); } catch (e) { }
  setInterval(enviar, 15000);
  window.addEventListener("online", () => setTimeout(enviar, 2000));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(enviar, 1000); });
  const espera = setInterval(() => { try { if (window.firebase && firebase.apps && firebase.apps.length) { clearInterval(espera); firebase.auth().onAuthStateChanged(u => { if (u) setTimeout(enviar, 1500); }); } } catch (e) { } }, 1000);

  window.GMI_ERR = { registra: (msg, ctx) => registra("registrado", (ctx ? ctx + ": " : "") + (msg && msg.message ? msg.message : String(msg)), msg && msg.stack), aviso, enviar };
})();

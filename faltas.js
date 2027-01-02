/* GMI – Faltas ao serviço e atestados (30/12/2026).
   A Supervisão (e acima; não a Central nem o NIC) registra que o GM não compareceu ao serviço. O GM recebe um aviso e tem 48 h para mandar
   o atestado pelo app (PDF ou foto). O Diretor Administrativo recebe os avisos, abre o atestado, o sistema lê (dias, CID, início, médico e CRM),
   ele confere e lança o afastamento (aparece na ficha funcional). Sem atestado em 48 h: alerta para o Diretor Administrativo decidir.
   Firestore (só atrás do login; nada disto vai para o repositório):
     faltas/{id}: { data, matricula, nome, uid, obs, registradoPor, registradoUid, registradoEm, prazo, status, atestado, lancado, justificativa, decidido* }
        status: aguardando | recebido | semJust | lancado | faltaFicha | justificada | cancelada
     faltas/{id}/partes/{v_000}: { b64 } – o atestado em pedaços
     faltas/{id}/sigilo/dados: { cid, dias, inicio, fim, medico, crm, tipo, obs } – só Adm, Diretor Administrativo e Comandante (regras: atVer) */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const PARTE = 700000, MAX = 8 * 1024 * 1024, H48 = 172800000;
  const iso = d => { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dBr = s => s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "";
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const somaDias = (s, n) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
  const falta = (ms) => { const h = Math.max(0, Math.round((ms - Date.now()) / 36e5)); return h >= 1 ? h + " h" : "menos de 1 h"; };
  const ST = {
    aguardando: ["Aguardando atestado", "#fb923c"], recebido: ["Atestado recebido: conferir e lançar", "#38bdf8"], semJust: ["48 h sem atestado", "#f87171"],
    lancado: ["Afastamento lançado", "#22c55e"], faltaFicha: ["Falta sem justificativa na ficha", "#f87171"], justificada: ["Justificada sem atestado", "#a3a3a3"], cancelada: ["Cancelada", "#737373"]
  };
  const aberta = f => ["aguardando", "recebido", "semJust"].includes(f.status);

  /* ---------- arquivo: PDF ou foto (a foto é reduzida antes de enviar) ---------- */
  const lerB64 = arq => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(arq); });
  async function prepara(arq) {
    if (/^image\//.test(arq.type)) {
      const url = await lerB64(arq), img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return { b64: c.toDataURL("image/jpeg", 0.82).split(",")[1], tipo: "image/jpeg", nome: (arq.name || "atestado").replace(/\.[^.]+$/, "") + ".jpg" };
    }
    return { b64: (await lerB64(arq)).split(",")[1] || "", tipo: "application/pdf", nome: arq.name || "atestado.pdf" };
  }
  async function envia(db, id, arq, quem) {
    if (!arq) throw new Error("Escolha o arquivo.");
    if (arq.size > MAX * 2) throw new Error("O arquivo é grande demais.");
    const p = await prepara(arq); if (p.b64.length > MAX * 1.37) throw new Error("O arquivo passa de 8 MB. Tire a foto de novo ou reduza o PDF.");
    const v = String(Date.now()), n = Math.ceil(p.b64.length / PARTE), ref = db.collection("faltas").doc(id);
    for (let i = 0; i < n; i++) await ref.collection("partes").doc(v + "_" + String(i).padStart(3, "0")).set({ b64: p.b64.slice(i * PARTE, (i + 1) * PARTE) });
    return { v, partes: n, tipo: p.tipo, nome: p.nome.slice(0, 120), tam: Math.round(p.b64.length * 0.75), em: Date.now(), por: quem.nome || "", porUid: quem.uid };
  }
  async function blobDe(db, f) {
    const a = f.atestado; if (!a) throw new Error("sem atestado");
    const sn = await db.collection("faltas").doc(f.id).collection("partes").get();
    const b64 = sn.docs.filter(d => d.id.startsWith(a.v + "_")).sort((x, y) => x.id.localeCompare(y.id)).map(d => d.data().b64 || "").join("");
    const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: a.tipo || "application/pdf" });
  }

  /* ---------- leitura do atestado: texto do PDF; se for foto ou PDF escaneado, leitura da imagem (Tesseract, no próprio computador) ---------- */
  const PDFJS = new URL("lib/pdfjs/pdf.min.mjs", location.href).href, PDFJS_W = new URL("lib/pdfjs/pdf.worker.min.mjs", location.href).href;
  let pdfjsP = null; const pdfjs = () => pdfjsP || (pdfjsP = import(PDFJS).then(m => { m.GlobalWorkerOptions.workerSrc = PDFJS_W; return m; }));
  const TJ = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/", CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/", LANG = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int";
  const script = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("não carregou o leitor")); document.head.appendChild(s); });
  async function ocr(img, msg) {
    if (!window.Tesseract) { msg && msg("Baixando o leitor de imagem (só na primeira vez)…"); await script(TJ + "tesseract.min.js"); }
    msg && msg("Lendo a imagem do atestado…");
    const w = await Tesseract.createWorker("por", 1, { workerPath: TJ + "worker.min.js", corePath: CORE, langPath: LANG, gzip: true });
    try { return (await w.recognize(img)).data.text || ""; } finally { w.terminate(); }
  }
  async function textoDe(blob, msg) {
    if (/^image\//.test(blob.type)) return ocr(blob, msg);
    const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; let t = "";
    for (let p = 1; p <= Math.min(doc.numPages, 3); p++) { const tc = await (await doc.getPage(p)).getTextContent(); for (const it of tc.items) t += it.str + (it.hasEOL ? "\n" : " "); t += "\n"; }
    if (t.replace(/\s/g, "").length >= 60) return t;
    const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 2.2 }), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; return ocr(c, msg);
  }
  const EXT = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, vinte: 20, trinta: 30, sessenta: 60, noventa: 90 };
  function ler(txt) {
    const U = String(txt || "").replace(/\s+/g, " "), N = semAc(U), r = {};
    let m = U.match(/C\.?\s?I\.?\s?D\.?(?:\s*-?\s*10)?\s*[:\-–]?\s*([A-TV-Z]\s?\d{2}(?:\s?[.,]\s?\d{1,2})?)/i) || U.match(/\b([A-TV-Z]\d{2}\.\d)\b/);
    if (m) r.cid = m[1].replace(/\s/g, "").replace(",", ".").toUpperCase();
    m = N.match(/(\d{1,3})\s*(?:\([a-z ]{2,25}\))?\s*(?:\(?\s*dias?\b)/) || N.match(/\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|vinte|trinta|sessenta|noventa)\s+dias?\b/);
    if (m) { const d = /^\d+$/.test(m[1]) ? +m[1] : EXT[m[1]]; if (d > 0 && d <= 365) r.dias = d; }
    m = N.match(/(\d{1,2})\s*(?:h|horas?)\b/); if (!r.dias && m && /comparec/.test(N)) r.horas = +m[1];
    m = N.match(/a partir d[eoa]\s*(?:dia\s*)?(\d{2})\/(\d{2})\/(\d{2,4})/) || N.match(/(?:em|data|desde)\s*[:]?\s*(\d{2})\/(\d{2})\/(\d{4})/) || N.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) { const a = m[3].length === 2 ? "20" + m[3] : m[3]; r.inicio = `${a}-${m[2]}-${m[1]}`; }
    m = U.match(/CRM\s*[-/:]?\s*(?:[A-Z]{2}\s*[-/:]?\s*)?(\d{3,7})(?:\s*[-/]\s*([A-Z]{2}))?/i); if (m) r.crm = m[1] + (m[2] ? "/" + m[2].toUpperCase() : "");
    m = U.match(/\bDr[aª]?\.?\s+([A-ZÀ-Ú][a-zà-ú]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][a-zà-ú]+){1,4})/); if (m) r.medico = m[1];
    r.tipo = r.horas ? "comparecimento" : "atestado";
    return r;
  }

  /* ---------------- App do guarda: aviso no Início e envio do atestado ---------------- */
  let L = [], off = null, cbs = [];
  function ouvir(db, uid, cb) {
    if (cb) cbs.push(cb);
    if (off || !db || !uid) return;
    off = db.collection("faltas").where("uid", "==", uid).onSnapshot(s => { L = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.registradoEm || 0) - (a.registradoEm || 0)); cbs.forEach(f => { try { f(L); } catch (_) { } }); }, () => { });
  }
  function naHome(el, ctx) {
    if (!el) return; const v = el.querySelector("#faltaCard"); if (v) v.remove();
    const P = L.filter(f => ["aguardando", "semJust"].includes(f.status)), R = L.filter(f => f.status === "recebido" && Date.now() - (f.atestado && f.atestado.em || 0) < 3 * 864e5);
    if (!P.length && !R.length) return;
    const d = document.createElement("div"); d.id = "faltaCard";
    d.innerHTML = P.map(f => `<div class="card" style="padding:14px;margin:0 0 12px;border:2px solid ${f.status === "semJust" ? "#DC2626" : "#EA580C"}">
      <div style="font-size:12px;font-weight:800;letter-spacing:.04em;color:${f.status === "semJust" ? "#B91C1C" : "#C2410C"}">${f.status === "semJust" ? "PRAZO DO ATESTADO ENCERRADO" : f.devolvido ? "ENVIE O ATESTADO DE NOVO" : "ENVIE O ATESTADO"}</div>${f.devolvido && ["aguardando", "semJust"].includes(f.status) ? `<div style="font-size:13.5px;font-weight:700;color:#B91C1C;margin-top:4px">O arquivo que você enviou foi devolvido: ${esc(f.devolvido.motivo || "")}</div>` : ""}
      <div style="font-size:16px;font-weight:800;margin:4px 0">Falta ao serviço em ${esc(dBr(f.data))}</div>
      <div class="mut" style="font-size:13.5px">${f.status === "semJust" ? "As 48 h passaram. Se você tem atestado, envie mesmo assim: o Diretor Administrativo decide." : `Registrada pela Supervisão. Você tem até <b>${esc(dh(f.prazo))}</b> (faltam ${falta(f.prazo)}) para enviar o atestado.`}</div>
      <label style="display:block;margin-top:10px"><span class="ok" style="display:flex;align-items:center;justify-content:center;min-height:50px;border-radius:12px;font-weight:800;cursor:pointer;background:#001A67;color:#fff">📎 Enviar atestado (PDF ou foto)</span>
        <input type="file" accept="application/pdf,.pdf,image/*" data-fenv="${esc(f.id)}" style="display:none"></label>
      <div class="mut" data-fmsg="${esc(f.id)}" style="font-size:12.5px;margin-top:6px">Tire uma foto nítida, com o atestado inteiro e legível. Só o Diretor Administrativo, o Comandante e o Adm veem o atestado.</div></div>`).join("")
      + R.map(f => `<div class="card" style="padding:12px 14px;margin:0 0 12px;border:1px solid var(--line)"><b style="color:#15803D">✓ Atestado enviado</b> <span class="mut" style="font-size:13px">(falta de ${esc(dBr(f.data))}, em ${esc(dh(f.atestado.em))}). O Diretor Administrativo vai conferir.</span></div>`).join("");
    el.prepend(d);
    d.querySelectorAll("[data-fenv]").forEach(inp => inp.onchange = async () => {
      const id = inp.dataset.fenv, msg = d.querySelector(`[data-fmsg="${id}"]`), arq = inp.files[0]; if (!arq) return;
      inp.value = ""; const fa = P.find(x => x.id === id) || {};
      /* 02/01/2027: antes de enviar, o guarda vê o arquivo e confirma que é o atestado desta falta (evita foto errada ou atestado de outro dia) */
      const conf = await conferir(arq, fa); if (!conf) { msg.style.color = ""; msg.textContent = "Envio cancelado. Escolha o arquivo certo quando quiser."; return; }
      msg.textContent = "Enviando…"; msg.style.color = "";
      try { const U = ctx.U, a = await envia(ctx.db, id, arq, { nome: U.nome, uid: U.uid }); a.conferido = { em: Date.now(), texto: conf }; await ctx.db.collection("faltas").doc(id).update({ status: "recebido", atestado: a }); ctx.toast && ctx.toast("Atestado enviado."); }
      catch (e) { msg.style.color = "#DC2626"; msg.textContent = "Não enviou: " + (e.code === "unavailable" ? "sem internet. Tente de novo quando a conexão voltar." : (e.code || e.message)); }
    });
  }

  /* tela de conferência do guarda: mostra o arquivo (foto ou páginas do PDF) e só envia depois do "Conferi" */
  function conferir(arq, f) {
    return new Promise(res => {
      const dia = dBr(f.data || ""), texto = `Conferi o arquivo: é o atestado (ou declaração) referente à falta de ${dia}, inteiro e legível.`;
      const m = document.createElement("div"); m.className = "modal on"; m.style.zIndex = "9999";
      m.innerHTML = `<div class="box" style="max-width:560px"><h2 style="margin:0 0 4px">Confira antes de enviar</h2>
        <div style="font-size:15px;margin:0 0 10px">Falta ao serviço de <b style="font-size:18px;color:#B91C1C">${esc(dia)}</b></div>
        <div id="fcVis" style="border:1px solid var(--line,#ccc);border-radius:12px;background:#f4f5f7;max-height:45vh;overflow:auto;text-align:center;padding:6px"><p class="mut">Abrindo o arquivo…</p></div>
        <div class="mut" style="font-size:12.5px;margin:6px 0 10px">${esc(arq.name || "")} · ${Math.round(arq.size / 1024)} KB</div>
        <label style="display:flex;gap:10px;align-items:flex-start;font-size:14.5px;font-weight:600;padding:10px;border-radius:10px;background:#FFF7ED;border:1px solid #FDBA74">
          <input type="checkbox" id="fcOk" style="width:22px;height:22px;min-height:0;flex:none;margin-top:1px"> <span>${esc(texto)}</span></label>
        <button class="ok" id="fcEnv" disabled style="width:100%;margin-top:10px;min-height:52px;font-size:16px;opacity:.5">Confirmar e enviar</button>
        <button class="sec" id="fcX" style="width:100%;margin-top:8px">Não é este: escolher outro</button></div>`;
      document.body.appendChild(m);
      const fim = v => { m.remove(); try { URL.revokeObjectURL(url); } catch (_) { } res(v); };
      const ok = m.querySelector("#fcOk"), env = m.querySelector("#fcEnv");
      ok.onchange = () => { env.disabled = !ok.checked; env.style.opacity = ok.checked ? "1" : ".5"; };
      env.onclick = () => { if (ok.checked) fim(texto); };
      m.querySelector("#fcX").onclick = () => fim(null);
      const vis = m.querySelector("#fcVis"), url = URL.createObjectURL(arq);
      if (/^image\//.test(arq.type)) { vis.innerHTML = `<img src="${url}" alt="Arquivo escolhido" style="max-width:100%;height:auto;display:block;margin:0 auto">`; return; }
      (async () => { try {
          const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await arq.arrayBuffer()), isEvalSupported: false }).promise; vis.innerHTML = "";
          for (let p = 1; p <= Math.min(doc.numPages, 3); p++) { const pg = await doc.getPage(p), vp = pg.getViewport({ scale: 1.4 }), c = document.createElement("canvas");
            c.width = vp.width; c.height = vp.height; c.style.cssText = "max-width:100%;height:auto;display:block;margin:0 auto 6px;background:#fff"; vis.appendChild(c);
            await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; }
          if (doc.numPages > 3) vis.insertAdjacentHTML("beforeend", `<p class="mut">+ ${doc.numPages - 3} página(s)</p>`);
        } catch (e) { vis.innerHTML = '<p style="color:#B91C1C;font-weight:700">Não consegui mostrar este arquivo. Confira se é mesmo o PDF do atestado antes de enviar.</p>'; } })();
    });
  }

  /* ---------------- Central: registrar (Supervisão) e conferir/lançar (Diretor Administrativo) ---------------- */
  function central(cx) {
    const { db, ME, el } = cx; if (!el) return null;
    const podeReg = GMI.pode(ME, "faltaReg"), ver = GMI.pode(ME, "atestadoVer"), lanca = GMI.pode(ME, "atestadoLancar"), decide = GMI.pode(ME, "atestadoDecidir");
    let F = [], G = [], U = [], filtro = "abertas", form = null, conf = null, offC = null;
    const nEl = document.getElementById("nFalt");
    const pronto = () => {
      if (!offC) { const de = Date.now() - 120 * 864e5;
        offC = db.collection("faltas").where("registradoEm", ">=", de).onSnapshot(s => { F = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.registradoEm || 0) - (a.registradoEm || 0)); conta(); if (!form && !conf) render(); },
          e => { el.innerHTML = `<p class="mut">Não foi possível carregar: ${esc(e.code || e.message)}</p>`; }); }
    };
    const pend = () => F.filter(f => ver ? ["recebido", "semJust"].includes(f.status) : f.status === "semJust" && f.registradoUid === ME.uid).length;
    function conta() { if (nEl) nEl.textContent = pend() || ""; try { window.dispatchEvent(new Event("gmi-he")); } catch (_) { } }
    async function guardas() {
      if (G.length) return;
      const [g, u] = await Promise.all([db.collection("guardas_pub").get().catch(() => null), db.collection("users").get().catch(() => null)]);
      U = u ? u.docs.map(d => ({ uid: d.id, ...d.data() })).filter(x => !x.externo && x.nome) : [];
      const mat = x => String(x || "").replace(/\D/g, ""), porMat = {};
      U.forEach(x => { if (mat(x.matricula)) porMat[mat(x.matricula)] = x; });
      G = (g ? g.docs.map(d => ({ matricula: mat(d.data().matricula || d.id), nome: d.data().nome || "" })) : []).filter(x => x.matricula && x.nome);
      U.forEach(x => { const m = mat(x.matricula); if (m && !G.some(y => y.matricula === m) && GMI.pode(x, "app")) G.push({ matricula: m, nome: x.nome }); });
      G.forEach(x => { const u2 = porMat[x.matricula]; x.uid = u2 ? u2.uid : null; });
      G.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    }
    function chip(f) { const s = ST[f.status] || [f.status, "#999"]; return `<span style="font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;background:${s[1]}22;color:${s[1]}">${esc(s[0])}</span>`; }
    function card(f) {
      const L2 = f.lancado || {}, ac = [];
      if (f.atestado && ver) ac.push(`<button class="sm" data-fver="${f.id}">Ver atestado</button>`);
      if (decide && f.status === "lancado" && f.atestado) ac.push(`<button class="sm ${f.pericia ? "" : "ok"}" data-fper="${f.id}">${f.pericia ? "Reenviar à perícia" : "📧 Enviar à perícia médica"}</button>`);
      if (lanca && aberta(f)) { if (f.atestado && decide) ac.push(`<button class="sm ok" data-fconf="${f.id}">Conferir e lançar</button>`); ac.push(`<label class="sm" style="display:inline-flex;align-items:center;padding:6px 10px;border:1px solid var(--line);border-radius:8px;cursor:pointer;font-size:12.5px">📎 ${f.atestado ? "Trocar" : "Anexar"} atestado<input type="file" accept="application/pdf,.pdf,image/*" data-fanx="${f.id}" style="display:none"></label>`); }
      if (decide && ["semJust", "aguardando"].includes(f.status) && Date.now() > f.prazo) ac.push(`<button class="sm no" data-fficha="${f.id}">Lançar falta na ficha</button>`);
      if (ver && f.status === "recebido" && f.atestado) ac.push(`<button class="sm no" data-fdev="${f.id}" title="O arquivo não é um atestado, é de outro dia ou está ilegível: o guarda recebe aviso para enviar de novo (o prazo das 48 h não muda)">↩ Devolver para reenvio</button>`);
      if (decide && aberta(f)) ac.push(`<button class="sm" data-fjus="${f.id}">Justificar sem atestado</button>`);
      if (!decide && aberta(f) && (lanca || ver)) ac.push(`<span class="mut" style="font-size:12px;align-self:center">Conferir, lançar, justificar ou lançar falta na ficha: com o Diretor Administrativo.</span>`);
      if (podeReg && f.status === "aguardando" && (f.registradoUid === ME.uid || ver)) ac.push(`<button class="sm" data-fcan="${f.id}">Cancelar registro</button>`);
      const info = (["aguardando", "semJust"].includes(f.status) && f.devolvido ? `<span style="color:#fb923c">Arquivo devolvido por ${esc(f.devolvido.por || "")} em ${esc(dh(f.devolvido.em))}: ${esc(f.devolvido.motivo || "")}</span><br>` : "") + (f.status === "aguardando" ? `Prazo do atestado: <b>${esc(dh(f.prazo))}</b>${Date.now() < f.prazo ? ` (faltam ${falta(f.prazo)})` : ""}${f.uid ? "" : ` · <span style="color:#fb923c">este GM não tem o app: o atestado vem pelo Diretor Administrativo</span>`}`
        : f.status === "recebido" ? `Atestado enviado por ${esc(f.atestado.por || "")} em ${esc(dh(f.atestado.em))}${f.atestado.em > f.prazo ? ` <span style="color:#fb923c">(depois das 48 h)</span>` : ""}${f.atestado.conferido ? ` · <span style="color:#22c55e">o guarda conferiu o arquivo antes de enviar</span>` : ""}`
        : f.status === "semJust" ? `Prazo encerrado em ${esc(dh(f.prazo))} sem atestado.`
        : f.status === "lancado" ? `${esc(L2.tipo === "comparecimento" ? "Declaração de comparecimento" : "Licença médica / atestado")}${L2.dias ? ` de ${L2.dias} dia(s)` : ""}${L2.inicio ? `, ${esc(dBr(L2.inicio))} a ${esc(dBr(L2.fim))}` : ""}. Lançado por ${esc(f.decididoPor || "")} em ${esc(dh(f.decididoEm))}.`
        + (f.status === "lancado" ? (f.pericia ? ` <span style="color:#22c55e">✓ Enviado à perícia em ${esc(dh(f.pericia.em))} por ${esc(f.pericia.por || "")}.</span>` : (f.atestado ? ` <span style="color:#fb923c">Falta enviar à perícia médica.</span>` : "")) : "")
        : f.status === "faltaFicha" ? `Lançada na ficha funcional por ${esc(f.decididoPor || "")} em ${esc(dh(f.decididoEm))}.`
        : f.status === "justificada" ? `${esc(f.justificativa || "")} · ${esc(f.decididoPor || "")}, ${esc(dh(f.decididoEm))}`
        : f.status === "cancelada" ? `Cancelada por ${esc(f.canceladaPor || "")}${f.motivo ? ": " + esc(f.motivo) : ""}` : "");
      return `<div class="card" style="padding:12px;margin:0 0 10px;${f.status === "cancelada" ? "opacity:.6" : ""}">
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start">
          <div style="min-width:96px"><b style="font-size:16px">${esc(dBr(f.data))}</b><div class="mut" style="font-size:12px">dia da falta</div></div>
          <div style="flex:1;min-width:240px"><b>${esc(f.nome)}</b> <span class="mut" style="font-size:12.5px">${esc(f.matricula)}</span> ${chip(f)}
            <div style="font-size:13px;margin-top:4px">${info}</div>
            ${f.obs ? `<div class="mut" style="font-size:12.5px">Obs. da Supervisão: ${esc(f.obs)}</div>` : ""}
            <div class="mut" style="font-size:12px;margin-top:2px">Registrada por ${esc(f.registradoPor || "")} em ${esc(dh(f.registradoEm))}</div>
            ${ac.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${ac.join("")}</div>` : ""}<div data-fout="${f.id}" style="font-size:12.5px;margin-top:4px"></div></div></div></div>`;
    }
    function render() {
      const V = filtro === "abertas" ? F.filter(aberta) : F.filter(f => !aberta(f));
      el.innerHTML = `<h2>Faltas e atestados</h2>
        <p class="mut" style="margin-top:0">${podeReg ? "A Supervisão registra o GM que não compareceu ao serviço. " : ""}O GM recebe um aviso e tem <b>48 h</b> para mandar o atestado pelo app. O Diretor Administrativo recebe os avisos, confere o atestado (o sistema lê dias, CID, início, médico e CRM) e lança o afastamento, que aparece na ficha funcional.${ver ? "" : " O atestado e o CID só são vistos pelo Diretor Administrativo, o Comandante e o Adm."}</p>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin:8px 0 12px">${podeReg ? `<button class="ok" id="flN" style="width:auto">+ Registrar falta ao serviço</button>` : ""}
          <button id="flA" style="width:auto;${filtro === "abertas" ? "outline:2px solid var(--gold,#F2C200)" : ""}">Em aberto (${F.filter(aberta).length})</button>
          <button id="flE" style="width:auto;${filtro === "enc" ? "outline:2px solid var(--gold,#F2C200)" : ""}">Encerradas (120 dias)</button></div>
        ${V.length ? V.map(card).join("") : `<p class="mut">${filtro === "abertas" ? "Nenhuma falta em aberto." : "Nada nos últimos 120 dias."}</p>`}`;
      const q = s => el.querySelector(s);
      if (q("#flN")) q("#flN").onclick = async () => { form = { data: iso(new Date(Date.now() - 6 * 36e5)), sel: null, busca: "", obs: "" }; renderForm(); await guardas(); if (form) renderForm(); };
      q("#flA").onclick = () => { filtro = "abertas"; render(); }; q("#flE").onclick = () => { filtro = "enc"; render(); };
      el.querySelectorAll("[data-fver]").forEach(b => b.onclick = async () => { const f = F.find(x => x.id === b.dataset.fver); b.disabled = true; b.textContent = "Baixando…";
        try { const url = URL.createObjectURL(await blobDe(db, f)); window.open(url, "_blank", "noopener"); b.textContent = "Ver atestado"; } catch (e) { b.textContent = "Não abriu"; } b.disabled = false; });
      el.querySelectorAll("[data-fanx]").forEach(inp => inp.onchange = async () => { const id = inp.dataset.fanx, o = el.querySelector(`[data-fout="${id}"]`), f = F.find(x => x.id === id); if (!inp.files[0]) return; o.textContent = "Enviando…";
        try { const a = await envia(db, id, inp.files[0], { nome: ME.nome, uid: ME.uid }); await db.collection("faltas").doc(id).update({ status: "recebido", atestado: a, decididoPor: ME.nome || "", decididoUid: ME.uid, decididoEm: Date.now() }); f.atestado = a; abrirConf(f); }
        catch (e) { o.style.color = "#f87171"; o.textContent = "Não enviou: " + (e.code || e.message); } });
      el.querySelectorAll("[data-fconf]").forEach(b => b.onclick = () => abrirConf(F.find(x => x.id === b.dataset.fconf)));
      el.querySelectorAll("[data-fper]").forEach(b => b.onclick = () => enviarPericia(F.find(x => x.id === b.dataset.fper), b));
      el.querySelectorAll("[data-fcan]").forEach(b => b.onclick = async () => { const m = prompt("Cancelar o registro desta falta? Motivo (ex.: registrado por engano, o GM estava de folga):", ""); if (m == null) return;
        try { await db.collection("faltas").doc(b.dataset.fcan).update({ status: "cancelada", canceladaPor: ME.nome || "", canceladaUid: ME.uid, canceladaEm: Date.now(), motivo: String(m).trim().slice(0, 200) }); } catch (e) { alert("Não foi possível: " + (e.code || e.message)); } });
      el.querySelectorAll("[data-fdev]").forEach(b => b.onclick = async () => { const f = F.find(x => x.id === b.dataset.fdev); if (!f) return;
        const m = prompt(`Devolver o arquivo para ${f.nome} enviar de novo. Motivo (aparece para o guarda; não escreva nada sobre doença):`, "O arquivo enviado não é um atestado. Envie o atestado médico, inteiro e legível."); if (m == null || !m.trim()) return;
        b.disabled = true;
        try { const agora = Date.now(); await db.collection("faltas").doc(f.id).update({ status: Date.now() < f.prazo ? "aguardando" : "semJust", atestado: null,
            devolvido: { motivo: m.trim().slice(0, 200), por: ME.nome || "", uid: (firebase.auth().currentUser || {}).uid || ME.uid, em: agora, v: (f.atestado || {}).v || "" } }); }
        catch (e) { b.disabled = false; alert("Não foi possível: " + (e.code || e.message)); } });
      el.querySelectorAll("[data-fjus]").forEach(b => b.onclick = async () => { const m = prompt("Justificar a falta sem atestado. Motivo (ex.: troca de plantão não lançada, convocação, luto):", ""); if (m == null || m.trim().length < 3) return;
        try { await db.collection("faltas").doc(b.dataset.fjus).update({ status: "justificada", justificativa: m.trim().slice(0, 300), decididoPor: ME.nome || "", decididoUid: ME.uid, decididoEm: Date.now() }); } catch (e) { alert("Não foi possível: " + (e.code || e.message)); } });
      el.querySelectorAll("[data-fficha]").forEach(b => b.onclick = async () => { const f = F.find(x => x.id === b.dataset.fficha);
        if (!confirm(`Lançar na ficha funcional de ${f.nome} a falta ao serviço de ${dBr(f.data)}, sem justificativa?`)) return; b.disabled = true;
        try { await db.collection("fichaFuncional").doc(f.matricula).collection("registros").add({ secao: "comportamento", data: f.data, titulo: "Falta ao serviço sem justificativa", numero: "", resultado: "", inicio: f.data, fim: "", carga: "",
            descricao: `Falta registrada pela Supervisão (${f.registradoPor || "—"}) em ${dh(f.registradoEm)}. Sem atestado no prazo de 48 h.${f.obs ? " Obs.: " + f.obs : ""}`.slice(0, 1500), criadoPor: ME.nome || "", criadoUid: ME.uid, criadoEm: Date.now(), retirado: false });
          await db.collection("faltas").doc(f.id).update({ status: "faltaFicha", decididoPor: ME.nome || "", decididoUid: ME.uid, decididoEm: Date.now() }); }
        catch (e) { b.disabled = false; alert("Não foi possível: " + (e.code || e.message)); } });
    }
    function renderForm() {
      const f = form, q = semAc(f.busca), L3 = G.filter(g => !q || semAc(g.nome).includes(q) || g.matricula.includes(q)).slice(0, 50), s = f.sel;
      el.innerHTML = `<h2>Registrar falta ao serviço</h2>
        <p class="mut" style="margin-top:0">O GM recebe um aviso no celular e tem 48 h, a partir de agora, para mandar o atestado. Não escreva aqui nada sobre doença: o atestado vai direto ao Diretor Administrativo.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;max-width:760px">
          <label>Dia do serviço<input type="date" id="ffD" value="${esc(f.data)}" max="${iso()}"></label>
          <label>Observação (opcional)<input id="ffO" maxlength="300" value="${esc(f.obs)}" placeholder="Ex.: não atendeu o telefone; avisou por mensagem"></label></div>
        <h3 style="margin:14px 0 6px">Guarda ${s ? `<span style="font-weight:400">· <b>${esc(s.nome)}</b> (${esc(s.matricula)})${s.uid ? "" : ' <span style="color:#fb923c">sem o app</span>'}</span>` : ""}</h3>
        <input id="ffB" placeholder="Buscar pelo nome ou matrícula" value="${esc(f.busca)}" style="max-width:420px">
        <div style="max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px;max-width:620px;margin-top:6px">${G.length ? L3.map(g => `<label style="display:flex;gap:8px;align-items:center;padding:4px 6px;cursor:pointer"><input type="radio" name="ffG" data-ffg="${esc(g.matricula)}" ${s && s.matricula === g.matricula ? "checked" : ""} style="width:auto"> ${esc(g.nome)} <span class="mut" style="font-size:12px">${esc(g.matricula)}</span></label>`).join("") || '<p class="mut">Ninguém com esse nome.</p>' : '<p class="mut">Carregando a lista…</p>'}</div>
        <div class="row" style="gap:8px;margin-top:14px"><button class="ok" id="ffS" style="width:auto">Registrar e avisar</button><button id="ffC" style="width:auto">Voltar</button><span id="ffE" style="align-self:center;color:#f87171"></span></div>`;
      const q2 = x => el.querySelector(x), le = () => { f.data = q2("#ffD").value; f.obs = q2("#ffO").value; };
      const bb = q2("#ffB"); bb.oninput = () => { le(); f.busca = bb.value; const p = bb.selectionStart; renderForm(); const n = q2("#ffB"); n.focus(); n.setSelectionRange(p, p); };
      el.querySelectorAll("[data-ffg]").forEach(r => r.onchange = () => { le(); f.sel = G.find(g => g.matricula === r.dataset.ffg); renderForm(); });
      q2("#ffC").onclick = () => { form = null; render(); };
      q2("#ffS").onclick = async () => { le(); const E = q2("#ffE");
        if (!f.sel) { E.textContent = "Escolha o guarda."; return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || f.data > iso()) { E.textContent = "Informe o dia do serviço (hoje ou antes)."; return; }
        if (F.some(x => x.matricula === f.sel.matricula && x.data === f.data && x.status !== "cancelada")) { E.textContent = "Já existe falta registrada para este guarda neste dia."; return; }
        const b = q2("#ffS"); b.disabled = true; b.textContent = "Gravando…";
        try { const agora = Date.now(); await db.collection("faltas").add({ data: f.data, matricula: f.sel.matricula, nome: f.sel.nome, uid: f.sel.uid || null, obs: f.obs.trim().slice(0, 300),
            registradoPor: ME.nome || "", registradoUid: ME.uid, registradoEm: agora, prazo: agora + H48, status: "aguardando", atestado: null });
          form = null; filtro = "abertas"; render(); }
        catch (e) { b.disabled = false; b.textContent = "Registrar e avisar"; E.textContent = "Não gravou: " + (e.code === "permission-denied" ? "sem permissão" : (e.code || e.message)); } };
    }
    /* 30/12/2026: envio à perícia médica (periciamedica@itajai.sc.gov.br) pelo e-mail da Guarda: baixa o atestado com nome padronizado e abre
       o e-mail já preenchido (destinatário, assunto e corpo com nome completo, matrícula, data e dias). Anexe o arquivo baixado e envie
       pela conta da Guarda Municipal. Fica registrado quem e quando. */
    const PERICIA = "periciamedica@itajai.sc.gov.br";
    async function enviarPericia(f, b) {
      const L = f.lancado || {}; b.disabled = true;
      try {
        const blob = await blobDe(db, f), ext = /pdf/.test(blob.type) ? "pdf" : "jpg", nomeArq = `Atestado - ${f.nome} - ${f.matricula}.${ext}`;
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nomeArq; document.body.appendChild(a); a.click(); a.remove();
        const assunto = `Atestado médico – ${f.nome} – matrícula ${f.matricula}`;
        const corpo = `Prezados,\n\nEncaminhamos, em anexo, o atestado médico do servidor abaixo, para os devidos registros:\n\nNome completo: ${f.nome}\nMatrícula: ${f.matricula}\nData do atestado (início do afastamento): ${dBr(L.inicio || f.data)}\nQuantidade de dias: ${L.tipo === "comparecimento" ? "declaração de comparecimento" : (L.dias || "—") + " dia(s)"}\nPeríodo: ${dBr(L.inicio || f.data)} a ${dBr(L.fim || L.inicio || f.data)}\n\nAtenciosamente,\n\nDiretoria Administrativa\nGuarda Municipal de Itajaí`;
        if (!confirm(`O atestado foi baixado como "${nomeArq}".\n\nAgora vai abrir o e-mail para ${PERICIA}, já preenchido. Anexe o arquivo baixado e envie pela conta da Guarda Municipal.\n\nContinuar?`)) { b.disabled = false; return; }
        await db.collection("faltas").doc(f.id).update({ pericia: { em: Date.now(), por: ME.nome || "", porUid: ME.uid, para: PERICIA }, decididoPor: f.decididoPor || ME.nome || "", decididoUid: ME.uid, decididoEm: f.decididoEm || Date.now() });
        const m = document.createElement("a"); m.href = `mailto:${PERICIA}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`; document.body.appendChild(m); m.click(); m.remove();
      } catch (e) { alert("Não foi possível: " + (e.code || e.message)); }
      b.disabled = false;
    }
    async function abrirConf(f) {
      conf = { f, r: null, msg: "Lendo o atestado…" }; renderConf();
      let r = {}; try { const sg = await db.collection("faltas").doc(f.id).collection("sigilo").doc("dados").get(); if (sg.exists && sg.data().v === f.atestado.v) r = { ...sg.data(), salvo: true }; } catch (_) { }
      if (!r.salvo) { try { const t = await textoDe(await blobDe(db, f), m => { conf.msg = m; renderConf(); }); r = ler(t); conf.msg = (r.dias || r.cid || r.horas) ? "Lido do atestado: confira cada campo antes de lançar." : "Não consegui ler os dados: preencha olhando o atestado."; }
        catch (e) { conf.msg = "Não deu para ler o atestado (" + (e.message || e) + "): preencha olhando o atestado."; } }
      else conf.msg = "Dados já conferidos antes.";
      if (!r.inicio || r.inicio < somaDias(f.data, -3) || r.inicio > somaDias(f.data, 3)) r.inicioLido = r.inicio, r.inicio = f.data;
      r.dias = r.dias || (r.horas ? 1 : ""); conf.r = r; renderConf();
    }
    function renderConf() {
      const { f, r, msg } = conf, fim = r && r.inicio && r.dias ? somaDias(r.inicio, (+r.dias || 1) - 1) : "";
      el.innerHTML = `<h2>Conferir atestado · ${esc(f.nome)}</h2>
        <p class="mut" style="margin-top:0">Falta de ${esc(dBr(f.data))}. Atestado enviado por ${esc(f.atestado.por || "")} em ${esc(dh(f.atestado.em))}. <button class="sm" id="fcV">Abrir o atestado</button></p>
        <p style="font-size:13px;color:${r ? "#22c55e" : "var(--muted)"}">${esc(msg || "")}</p>
        ${r ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;max-width:900px">
          <label>Tipo<select id="fcT"><option value="atestado"${r.tipo !== "comparecimento" ? " selected" : ""}>Atestado médico (dias)</option><option value="comparecimento"${r.tipo === "comparecimento" ? " selected" : ""}>Declaração de comparecimento (horas)</option></select></label>
          <label>Início do afastamento<input type="date" id="fcI" value="${esc(r.inicio || f.data)}"></label>
          <label>Dias<input type="number" id="fcD" min="1" max="365" value="${esc(r.dias || "")}"></label>
          <label>Término<input type="date" id="fcF" value="${esc(r.fim || fim)}"></label>
          <label>CID (só para o Dir. Adm, Comandante e Adm)<input id="fcC" maxlength="12" value="${esc(r.cid || "")}" placeholder="Ex.: J11 (se constar)"></label>
          <label>Médico<input id="fcM" maxlength="80" value="${esc(r.medico || "")}"></label>
          <label>CRM<input id="fcR" maxlength="20" value="${esc(r.crm || "")}"></label>
          <label>Observação<input id="fcO" maxlength="200" value="${esc(r.obs || "")}"></label></div>
          ${r.inicioLido ? `<p class="mut" style="font-size:12.5px">A data lida no atestado (${esc(dBr(r.inicioLido))}) está longe do dia da falta: usei o dia da falta. Confira.</p>` : ""}
          <p class="mut" style="font-size:12.5px">Ao lançar: o afastamento (licença médica / atestado) entra em Guardas e afastamentos e na ficha funcional, sem o CID. O CID e o atestado ficam guardados só para o Diretor Administrativo, o Comandante e o Adm.</p>
          <div class="row" style="gap:8px;margin-top:10px"><button class="ok" id="fcS" style="width:auto">Lançar afastamento</button><button id="fcX" style="width:auto">Voltar</button><span id="fcE" style="align-self:center;color:#f87171"></span></div>` : `<button id="fcX" style="width:auto">Voltar</button>`}`;
      const q = s => el.querySelector(s);
      q("#fcX").onclick = () => { conf = null; render(); };
      q("#fcV").onclick = async () => { try { window.open(URL.createObjectURL(await blobDe(db, f)), "_blank", "noopener"); } catch (_) { } };
      if (!r) return;
      const recalc = () => { const i = q("#fcI").value, d = +q("#fcD").value; if (i && d > 0) q("#fcF").value = somaDias(i, d - 1); };
      q("#fcI").onchange = recalc; q("#fcD").oninput = recalc;
      q("#fcS").onclick = async () => {
        const E = q("#fcE"), d = { tipo: q("#fcT").value, inicio: q("#fcI").value, dias: +q("#fcD").value || 0, fim: q("#fcF").value, cid: q("#fcC").value.trim().toUpperCase(), medico: q("#fcM").value.trim(), crm: q("#fcR").value.trim(), obs: q("#fcO").value.trim() };
        if (!d.inicio || !d.fim || d.fim < d.inicio) { E.textContent = "Confira o início e o término."; return; }
        if (d.tipo === "atestado" && !(d.dias >= 1)) { E.textContent = "Informe os dias."; return; }
        const b = q("#fcS"); b.disabled = true; b.textContent = "Lançando…"; E.textContent = "";
        try {
          await db.collection("faltas").doc(f.id).collection("sigilo").doc("dados").set({ ...d, v: f.atestado.v, por: ME.nome || "", porUid: ME.uid, em: Date.now() });
          const af = await db.collection("afastamentos").add({ matricula: f.matricula, tipo: "licenca_medica", inicio: d.inicio, fim: d.fim,
            obs: (d.tipo === "comparecimento" ? "Declaração de comparecimento" : `Atestado médico de ${d.dias} dia(s)`) + ` (falta de ${dBr(f.data)})`, falta: f.id, criadoPor: ME.nome || "", criadoUid: ME.uid, criadoEm: Date.now() });
          await db.collection("faltas").doc(f.id).update({ status: "lancado", lancado: { tipo: d.tipo, dias: d.dias, inicio: d.inicio, fim: d.fim, afId: af.id }, decididoPor: ME.nome || "", decididoUid: ME.uid, decididoEm: Date.now() });
          conf = null; render();
        } catch (e) { b.disabled = false; b.textContent = "Lançar afastamento"; E.textContent = "Não gravou: " + (e.code === "permission-denied" ? "sem permissão (lançar é com o Diretor Administrativo)" : (e.code || e.message)); }
      };
    }
    pronto();
    return { recarregar() { if (!conf) { form = null; render(); } }, pendentes: pend };
  }

  window.GMI_FALTA = { ouvir, naHome, central, ler };
})();

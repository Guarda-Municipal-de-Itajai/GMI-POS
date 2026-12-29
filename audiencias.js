/* GMI – Audiências (jan/2027). Coordenação, Diretoria e Supervisão (e o Adm) cadastram as intimações dos guardas para audiências
   (Central › Pessoal › Audiências); o guarda recebe um aviso no celular, vê no app (Início › Audiências), abre o PDF da intimação
   e confirma a ciência. Quem cadastrou vê quem já confirmou. Véspera: aviso automático (função do Firebase).
   Firestore (só atrás do login; nada disto vai para o repositório):
     audiencias/{id}: { data:"AAAA-MM-DD", hora:"HH:MM", juizo, local, processo, papel, obs, uids:[uid], gms:[{uid,nome}],
                        ciencia:{uid: ms}, pdf:{nome, partes, tam}|null, criadoPor, criadoPorUid, criadoEm, cancelada, canceladaPor, canceladaEm, motivo }
     audiencias/{id}/partes/{000…}: { b64 } – o PDF em pedaços (o mesmo jeito dos Documentos). */
(function () {
  "use strict";
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PARTE = 700000, MAX_PDF = 6 * 1024 * 1024;
  const MES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
  const hojeIso = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dataBr = s => s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "";
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  function quando(a) {
    const h = hojeIso(); if (a.data === h) return "hoje";
    const am = new Date(); am.setDate(am.getDate() + 1); const ai = am.getFullYear() + "-" + String(am.getMonth() + 1).padStart(2, "0") + "-" + String(am.getDate()).padStart(2, "0");
    if (a.data === ai) return "amanhã";
    const d = Math.round((new Date(a.data + "T12:00") - new Date(h + "T12:00")) / 864e5); return d > 0 ? "em " + d + " dias" : "há " + (-d) + " dias";
  }
  const calendario = (a, forte) => `<div style="width:64px;flex:none;border-radius:12px;background:${forte ? "#001A67" : "#EEF1F7"};color:${forte ? "#fff" : "#001A67"};text-align:center;padding:8px 0;line-height:1.1">
    <div style="font-size:12px;font-weight:800;color:${forte ? "#F2C200" : "#001A67"}">${MES[+a.data.slice(5, 7) - 1] || ""}</div><div style="font-size:26px;font-weight:800">${esc(a.data.slice(8, 10))}</div><div style="font-size:13px;font-weight:700">${esc(a.hora || "")}</div></div>`;
  const futura = a => !a.cancelada && a.data >= hojeIso();

  /* PDF: lê as partes e devolve um Blob */
  async function pdfBlob(db, id) {
    const sn = await db.collection("audiencias").doc(id).collection("partes").get();
    const b64 = sn.docs.sort((x, y) => x.id.localeCompare(y.id)).map(x => x.data().b64 || "").join("");
    const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: "application/pdf" });
  }
  async function abrirPdf(db, a, btn) {
    const t0 = btn.textContent; btn.disabled = true; btn.textContent = "Baixando…";
    try {
      const url = URL.createObjectURL(await pdfBlob(db, a.id)), nome = (a.pdf && a.pdf.nome) || "intimacao.pdf";
      const h = document.createElement("span"); h.style.cssText = "display:flex;gap:6px;width:100%";
      h.innerHTML = `<a href="${url}" target="_blank" rel="noopener" style="flex:1"><button type="button" class="ok" style="width:100%">Ver intimação</button></a><a href="${url}" download="${esc(nome)}" style="flex:1"><button type="button" style="width:100%">Baixar</button></a>`;
      btn.replaceWith(h);
    } catch (e) { btn.disabled = false; btn.textContent = "Não abriu – tentar de novo"; setTimeout(() => { btn.textContent = t0; }, 4000); }
  }

  /* ---------------- App do guarda ---------------- */
  let L = [], off = null, ouvintes = [];
  function ouvir(db, uid, cb) {
    if (cb) ouvintes.push(cb);
    if (off || !db || !uid) { if (cb) cb(L); return; }
    off = db.collection("audiencias").where("uids", "array-contains", uid).onSnapshot(s => {
      L = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
      ouvintes.forEach(f => { try { f(L); } catch (_) { } });
    }, () => { });
  }
  /* para o Início: quantas pedem ciência e a próxima */
  function resumo(uid) {
    const F = L.filter(futura), sem = F.filter(a => !(a.ciencia || {})[uid]);
    return { pendentes: sem.length, proxima: sem[0] || F[0] || null, futuras: F.length };
  }
  function abrir(ctx) {
    const { db, U, toast } = ctx, uid = U.uid;
    let m = document.getElementById("mAud"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mAud"; document.body.appendChild(m); }
    let aba = "prox";
    const card = a => {
      const ok = (a.ciencia || {})[uid], fut = futura(a);
      return `<div class="card" style="padding:14px;margin:0 0 12px;${fut && !ok ? "border:2px solid #EA580C" : "border:1px solid var(--line)"}">
        ${a.cancelada ? `<div style="font-size:12px;font-weight:800;color:#b91c1c;letter-spacing:.04em;margin-bottom:6px">CANCELADA${a.motivo ? " · " + esc(a.motivo) : ""}</div>` : fut && !ok ? `<div style="display:flex;justify-content:space-between;margin-bottom:8px"><span style="font-size:12px;font-weight:800;letter-spacing:.04em;color:#C2410C">AGUARDANDO SUA CIÊNCIA</span><span class="mut" style="font-size:12px">${esc(quando(a))}</span></div>` : ""}
        <div style="display:flex;gap:14px;align-items:center">${calendario(a, fut && !ok)}
          <div style="flex:1;min-width:0"><div style="font-size:16px;font-weight:800">${esc(a.juizo || "Audiência")}</div>
          ${a.local ? `<div class="mut" style="font-size:13px">${esc(a.local)}</div>` : ""}${a.processo ? `<div class="mut" style="font-size:13px;word-break:break-all">Processo nº ${esc(a.processo)}</div>` : ""}
          ${ok ? `<div style="font-size:13px;font-weight:700;color:#15803D">✓ Ciência confirmada em ${esc(dh(ok))}</div>` : ""}</div></div>
        ${a.papel || a.obs ? `<div class="mut" style="font-size:13px;margin-top:8px">${esc([a.papel, a.obs].filter(Boolean).join(" · "))}</div>` : ""}
        ${a.pdf ? `<button type="button" data-apdf="${esc(a.id)}" style="width:100%;margin-top:10px">📄 Abrir intimação (PDF)</button>` : ""}
        ${fut && !ok ? `<button type="button" class="ok" data-acie="${esc(a.id)}" style="width:100%;margin-top:8px;min-height:52px;font-size:16px">Confirmar ciência</button>` : ""}
      </div>`;
    };
    const desenha = () => {
      const F = L.filter(a => futura(a) || (a.cancelada && a.data >= hojeIso())), P = L.filter(a => !F.includes(a)).reverse();
      const V = aba === "prox" ? F : P;
      m.innerHTML = `<div class="box" style="max-width:560px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Audiências</h2><button class="sec" id="audX" style="width:auto">Fechar</button></div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:var(--soft);border-radius:12px;padding:4px;margin:12px 0">
          <button type="button" data-aab="prox" style="min-height:40px;border-radius:9px;${aba === "prox" ? "background:var(--card);color:var(--navy);font-weight:800" : "background:transparent;color:var(--mut)"}">Próximas (${F.length})</button>
          <button type="button" data-aab="ant" style="min-height:40px;border-radius:9px;${aba === "ant" ? "background:var(--card);color:var(--navy);font-weight:800" : "background:transparent;color:var(--mut)"}">Anteriores</button></div>
        ${V.length ? V.map(card).join("") : `<p class="mut">${aba === "prox" ? "Nenhuma audiência marcada para você." : "Nenhuma audiência anterior."}</p>`}
        <p class="mut" style="font-size:12.5px;margin:4px 0 0">Você recebe um aviso no celular quando a audiência é cadastrada e na véspera. Quem cadastrou vê quem já confirmou. Dúvidas sobre a intimação: fale com a Supervisão.</p></div>`;
      m.querySelector("#audX").onclick = () => m.classList.remove("on");
      m.querySelectorAll("[data-aab]").forEach(b => b.onclick = () => { aba = b.dataset.aab; desenha(); });
      m.querySelectorAll("[data-apdf]").forEach(b => b.onclick = () => { const a = L.find(x => x.id === b.dataset.apdf); if (a) abrirPdf(db, a, b); });
      m.querySelectorAll("[data-acie]").forEach(b => b.onclick = async () => {
        b.disabled = true; b.textContent = "Confirmando…";
        try { await db.collection("audiencias").doc(b.dataset.acie).update({ ["ciencia." + uid]: Date.now() }); toast && toast("Ciência confirmada."); }
        catch (e) { b.disabled = false; b.textContent = "Confirmar ciência"; alert("Não foi possível confirmar: " + (e.code === "unavailable" ? "sem internet. Tente de novo quando a conexão voltar." : (e.code || e.message))); }
      });
    };
    ouvir(db, uid, () => { if (m.classList.contains("on")) desenha(); });
    desenha(); m.classList.add("on");
  }

  /* ---------------- Central: cadastro e acompanhamento ---------------- */
  /* Leitura da intimação em PDF (29/12/2026): ofício do eproc/TJSC. Lê no próprio computador (pdf.js do site) e preenche o
     formulário: processo, vara, data e hora, local, guardas destinatários (pelo nome, entre os usuários do app) e a observação
     com o ID e a senha da videoconferência, quando houver. Quem cadastra confere antes de salvar. */
  const PDFJS = new URL("lib/pdfjs/pdf.min.mjs", location.href).href, PDFJS_W = new URL("lib/pdfjs/pdf.worker.min.mjs", location.href).href;
  let pdfjsP = null;
  const pdfjs = () => pdfjsP || (pdfjsP = import(PDFJS).then(m => { m.GlobalWorkerOptions.workerSrc = PDFJS_W; return m; }));
  async function textoPdf(arq) { const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await arq.arrayBuffer()), isEvalSupported: false }).promise; let t = "";
    for (let p = 1; p <= Math.min(doc.numPages, 6); p++) { const tc = await (await doc.getPage(p)).getTextContent(); for (const it of tc.items) t += it.str + (it.hasEOL ? "\n" : " "); t += "\n"; } return t; }
  function lerIntimacao(txt) {
    const T = String(txt || "").replace(/[ \t]+/g, " "), U = T.replace(/\s+/g, " "), r = {};
    let m = U.match(/(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})/); if (m) r.processo = m[1];
    m = U.match(/Juiz\(?a?\)? de Direito d[ao]s?\s+(.+?),\s/i) || U.match(/(\d+[ªº]?\s*Vara [^,]+?(?:da Comarca de [A-Za-zÀ-ÿ ]+?))(?=\s+Rua|\s+Av|\s+-|,|$)/i); if (m) r.juizo = m[1].trim();
    m = U.match(/DATA E HORA DA AUDI[ÊE]NCIA:?\s*(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/i) || U.match(/audi[êe]ncia[^.]{0,80}?(\d{2})\/(\d{2})\/(\d{4})[^.]{0,20}?(\d{2})[:h](\d{2})/i);
    if (m) { r.data = `${m[3]}-${m[2]}-${m[1]}`; r.hora = `${m[4]}:${m[5]}`; }
    m = U.match(/LOCAL:\s*(.+?)(?:\.\s*WhatsApp|\s+OBSERVA[ÇC][ÃA]O|\s+Fica autorizada|$)/i); if (m) r.local = m[1].replace(/\s*-\s*SC,?\s*\d{5}-?\s*\d{3}/, "").trim().slice(0, 160);
    m = U.match(/DESTINAT[ÁA]RIOS?:\s*(.+?)\s+DATA E HORA/i); if (m) r.nomes = m[1].split(/\s*,\s*|\s+e\s+/i).map(x => x.trim()).filter(x => x.length > 4);
    const id = U.match(/\bID:\s*([\d ]{6,30}?)\s+SENHA:\s*(\S+)/i), video = /videoconfer[êe]ncia/i.test(U);
    if (video) r.obs = "Videoconferência autorizada" + (id ? ` (Teams: ID ${id[1].trim()}, senha ${id[2]})` : "") + "; link no PDF.";
    return r;
  }
  function central(cx) {
    const { db, ME, el } = cx; if (!el) return null;
    let A = [], USERS = [], ver = "prox", form = null, offC = null, sel = new Set(), busca = "";
    const pronto = () => {
      if (!offC) offC = db.collection("audiencias").where("data", ">=", (() => { const d = new Date(); d.setDate(d.getDate() - 60); return d.toISOString().slice(0, 10); })())
        .onSnapshot(s => { A = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)); if (!form) render(); }, e => { el.innerHTML = `<p class="mut">Não foi possível carregar: ${esc(e.code || e.message)}</p>`; });
      if (!USERS.length) db.collection("users").get().then(s => { USERS = s.docs.map(d => ({ uid: d.id, ...d.data() })).filter(u => GMI.pode(u, "app") && u.nome).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")); if (form) renderForm(); }).catch(() => { });
    };
    function linhaGM(a, g) {
      const ok = (a.ciencia || {})[g.uid];
      return `<span style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;padding:3px 8px;border-radius:999px;margin:2px;background:${ok ? "rgba(34,197,94,.15)" : "rgba(234,88,12,.15)"}">${ok ? "✓" : "…"} ${esc(g.nome)}${ok ? ` <span class="mut" style="font-size:11px">${esc(dh(ok))}</span>` : ""}</span>`;
    }
    function render() {
      const F = A.filter(a => a.data >= hojeIso()), P = A.filter(a => a.data < hojeIso()).reverse(), V = ver === "prox" ? F : P;
      const pend = F.filter(a => !a.cancelada).reduce((n, a) => n + (a.gms || []).filter(g => !(a.ciencia || {})[g.uid]).length, 0);
      el.innerHTML = `<h2>Audiências</h2>
        <p class="mut" style="margin-top:0">Cadastre a intimação do guarda: ele recebe um aviso no celular, abre o PDF no app e confirma a ciência. Na véspera ele recebe outro aviso.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin:8px 0 12px"><button class="ok" id="auN" style="width:auto">+ Nova audiência</button>
          <button id="auV1" style="width:auto;${ver === "prox" ? "outline:2px solid var(--gold,#F2C200)" : ""}">Próximas (${F.length})</button><button id="auV2" style="width:auto;${ver === "ant" ? "outline:2px solid var(--gold,#F2C200)" : ""}">Últimos 60 dias</button>
          ${pend ? `<span style="align-self:center;font-weight:700;color:#fb923c">${pend} ciência(s) pendente(s)</span>` : ""}</div>
        ${V.length ? V.map(a => `<div class="card" style="padding:12px;margin:0 0 10px;${a.cancelada ? "opacity:.6" : ""}">
          <div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap">
            <div style="min-width:92px"><b style="font-size:16px">${esc(dataBr(a.data))}</b><div>${esc(a.hora || "")}</div><div class="mut" style="font-size:12px">${esc(quando(a))}</div></div>
            <div style="flex:1;min-width:220px"><b>${esc(a.juizo || "Audiência")}</b>${a.cancelada ? ` <span style="color:#f87171;font-weight:800">CANCELADA</span>` : ""}
              <div class="mut" style="font-size:13px">${esc([a.local, a.processo ? "Processo " + a.processo : "", a.papel].filter(Boolean).join(" · "))}</div>
              ${a.obs ? `<div class="mut" style="font-size:13px">${esc(a.obs)}</div>` : ""}
              <div style="margin-top:6px">${(a.gms || []).map(g => linhaGM(a, g)).join("")}</div>
              <div class="mut" style="font-size:12px;margin-top:4px">Cadastrada por ${esc(a.criadoPor || "")} em ${esc(dh(a.criadoEm))}${a.cancelada ? ` · cancelada por ${esc(a.canceladaPor || "")}${a.motivo ? " (" + esc(a.motivo) + ")" : ""}` : ""}</div></div>
            <div style="display:flex;flex-direction:column;gap:6px">${a.pdf ? `<button data-cpdf="${esc(a.id)}" style="width:auto">PDF</button>` : ""}${!a.cancelada && a.data >= hojeIso() ? `<button data-ccan="${esc(a.id)}" style="width:auto">Cancelar</button>` : ""}</div>
          </div></div>`).join("") : `<p class="mut">${ver === "prox" ? "Nenhuma audiência marcada." : "Nenhuma audiência nos últimos 60 dias."}</p>`}`;
      el.querySelector("#auN").onclick = () => { form = { data: "", hora: "", juizo: "", local: "", processo: "", papel: "Testemunha", obs: "", arq: null }; sel = new Set(); busca = ""; renderForm(); };
      el.querySelector("#auV1").onclick = () => { ver = "prox"; render(); };
      el.querySelector("#auV2").onclick = () => { ver = "ant"; render(); };
      el.querySelectorAll("[data-cpdf]").forEach(b => b.onclick = () => { const a = A.find(x => x.id === b.dataset.cpdf); if (a) abrirPdf(db, a, b); });
      el.querySelectorAll("[data-ccan]").forEach(b => b.onclick = async () => {
        const motivo = prompt("Cancelar esta audiência? Os guardas recebem um aviso. Motivo (ex.: redesignada para outra data):", ""); if (motivo == null) return;
        b.disabled = true;
        try { await db.collection("audiencias").doc(b.dataset.ccan).update({ cancelada: true, canceladaPor: ME.nome || "", canceladaPorUid: firebase.auth().currentUser.uid, canceladaEm: Date.now(), motivo: String(motivo).trim().slice(0, 200) }); }
        catch (e) { b.disabled = false; alert("Não foi possível: " + (e.code || e.message)); }
      });
    }
    function renderForm() {
      const f = form, q = semAc(busca).toLowerCase();
      const lista = USERS.filter(u => !q || semAc(u.nome).toLowerCase().includes(q) || String(u.matricula || "").includes(q)).slice(0, 60);
      el.innerHTML = `<h2>Nova audiência</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;max-width:900px">
          <label>Data<input type="date" id="afD" value="${esc(f.data)}" min="${hojeIso()}"></label>
          <label>Hora<input type="time" id="afH" value="${esc(f.hora)}"></label>
          <label>Juízo / vara<input id="afJ" value="${esc(f.juizo)}" placeholder="Ex.: 1ª Vara Criminal"></label>
          <label>Local<input id="afL" value="${esc(f.local)}" placeholder="Ex.: Fórum de Itajaí, sala 3, ou videoconferência"></label>
          <label>Nº do processo<input id="afP" value="${esc(f.processo)}" inputmode="numeric"></label>
          <label>Participação<select id="afT">${["Testemunha", "Condutor da ocorrência", "Vítima", "Informante", "Outra"].map(t => `<option ${t === f.papel ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        </div>
        <label style="display:block;max-width:900px;margin-top:10px">Observação (opcional)<input id="afO" value="${esc(f.obs)}" placeholder="Ex.: comparecer fardado; levar documento"></label>
        <label style="display:block;max-width:900px;margin-top:10px">Intimação em PDF (opcional, até 6 MB). <b>Anexe primeiro:</b> o sistema lê o ofício e preenche os campos e os guardas sozinho.<input type="file" id="afA" accept="application/pdf,.pdf"></label>
        <div class="mut" id="afAM" style="font-size:13px">${f.arq ? "Arquivo: " + esc(f.arq.name) + " (" + Math.round(f.arq.size / 1024) + " KB)" : ""}</div>
        <h3 style="margin:14px 0 6px">Guarda(s) intimado(s) <span class="mut" style="font-size:13px">${sel.size} selecionado(s)</span></h3>
        <input id="afB" placeholder="Buscar pelo nome ou matrícula" value="${esc(busca)}" style="max-width:420px">
        <div style="margin:6px 0">${[...sel].map(uid => { const u = USERS.find(x => x.uid === uid); return u ? `<button type="button" data-afrm="${esc(uid)}" style="width:auto;margin:2px;padding:4px 10px;border-radius:999px">✕ ${esc(u.nome)}</button>` : ""; }).join("")}</div>
        <div style="max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px;max-width:620px">${USERS.length ? lista.map(u => `<label style="display:flex;gap:8px;align-items:center;padding:4px 6px;cursor:pointer"><input type="checkbox" data-afu="${esc(u.uid)}" ${sel.has(u.uid) ? "checked" : ""} style="width:auto"> ${esc(u.nome)}${u.matricula ? ` <span class="mut" style="font-size:12px">${esc(u.matricula)}</span>` : ""}</label>`).join("") || '<p class="mut">Ninguém com esse nome.</p>' : '<p class="mut">Carregando a lista…</p>'}</div>
        <div class="row" style="gap:8px;margin-top:14px"><button class="ok" id="afS" style="width:auto">Cadastrar e avisar</button><button id="afC" style="width:auto">Voltar</button><span id="afE" style="align-self:center;color:#f87171"></span></div>`;
      const lê = () => { f.data = el.querySelector("#afD").value; f.hora = el.querySelector("#afH").value; f.juizo = el.querySelector("#afJ").value; f.local = el.querySelector("#afL").value; f.processo = el.querySelector("#afP").value; f.papel = el.querySelector("#afT").value; f.obs = el.querySelector("#afO").value; };
      el.querySelector("#afA").onchange = e => { lê(); const a = e.target.files[0]; if (a && a.size > MAX_PDF) { alert("O PDF passa de 6 MB. Reduza o arquivo (ou digitalize em qualidade menor) e tente de novo."); e.target.value = ""; return; } f.arq = a || null; el.querySelector("#afAM").textContent = a ? "Arquivo: " + a.name + " (" + Math.round(a.size / 1024) + " KB) – lendo…" : "";
        if (a) preencherDoPdf(a); };
      const bb = el.querySelector("#afB"); bb.oninput = () => { lê(); busca = bb.value; const p = bb.selectionStart; renderForm(); const n = el.querySelector("#afB"); n.focus(); n.setSelectionRange(p, p); };
      el.querySelectorAll("[data-afu]").forEach(c => c.onchange = () => { lê(); if (c.checked) sel.add(c.dataset.afu); else sel.delete(c.dataset.afu); renderForm(); });
      el.querySelectorAll("[data-afrm]").forEach(c => c.onclick = () => { lê(); sel.delete(c.dataset.afrm); renderForm(); });
      el.querySelector("#afC").onclick = () => { form = null; render(); };
      async function preencherDoPdf(a) {
        let r; try { r = lerIntimacao(await textoPdf(a)); } catch (e) { el.querySelector("#afAM").textContent = "Arquivo: " + a.name + " (não deu para ler o texto; preencha à mão)"; return; }
        const lidos = [], fora = [];
        if (r.data && r.data >= hojeIso()) { f.data = r.data; lidos.push("data"); } if (r.hora) { f.hora = r.hora; lidos.push("hora"); }
        if (r.juizo) { f.juizo = r.juizo; lidos.push("vara"); } if (r.local) { f.local = r.local; lidos.push("local"); } if (r.processo) { f.processo = r.processo; lidos.push("processo"); }
        if (r.obs && !f.obs) { f.obs = r.obs; lidos.push("videoconferência"); }
        (r.nomes || []).forEach(n => { const k = semAc(n).toLowerCase().trim(), u = USERS.find(x => semAc(x.nome).toLowerCase().trim() === k) || USERS.find(x => { const a1 = semAc(x.nome).toLowerCase().split(/\s+/), b1 = k.split(/\s+/); return a1[0] === b1[0] && a1[a1.length - 1] === b1[b1.length - 1]; });
          if (u) sel.add(u.uid); else fora.push(n); });
        const nG = (r.nomes || []).length - fora.length; if (nG) lidos.push(nG + " guarda(s)");
        renderForm();
        el.querySelector("#afAM").innerHTML = `Arquivo: ${esc(a.name)} (${Math.round(a.size / 1024)} KB). ${lidos.length ? `<b style="color:#22c55e">Preenchido pelo PDF: ${esc(lidos.join(", "))}.</b> Confira antes de cadastrar.` : "Não achei os dados no PDF; preencha à mão."}${fora.length ? `<br><span style="color:#fb923c">Não encontrado na lista de usuários: ${esc(fora.join(", "))}. Selecione abaixo, se for guarda.</span>` : ""}${r.data && r.data < hojeIso() ? `<br><span style="color:#fb923c">A data do PDF (${esc(dataBr(r.data))}) já passou.</span>` : ""}`;
        avisoRep();
      }
      /* o fórum às vezes manda a mesma intimação várias vezes: mesmo processo, dia e hora (não cancelada) = repetida */
      const soDig = x => String(x || "").replace(/\D/g, "");
      const repetidas = () => !soDig(f.processo) ? [] : A.filter(a => !a.cancelada && a.data === f.data && a.hora === f.hora && soDig(a.processo) === soDig(f.processo));
      const avisoRep = () => { const R = repetidas(), E = el.querySelector("#afE"); if (!R.length || !E) return;
        const ja = new Set(R.flatMap(a => a.uids || [])), novos = [...sel].filter(u => !ja.has(u));
        E.innerHTML = `<b style="color:#f59e0b">Esta audiência já está cadastrada</b> (mesmo processo, dia e hora) para ${esc(R.flatMap(a => (a.gms || []).map(g => g.nome)).join(", ") || "outros guardas")}. `
          + (sel.size && !novos.length ? "Os guardas marcados já foram avisados: não precisa cadastrar de novo." : novos.length ? "Ao cadastrar, só os guardas que ainda não estão nela serão incluídos." : ""); };
      el.querySelector("#afS").onclick = async () => {
        lê(); const E = el.querySelector("#afE"), b = el.querySelector("#afS");
        { const R = repetidas(); if (R.length) { const ja = new Set(R.flatMap(a => a.uids || [])), novos = [...sel].filter(u => !ja.has(u));
          if (sel.size && !novos.length) { avisoRep(); return; }
          if (novos.length < sel.size) { if (!confirm("Esta audiência já está cadastrada para parte dos guardas marcados. Cadastrar só para os que ainda não foram avisados?")) return; sel = new Set(novos); } } }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || f.data < hojeIso()) { E.textContent = "Informe a data (hoje ou depois)."; return; }
        if (!/^\d{2}:\d{2}$/.test(f.hora)) { E.textContent = "Informe a hora."; return; }
        if (f.juizo.trim().length < 3) { E.textContent = "Informe o juízo ou a vara."; return; }
        if (!sel.size) { E.textContent = "Selecione pelo menos um guarda."; return; }
        b.disabled = true; b.textContent = "Gravando…"; E.textContent = "";
        try {
          let b64 = "";
          if (f.arq) b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(f.arq); });
          const partes = b64 ? Math.ceil(b64.length / PARTE) : 0, ref = db.collection("audiencias").doc(), gms = [...sel].map(uid => ({ uid, nome: (USERS.find(u => u.uid === uid) || {}).nome || "" }));
          /* primeiro as partes do PDF (só quem cadastra grava), depois o documento: o aviso ao guarda sai já com o PDF pronto */
          for (let i = 0; i < partes; i++) await ref.collection("partes").doc(String(i).padStart(3, "0")).set({ b64: b64.slice(i * PARTE, (i + 1) * PARTE) });
          await ref.set({ data: f.data, hora: f.hora, juizo: f.juizo.trim().slice(0, 120), local: f.local.trim().slice(0, 160), processo: f.processo.trim().slice(0, 40), papel: f.papel, obs: f.obs.trim().slice(0, 300),
            uids: gms.map(g => g.uid), gms, ciencia: {}, pdf: partes ? { nome: f.arq.name.slice(0, 120), partes, tam: f.arq.size } : null,
            criadoPor: ME.nome || "", criadoPorUid: firebase.auth().currentUser.uid, criadoEm: Date.now(), cancelada: false });
          form = null; ver = "prox"; render();
        } catch (e) { b.disabled = false; b.textContent = "Cadastrar e avisar"; E.textContent = "Não gravou: " + (e.code === "permission-denied" ? "sem permissão" : (e.code || e.message)); }
      };
    }
    pronto();
    return { recarregar() { form = null; render(); } };
  }

  window.GMI_AUD = { abrir, ouvir, resumo, central, futura };
})();

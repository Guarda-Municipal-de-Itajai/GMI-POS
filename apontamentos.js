/* Apontamentos da Supervisão (01/01/2027): o filtro antes da Corregedoria, no lugar da planilha "Turnos e apontamentos disciplinares".
   Degraus: orientação registrada (com quem conversou) → reincidência à vista → Comunicação Disciplinar numerada → encaminhada à Corregedoria.
   Central (aba "Apontamentos", Supervisão e Comando): registram e veem a Supervisão, o Diretor Operacional, o Comandante, o Adm e os
   diretores (GMI.pode(ME,"apontamentos")). O guarda vê os próprios apontamentos e elogios no app (Eu › Apontamentos e elogios) e dá ciência,
   com manifestação opcional. Registro não se apaga: "Retirar (erro)".
   Coleções (só no Firestore): apontamentos/{id}  { uid, nome, data, hora, tipo, fato, orientacao, conversou, grupo, ciencia, manifestacao, retirado, comId, criadoPor, criadoPorUid, criadoEm }
                               comDisciplinar/{AAAA-NNN} { numero, ano, data, gms[{uid,nome}], uids[], motivo, relato, apontamentos[], status, ciencia{}, ... } */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^gm\s+/, "").trim();
  const dBr = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const menos = dias => { const d = new Date(Date.now() - dias * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const TIPOS = {
    po: "POs e rondas não feitos ou não informados", horario: "Horário de alimentação / permanência na base", radio: "Comunicação via rádio",
    gps: "Localização (GPS) desligada", arm: "Armamento e equipamentos", unif: "Uniforme e apresentação", ordem: "Descumprimento de ordem ou rotina",
    conduta: "Conduta e relacionamento", vtr: "Viatura (cuidado, limpeza, diário de bordo)", pont: "Pontualidade, briefing e instrução", outro: "Outro",
    elogio: "Elogio"
  };
  const COR = t => t === "elogio" ? "#22c55e" : ({ po: "#f59e0b", horario: "#f97316", radio: "#38bdf8", gps: "#38bdf8", arm: "#ef4444", unif: "#a78bfa", ordem: "#ef4444", conduta: "#ef4444", vtr: "#94a3b8", pont: "#a78bfa" }[t] || "#94a3b8");
  const chip = t => `<span style="display:inline-block;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:${COR(t)}26;color:${COR(t)};white-space:nowrap">${esc(t === "elogio" ? "★ Elogio" : (TIPOS[t] || t).split(/ [\/(]| e /)[0])}</span>`;
  const STATUS = { aberta: "Aberta", encaminhada: "Encaminhada à Corregedoria", arquivada: "Arquivada" };
  const REINC = 3;   // no 3º apontamento do mesmo tipo em 12 meses, sugere a Comunicação Disciplinar
  const meuUid = () => (firebase.auth().currentUser || {}).uid || "";

  /* ==================== Central ==================== */
  let C = null, A = [], CD = [], USERS = [], ver = "lista", form = null, sel = new Set(), busca = "", fTipo = "", fPer = "365", fCie = "", fichaId = null, comForm = null, comVer = null, msg = "";
  const el = () => C && C.el;
  const nomeU = u => u ? (u.nomeGuerra ? (/^gm\s/i.test(u.nomeGuerra) ? u.nomeGuerra : "GM " + u.nomeGuerra) : u.nome || "") : "";
  const uPor = uid => USERS.find(u => u.uid === uid);
  const ativos = () => A.filter(a => !a.retirado);
  const doGM = (uid, dias) => ativos().filter(a => a.uid === uid && (!dias || a.data >= menos(dias))).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  function central(cx) {
    C = cx; if (!C.el) return null;
    C.db.collection("apontamentos").onSnapshot(s => { A = s.docs.map(d => ({ id: d.id, ...d.data() })); if (!emEdicao()) render(); }, e => { msg = "Não carregou: " + (e.code || e.message); render(); });
    C.db.collection("comDisciplinar").onSnapshot(s => { CD = s.docs.map(d => ({ id: d.id, ...d.data() })); if (!emEdicao()) render(); }, () => { });
    C.db.collection("users").get().then(s => { USERS = s.docs.map(d => ({ uid: d.id, ...d.data() })).filter(u => GMI.pode(u, "app") && u.nome).sort((a, b) => nomeU(a).localeCompare(nomeU(b), "pt-BR")); if (!emEdicao()) render(); else if (form) renderForm(); }).catch(() => { });
    render();
    return { novo, recarregar() { render(); } };
  }
  const emEdicao = () => !!(form || comForm);
  function render() {
    const E = el(); if (!E) return;
    if (form) return renderForm();
    if (comForm) return renderComForm();
    if (fichaId) return renderFicha();
    if (comVer) return renderCom();
    const pend = ativos().filter(a => !a.ciencia).length, abertas = CD.filter(c => c.status === "aberta").length;
    E.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap"><div><h2 style="margin:0">Apontamentos</h2>
      <p class="mut" style="margin:4px 0 0">Orientações registradas pela Supervisão antes de qualquer medida: o filtro antes da Corregedoria. O guarda vê os próprios registros no app e dá ciência.</p></div>
      <div class="acts" style="margin:0"><button class="pri" id="apN">+ Apontamento</button><button class="ok" id="apEl">★ Elogio</button><button id="apCom">+ Comunicação Disciplinar</button></div></div>
      <p style="margin:6px 0;color:${/^Não/.test(msg) ? "#f87171" : "#4ade80"}">${esc(msg)}</p>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:#ffffff0d;border-radius:12px;padding:4px;margin:8px 0;max-width:520px">
        <button data-apv="lista" style="border-radius:9px;${ver === "lista" ? "background:#ffffff1f;font-weight:800" : "background:transparent"}">Apontamentos (${ativos().length})</button>
        <button data-apv="com" style="border-radius:9px;${ver === "com" ? "background:#ffffff1f;font-weight:800" : "background:transparent"}">Comunicações disciplinares${abertas ? ` (${abertas} aberta${abertas > 1 ? "s" : ""})` : ""}</button></div>
      ${ver === "lista" ? lista(pend) : listaCom()}`;
    const $ = s => E.querySelector(s);
    $("#apN").onclick = () => novo({});
    $("#apEl").onclick = () => novo({ tipo: "elogio" });
    $("#apCom").onclick = () => novaCom([], []);
    E.querySelectorAll("[data-apv]").forEach(b => b.onclick = () => { ver = b.dataset.apv; render(); });
    if (ver === "lista") {
      const bb = $("#apB"); bb.oninput = () => { busca = bb.value; const p = bb.selectionStart; render(); const n = el().querySelector("#apB"); n.focus(); n.setSelectionRange(p, p); };
      $("#apT").onchange = e => { fTipo = e.target.value; render(); };
      $("#apP").onchange = e => { fPer = e.target.value; render(); };
      $("#apC").onchange = e => { fCie = e.target.value; render(); };
      $("#apImp").onclick = imprimirLista;
    }
    E.querySelectorAll("[data-apf]").forEach(b => b.onclick = () => { fichaId = b.dataset.apf; render(); });
    E.querySelectorAll("[data-cdv]").forEach(b => b.onclick = () => { comVer = b.dataset.cdv; render(); });
  }
  function filtrados() {
    const q = fold(busca);
    return ativos().filter(a => (!fTipo || a.tipo === fTipo || (fTipo === "neg" && a.tipo !== "elogio")) && (!fPer || a.data >= menos(+fPer)) && (!fCie || (fCie === "sem" ? !a.ciencia : !!a.ciencia)) && (!q || fold(a.nome).includes(q) || fold(a.fato).includes(q)))
      .sort((a, b) => String(b.data + (b.hora || "")).localeCompare(String(a.data + (a.hora || ""))) || (b.criadoEm || 0) - (a.criadoEm || 0));
  }
  function lista(pend) {
    const L = filtrados();
    /* quem está perto da Comunicação: 2 ou mais do mesmo tipo em 12 meses */
    const cont = {}; ativos().filter(a => a.tipo !== "elogio" && a.data >= menos(365) && !a.comId).forEach(a => { const k = a.uid + "|" + a.tipo; cont[k] = (cont[k] || 0) + 1; });
    const alerta = Object.entries(cont).filter(([, n]) => n >= REINC - 1).map(([k, n]) => { const [uid, t] = k.split("|"); return { uid, t, n, nome: (A.find(a => a.uid === uid) || {}).nome || "" }; }).sort((a, b) => b.n - a.n);
    return `${alerta.length ? `<div class="card" style="margin:0 0 10px;border-left:5px solid #f59e0b"><b>Reincidência (12 meses, sem Comunicação)</b><div style="margin-top:6px">${alerta.map(x => `<span style="display:inline-flex;gap:6px;align-items:center;margin:3px 8px 3px 0"><a href="#" style="color:#93c5fd" data-apf2="${esc(x.uid)}" style="font-weight:700">${esc(x.nome)}</a> ${chip(x.t)} <b style="color:${x.n >= REINC ? "#ef4444" : "#f59e0b"}">${x.n}x</b></span>`).join("")}</div>
        <p class="mut" style="margin:6px 0 0;font-size:12.5px">No ${REINC}º apontamento do mesmo tipo o sistema sugere a Comunicação Disciplinar. A decisão é de quem registra.</p></div>` : ""}
      <div class="acts" style="align-items:center"><input id="apB" placeholder="Buscar guarda ou fato" value="${esc(busca)}" style="max-width:240px">
        <select id="apT" style="width:auto;max-width:280px"><option value="">Todos os tipos</option><option value="neg" ${fTipo === "neg" ? "selected" : ""}>Só apontamentos (sem elogios)</option>${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${k === fTipo ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>
        <select id="apP" style="width:auto">${[["30", "Últimos 30 dias"], ["90", "Últimos 90 dias"], ["365", "Últimos 12 meses"], ["", "Todo o período"]].map(([k, v]) => `<option value="${k}" ${k === fPer ? "selected" : ""}>${v}</option>`).join("")}</select>
        <select id="apC" style="width:auto"><option value="">Com e sem ciência</option><option value="sem" ${fCie === "sem" ? "selected" : ""}>Sem ciência do guarda${pend ? ` (${pend})` : ""}</option><option value="com" ${fCie === "com" ? "selected" : ""}>Com ciência</option></select>
        <button id="apImp">🖨 Imprimir</button></div>
      ${L.length ? `<table><thead><tr><th>Data</th><th>Guarda</th><th>Tipo</th><th>Fato</th><th>Conversou</th><th>Ciência</th><th></th></tr></thead><tbody>${L.map(a => `<tr>
        <td style="white-space:nowrap">${dBr(a.data)}${a.hora ? `<div class="mut" style="font-size:12px">${esc(a.hora)}</div>` : ""}</td><td><a href="#" style="color:#93c5fd" data-apf2="${esc(a.uid)}">${esc(a.nome)}</a></td><td>${chip(a.tipo)}${a.comId ? `<div style="font-size:11.5px;margin-top:3px" class="mut">na Com. ${esc((CD.find(c => c.id === a.comId) || {}).numero || a.comId)}</div>` : ""}</td>
        <td style="max-width:420px">${esc(String(a.fato || "").slice(0, 180))}${String(a.fato || "").length > 180 ? "…" : ""}</td><td style="font-size:13px">${esc(a.conversou || "")}</td>
        <td style="font-size:12.5px;white-space:nowrap">${a.ciencia ? `<span style="color:#22c55e">✓ ${esc(dh(a.ciencia).slice(0, 10))}</span>${a.manifestacao ? '<div style="color:#fbbf24">com manifestação</div>' : ""}` : '<span style="color:#fb923c">aguardando</span>'}</td>
        <td><button class="sm" data-apf="${a.id}">Ver</button></td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhum apontamento neste filtro.</p>'}`;
  }
  /* clique no nome: abre o histórico do guarda */
  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("[data-apf2]"); if (!a || !el() || !el().contains(a)) return; e.preventDefault();
    const L = doGM(a.dataset.apf2, 0); if (L[0]) { fichaId = L[0].id; render(); } });

  /* ---------- ficha de um apontamento + histórico do guarda ---------- */
  function renderFicha() {
    const E = el(), a = A.find(x => x.id === fichaId); if (!a) { fichaId = null; return render(); }
    const H = doGM(a.uid, 365), neg = H.filter(x => x.tipo !== "elogio"), elog = H.filter(x => x.tipo === "elogio");
    E.innerHTML = `<button id="afV">‹ Voltar</button>
      <div class="card" style="margin-top:10px;${a.retirado ? "opacity:.6" : ""}"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><h2 style="margin:0">${esc(a.nome)}</h2><div class="mut">${dBr(a.data)}${a.hora ? " às " + esc(a.hora) : ""} · ${chip(a.tipo)}</div></div>
        <div class="acts" style="margin:0">${!a.retirado && a.tipo !== "elogio" && !a.comId ? `<button id="afCom">Abrir Comunicação Disciplinar</button>` : ""}<button id="afImp">🖨 Imprimir</button>${!a.retirado ? '<button class="no" id="afRet">Retirar (erro)</button>' : ""}</div></div>
        ${a.retirado ? `<p style="color:#f87171"><b>Retirado</b> por ${esc(a.retiradoPor || "")} em ${esc(dh(a.retiradoEm))}: ${esc(a.motivoRet || "")}</p>` : ""}
        <h3 style="margin:12px 0 4px">${a.tipo === "elogio" ? "Motivo do elogio" : "Fato"}</h3><p style="white-space:pre-wrap;margin:0">${esc(a.fato)}</p>
        ${a.orientacao ? `<h3 style="margin:12px 0 4px">Orientação dada</h3><p style="white-space:pre-wrap;margin:0">${esc(a.orientacao)}</p>` : ""}
        <p class="mut" style="margin:10px 0 0">${a.tipo === "elogio" ? "Registrado" : "Conversado com o guarda"}: <b>${esc(a.conversou || "—")}</b> · lançado por ${esc(a.criadoPor || "")} em ${esc(dh(a.criadoEm))}</p>
        <p style="margin:8px 0 0">${a.ciencia ? `<span style="color:#22c55e">✓ Ciência do guarda em ${esc(dh(a.ciencia))}</span>` : '<span style="color:#fb923c">Aguardando a ciência do guarda no app.</span>'}</p>
        ${a.manifestacao ? `<div class="card" style="margin:8px 0 0;border-left:4px solid #fbbf24"><b>Manifestação do guarda</b><p style="white-space:pre-wrap;margin:4px 0 0">${esc(a.manifestacao)}</p></div>` : ""}
        ${a.comId ? `<p>Incluído na <a href="#" style="color:#93c5fd" data-cdv2="${esc(a.comId)}">Comunicação Disciplinar ${esc((CD.find(c => c.id === a.comId) || {}).numero || a.comId)}</a>.</p>` : ""}</div>
      <div class="card"><h3 style="margin:0 0 6px">Histórico de ${esc(a.nome)} – últimos 12 meses</h3><p class="mut" style="margin:0 0 8px">${neg.length} apontamento(s) · ${elog.length} elogio(s)${CD.filter(c => (c.uids || []).includes(a.uid)).length ? ` · ${CD.filter(c => (c.uids || []).includes(a.uid)).length} comunicação(ões) disciplinar(es) no total` : ""}</p>
        <table><tr><th>Data</th><th>Tipo</th><th>Fato</th><th>Ciência</th></tr>${H.map(x => `<tr${x.id === a.id ? ' style="outline:2px solid #4c8dff"' : ""}><td>${dBr(x.data)}</td><td>${chip(x.tipo)}</td><td><a href="#" style="color:#93c5fd" data-apf="${x.id}">${esc(String(x.fato || "").slice(0, 120))}</a></td><td>${x.ciencia ? "✓" : "…"}</td></tr>`).join("")}</table></div>`;
    const $ = s => E.querySelector(s);
    $("#afV").onclick = () => { fichaId = null; render(); };
    E.querySelectorAll("[data-apf]").forEach(b => b.onclick = ev => { ev.preventDefault(); fichaId = b.dataset.apf; render(); });
    E.querySelectorAll("[data-cdv2]").forEach(b => b.onclick = ev => { ev.preventDefault(); fichaId = null; ver = "com"; comVer = b.dataset.cdv2; render(); });
    $("#afImp").onclick = () => imprimir([a], "Apontamento – " + a.nome);
    if ($("#afCom")) $("#afCom").onclick = () => { const mesmos = doGM(a.uid, 365).filter(x => x.tipo !== "elogio" && !x.comId); novaCom([a.uid], mesmos.map(x => x.id)); };
    if ($("#afRet")) $("#afRet").onclick = async () => { const m = prompt("Motivo da retirada (lançamento errado):", ""); if (m == null || !m.trim()) return;
      try { await C.db.collection("apontamentos").doc(a.id).update({ retirado: true, retiradoPor: C.ME.nome || "", retiradoUid: meuUid(), retiradoEm: Date.now(), motivoRet: m.trim().slice(0, 300) }); } catch (e) { alert("Não foi possível: " + (e.code || e.message)); } };
  }

  /* ---------- novo apontamento ou elogio ---------- */
  function novo(o) {
    o = o || {}; sel = new Set(o.uids || []);
    if (o.nomes && o.nomes.length) o.nomes.forEach(n => { const k = fold(n); if (!k) return; const u = USERS.find(x => fold(x.nome) === k || fold(x.nomeGuerra) === k || fold(nomeU(x)) === k) || USERS.find(x => k.length > 3 && (fold(x.nome).includes(k) || (x.nomeGuerra && k.includes(fold(x.nomeGuerra))))); if (u) sel.add(u.uid); });
    form = { tipo: o.tipo || "", data: o.data || hoje(), hora: o.hora || "", fato: o.fato || "", orientacao: "", conversou: C.ME.nome || "", origem: o.origem || "", nomesFora: (o.nomes || []).filter(n => !USERS.some(u => sel.has(u.uid) && (fold(u.nome) === fold(n) || fold(nomeU(u)) === fold(n) || (u.nomeGuerra && fold(n).includes(fold(u.nomeGuerra)))))) };
    busca2 = ""; renderForm();
  }
  let busca2 = "";
  function renderForm() {
    const E = el(), f = form, elog = f.tipo === "elogio", q = fold(busca2);
    const Ls = USERS.filter(u => sel.has(u.uid) || (q && (fold(u.nome).includes(q) || fold(u.nomeGuerra).includes(q)))).slice(0, 40);
    const reinc = [...sel].map(uid => { const H = doGM(uid, 365).filter(x => x.tipo !== "elogio"), mesmo = f.tipo && !elog ? H.filter(x => x.tipo === f.tipo && !x.comId).length : 0; return { uid, nome: nomeU(uPor(uid)), H, mesmo }; });
    E.innerHTML = `<button id="nfV">‹ Voltar</button><div class="card" data-editando="1" style="margin-top:10px"><h2 style="margin:0 0 4px">${elog ? "★ Novo elogio" : "Novo apontamento"}</h2>
      <p class="mut" style="margin:0 0 10px">${elog ? "Registro positivo: aparece para o guarda no app e no histórico dele." : "Registre o fato e a orientação dada. O guarda vê no app e dá ciência (pode escrever uma manifestação)."}${f.origem ? ` <b>${esc(f.origem)}</b>` : ""}</p>
      <label>Guarda(s) – marque mais de um para a guarnição inteira (um registro para cada)</label>
      <input id="nfB" placeholder="Digite o nome para buscar" value="${esc(busca2)}" autocomplete="off">
      <div style="max-height:200px;overflow:auto;margin:6px 0">${Ls.map(u => `<label style="display:flex;gap:8px;align-items:center;padding:3px 0"><input type="checkbox" data-nfu="${esc(u.uid)}" ${sel.has(u.uid) ? "checked" : ""} style="width:auto;min-height:0"> ${esc(nomeU(u))} <span class="mut" style="font-size:12px">${esc(u.nome || "")}</span></label>`).join("") || `<p class="mut" style="margin:4px 0">${q ? "Ninguém com esse nome." : "Digite para buscar."}</p>`}</div>
      ${f.nomesFora && f.nomesFora.length ? `<p style="color:#fb923c;margin:0 0 6px;font-size:13px">Não achei pelo nome: ${esc(f.nomesFora.join(", "))}. Busque e marque acima.</p>` : ""}
      ${reinc.length && !elog ? `<div style="margin:4px 0 10px">${reinc.map(r => `<div style="font-size:13px;margin:3px 0">${esc(r.nome)}: ${r.H.length} apontamento(s) em 12 meses${r.mesmo ? ` · <b style="color:${r.mesmo + 1 >= REINC ? "#ef4444" : "#f59e0b"}">este seria o ${r.mesmo + 1}º do mesmo tipo${r.mesmo + 1 >= REINC ? " – considere a Comunicação Disciplinar" : ""}</b>` : ""}</div>`).join("")}</div>` : ""}
      <div class="g2">${elog ? "" : `<div><label>Tipo</label><select id="nfT"><option value="">Escolha</option>${Object.entries(TIPOS).filter(([k]) => k !== "elogio").map(([k, v]) => `<option value="${k}" ${k === f.tipo ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>`}
        <div><label>Data do fato</label><input type="date" id="nfD" value="${esc(f.data)}" max="${hoje()}"></div><div><label>Hora (opcional)</label><input type="time" id="nfH" value="${esc(f.hora)}"></div></div>
      <label>${elog ? "Motivo do elogio" : "Fato (o que aconteceu)"}</label><textarea id="nfF" rows="4" maxlength="2000">${esc(f.fato)}</textarea>
      ${elog ? "" : `<label>Orientação dada ao guarda</label><textarea id="nfO" rows="2" maxlength="1000" placeholder="Ex.: orientado a cumprir o item 12 da rotina funcional">${esc(f.orientacao)}</textarea>`}
      <label>${elog ? "Registrado por" : "Conversado com o guarda por"}</label><input id="nfC" value="${esc(f.conversou)}" maxlength="150">
      <div class="acts"><button class="${elog ? "ok" : "pri"}" id="nfS">${elog ? "Registrar elogio" : "Registrar apontamento"}</button><button id="nfX">Cancelar</button><span id="nfE" style="color:#f87171;align-self:center"></span></div></div>`;
    const $ = s => E.querySelector(s);
    const lê = () => { if ($("#nfT")) f.tipo = $("#nfT").value; f.data = $("#nfD").value; f.hora = $("#nfH").value; f.fato = $("#nfF").value; if ($("#nfO")) f.orientacao = $("#nfO").value; f.conversou = $("#nfC").value; };
    const sair = () => { form = null; sel = new Set(); render(); };
    $("#nfV").onclick = sair; $("#nfX").onclick = sair;
    const bb = $("#nfB"); bb.oninput = () => { lê(); busca2 = bb.value; const p = bb.selectionStart; renderForm(); const n = el().querySelector("#nfB"); n.focus(); n.setSelectionRange(p, p); };
    E.querySelectorAll("[data-nfu]").forEach(c => c.onchange = () => { lê(); if (c.checked) sel.add(c.dataset.nfu); else sel.delete(c.dataset.nfu); renderForm(); });
    if ($("#nfT")) $("#nfT").onchange = () => { lê(); renderForm(); };
    $("#nfS").onclick = async () => {
      lê(); const Er = $("#nfE"), b = $("#nfS");
      if (!sel.size) { Er.textContent = "Marque o guarda."; return; }
      if (sel.has(meuUid())) { Er.textContent = "Você não pode registrar sobre você mesmo."; return; }
      if (!f.tipo) { Er.textContent = "Escolha o tipo."; return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || f.data > hoje()) { Er.textContent = "Informe a data do fato."; return; }
      if (f.fato.trim().length < 10) { Er.textContent = "Descreva o fato."; return; }
      if (f.conversou.trim().length < 3) { Er.textContent = elog ? "Informe quem registra." : "Informe quem conversou com o guarda."; return; }
      b.disabled = true; b.textContent = "Gravando…";
      try {
        const grupo = sel.size > 1 ? "g" + Date.now().toString(36) : "", batch = C.db.batch();
        for (const uid of sel) batch.set(C.db.collection("apontamentos").doc(), { uid, nome: nomeU(uPor(uid)), data: f.data, hora: f.hora || "", tipo: f.tipo, fato: f.fato.trim().slice(0, 2000), orientacao: (f.orientacao || "").trim().slice(0, 1000),
          conversou: f.conversou.trim().slice(0, 150), grupo, ciencia: null, manifestacao: "", retirado: false, comId: "", criadoPor: C.ME.nome || "", criadoPorUid: meuUid(), criadoEm: Date.now() });
        await batch.commit(); msg = `${sel.size > 1 ? sel.size + " registros gravados" : "Registro gravado"}. O guarda recebe aviso no celular para dar ciência.`; form = null; sel = new Set(); ver = "lista"; render();
      } catch (e) { b.disabled = false; b.textContent = "Tentar de novo"; Er.textContent = "Não gravou: " + (e.code === "permission-denied" ? "sem permissão" : (e.code || e.message)); }
    };
  }

  /* ---------- Comunicação Disciplinar ---------- */
  function listaCom() {
    const L = CD.slice().sort((a, b) => String(b.id).localeCompare(String(a.id)));
    return L.length ? `<table><thead><tr><th>Nº</th><th>Data</th><th>Guarda(s)</th><th>Motivo</th><th>Situação</th><th></th></tr></thead><tbody>${L.map(c => `<tr><td><b>${esc(c.numero)}</b></td><td>${dBr(c.data)}</td><td>${esc((c.gms || []).map(g => g.nome).join(", "))}</td><td>${esc(String(c.motivo || "").slice(0, 120))}</td>
      <td style="color:${c.status === "aberta" ? "#fb923c" : c.status === "encaminhada" ? "#f87171" : "#94a3b8"}">${esc(STATUS[c.status] || c.status)}</td><td><button class="sm" data-cdv="${esc(c.id)}">Abrir</button></td></tr>`).join("")}</tbody></table>`
      : '<p class="mut">Nenhuma Comunicação Disciplinar. Ela nasce dos apontamentos (botão na ficha do apontamento) ou pelo botão "+ Comunicação Disciplinar".</p>';
  }
  function novaCom(uids, aps) { comForm = { uids: new Set(uids), aps: new Set(aps), motivo: "", relato: "", data: hoje() }; busca2 = ""; renderComForm(); }
  function renderComForm() {
    const E = el(), f = comForm, q = fold(busca2);
    const Ls = USERS.filter(u => f.uids.has(u.uid) || (q && (fold(u.nome).includes(q) || fold(u.nomeGuerra).includes(q)))).slice(0, 40);
    const disp = ativos().filter(a => f.uids.has(a.uid) && a.tipo !== "elogio" && (!a.comId) && a.data >= menos(365)).sort((a, b) => String(b.data).localeCompare(String(a.data)));
    const ano = f.data.slice(0, 4), prox = String(Math.max(0, ...CD.filter(c => c.ano === ano).map(c => +String(c.id).split("-")[1] || 0)) + 1).padStart(3, "0");
    E.innerHTML = `<button id="cfV">‹ Voltar</button><div class="card" data-editando="1" style="margin-top:10px"><h2 style="margin:0 0 4px">Nova Comunicação Disciplinar <span class="mut" style="font-weight:400">nº ${prox}/${ano} (provável)</span></h2>
      <p class="mut" style="margin:0 0 10px">É o degrau depois das orientações. Fica aberta até ser encaminhada à Corregedoria ou arquivada. O guarda vê no app e dá ciência.</p>
      <label>Guarda(s)</label><input id="cfB" placeholder="Digite o nome para buscar" value="${esc(busca2)}" autocomplete="off">
      <div style="max-height:160px;overflow:auto;margin:6px 0">${Ls.map(u => `<label style="display:flex;gap:8px;align-items:center;padding:3px 0"><input type="checkbox" data-cfu="${esc(u.uid)}" ${f.uids.has(u.uid) ? "checked" : ""} style="width:auto;min-height:0"> ${esc(nomeU(u))}</label>`).join("") || '<p class="mut" style="margin:4px 0">Digite para buscar.</p>'}</div>
      <label>Apontamentos que motivam (12 meses, ainda sem Comunicação)</label>
      <div style="margin:4px 0 10px">${disp.length ? disp.map(a => `<label style="display:flex;gap:8px;align-items:flex-start;padding:3px 0"><input type="checkbox" data-cfa="${a.id}" ${f.aps.has(a.id) ? "checked" : ""} style="width:auto;min-height:0;margin-top:3px"> <span>${dBr(a.data)} · ${esc(a.nome)} · ${chip(a.tipo)} ${esc(String(a.fato).slice(0, 110))}</span></label>`).join("") : '<span class="mut">Nenhum.</span>'}</div>
      <div class="g2"><div><label>Data</label><input type="date" id="cfD" value="${esc(f.data)}" max="${hoje()}"></div><div><label>Motivo (resumo)</label><input id="cfM" value="${esc(f.motivo)}" maxlength="200" placeholder="Ex.: não comunicação via rádio e horário J4"></div></div>
      <label>Relato</label><textarea id="cfR" rows="6" maxlength="4000">${esc(f.relato)}</textarea>
      <div class="acts"><button class="pri" id="cfS">Gerar Comunicação</button><button id="cfX">Cancelar</button><span id="cfE" style="color:#f87171;align-self:center"></span></div></div>`;
    const $ = s => E.querySelector(s);
    const lê = () => { f.data = $("#cfD").value || hoje(); f.motivo = $("#cfM").value; f.relato = $("#cfR").value; };
    const sair = () => { comForm = null; render(); };
    $("#cfV").onclick = sair; $("#cfX").onclick = sair;
    const bb = $("#cfB"); bb.oninput = () => { lê(); busca2 = bb.value; const p = bb.selectionStart; renderComForm(); const n = el().querySelector("#cfB"); n.focus(); n.setSelectionRange(p, p); };
    E.querySelectorAll("[data-cfu]").forEach(c => c.onchange = () => { lê(); if (c.checked) f.uids.add(c.dataset.cfu); else f.uids.delete(c.dataset.cfu); renderComForm(); });
    E.querySelectorAll("[data-cfa]").forEach(c => c.onchange = () => { lê(); if (c.checked) f.aps.add(c.dataset.cfa); else f.aps.delete(c.dataset.cfa); });
    $("#cfS").onclick = async () => {
      lê(); const Er = $("#cfE"), b = $("#cfS");
      if (!f.uids.size) { Er.textContent = "Marque o guarda."; return; }
      if (f.uids.has(meuUid())) { Er.textContent = "Você não pode abrir Comunicação sobre você mesmo."; return; }
      if (f.motivo.trim().length < 5) { Er.textContent = "Escreva o motivo."; return; }
      if (f.relato.trim().length < 20) { Er.textContent = "Escreva o relato."; return; }
      b.disabled = true; b.textContent = "Gravando…";
      const ano = f.data.slice(0, 4), gms = [...f.uids].map(uid => ({ uid, nome: nomeU(uPor(uid)) })), aps = [...f.aps].filter(id => A.some(a => a.id === id && f.uids.has(a.uid)));
      let n = Math.max(0, ...CD.filter(c => c.ano === ano).map(c => +String(c.id).split("-")[1] || 0)) + 1, id = "";
      try {
        for (let tent = 0; tent < 8 && !id; tent++, n++) {
          const cand = ano + "-" + String(n).padStart(3, "0"), ref = C.db.collection("comDisciplinar").doc(cand);
          const ok = await C.db.runTransaction(async tx => { const d = await tx.get(ref); if (d.exists) return false;
            tx.set(ref, { numero: String(n).padStart(3, "0") + "/" + ano, ano, data: f.data, gms, uids: gms.map(g => g.uid), motivo: f.motivo.trim().slice(0, 200), relato: f.relato.trim().slice(0, 4000), apontamentos: aps,
              status: "aberta", ciencia: {}, criadoPor: C.ME.nome || "", criadoPorUid: meuUid(), criadoEm: Date.now() }); return true; });
          if (ok) id = cand;
        }
        if (!id) throw new Error("não consegui numerar; tente de novo");
        for (const a of aps) await C.db.collection("apontamentos").doc(a).update({ comId: id });
        comForm = null; fichaId = null; ver = "com"; comVer = id; msg = ""; render();
      } catch (e) { b.disabled = false; b.textContent = "Tentar de novo"; Er.textContent = "Não gravou: " + (e.code === "permission-denied" ? "sem permissão" : (e.code || e.message)); }
    };
  }
  function renderCom() {
    const E = el(), c = CD.find(x => x.id === comVer); if (!c) { E.innerHTML = '<button id="cvV">‹ Voltar</button><p class="mut">Carregando a Comunicação…</p>'; E.querySelector("#cvV").onclick = () => { comVer = null; render(); }; return; }
    const aps = (c.apontamentos || []).map(id => A.find(a => a.id === id)).filter(Boolean);
    E.innerHTML = `<button id="cvV">‹ Voltar</button><div class="card" style="margin-top:10px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><h2 style="margin:0">Comunicação Disciplinar nº ${esc(c.numero)}</h2><div class="mut">${dBr(c.data)} · ${esc(STATUS[c.status] || c.status)}</div></div>
      <div class="acts" style="margin:0"><button id="cvImp">🖨 Imprimir / PDF</button>${c.status === "aberta" ? '<button class="no" id="cvEnc">Encaminhar à Corregedoria</button><button id="cvArq">Arquivar</button>' : c.status === "encaminhada" ? '<button id="cvArq">Arquivar</button>' : ""}</div></div>
      <p><b>Guarda(s):</b> ${(c.gms || []).map(g => `${esc(g.nome)} ${(c.ciencia || {})[g.uid] ? `<span style="color:#22c55e;font-size:12.5px">✓ ciência ${esc(dh(c.ciencia[g.uid]))}</span>` : '<span style="color:#fb923c;font-size:12.5px">aguardando ciência</span>'}`).join(" · ")}</p>
      <p><b>Motivo:</b> ${esc(c.motivo)}</p><h3 style="margin:10px 0 4px">Relato</h3><p style="white-space:pre-wrap;margin:0">${esc(c.relato)}</p>
      ${aps.length ? `<h3 style="margin:12px 0 4px">Apontamentos anteriores (orientações)</h3><table><tr><th>Data</th><th>Guarda</th><th>Tipo</th><th>Fato</th><th>Conversou</th></tr>${aps.map(a => `<tr><td>${dBr(a.data)}</td><td>${esc(a.nome)}</td><td>${chip(a.tipo)}</td><td>${esc(a.fato)}</td><td>${esc(a.conversou || "")}</td></tr>`).join("")}</table>` : ""}
      ${Object.entries(c.manifestacoes || {}).map(([u, t]) => `<div class="card" style="margin:8px 0 0;border-left:4px solid #fbbf24"><b>Manifestação de ${esc(((c.gms || []).find(g => g.uid === u) || {}).nome || "")}</b><p style="white-space:pre-wrap;margin:4px 0 0">${esc(t)}</p></div>`).join("")}
      <p class="mut" style="margin:10px 0 0">Aberta por ${esc(c.criadoPor || "")} em ${esc(dh(c.criadoEm))}${c.statusEm ? ` · ${esc(STATUS[c.status])} por ${esc(c.statusPor || "")} em ${esc(dh(c.statusEm))}${c.obsStatus ? ": " + esc(c.obsStatus) : ""}` : ""}</p></div>`;
    const $ = s => E.querySelector(s);
    $("#cvV").onclick = () => { comVer = null; render(); };
    $("#cvImp").onclick = () => imprimirCom(c, aps);
    const muda = async (st, pergunta) => { const o = prompt(pergunta, ""); if (o == null) return;
      try { await C.db.collection("comDisciplinar").doc(c.id).update({ status: st, statusPor: C.ME.nome || "", statusUid: meuUid(), statusEm: Date.now(), obsStatus: o.trim().slice(0, 300) }); } catch (e) { alert("Não foi possível: " + (e.code || e.message)); } };
    if ($("#cvEnc")) $("#cvEnc").onclick = () => muda("encaminhada", "Encaminhar à Corregedoria. Observação (ex.: nº do ofício ou processo SEI):");
    if ($("#cvArq")) $("#cvArq").onclick = () => muda("arquivada", "Arquivar. Motivo:");
  }

  /* ---------- impressão ---------- */
  function janela(titulo, corpo) {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>body{font:10.5pt Arial,Helvetica,sans-serif;margin:0;color:#111}h1{font-size:14pt;margin:4px 0 8px}h2{font-size:11pt;color:#0b2a5b;margin:12px 0 4px}p{margin:4px 0}
      table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eef1f7}.pre{white-space:pre-wrap}.ass{display:flex;gap:40px;margin-top:44px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:9pt}.marca{font-size:8pt;color:#b91c1c;font-weight:700;letter-spacing:.06em}@page{size:A4;margin:14mm}</style></head><body>
      ${GMI.timbre("Supervisão")}<div class="marca">DOCUMENTO RESTRITO</div>${corpo}${GMI.rodapeDoc(C.ME.nome || "")}</body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
  }
  const bloco = a => `<h2>${esc(a.nome)} – ${dBr(a.data)}${a.hora ? " às " + esc(a.hora) : ""} – ${esc(TIPOS[a.tipo] || a.tipo)}</h2><p class="pre"><b>${a.tipo === "elogio" ? "Motivo" : "Fato"}:</b> ${esc(a.fato)}</p>${a.orientacao ? `<p class="pre"><b>Orientação:</b> ${esc(a.orientacao)}</p>` : ""}
    <p><b>${a.tipo === "elogio" ? "Registrado por" : "Conversado por"}:</b> ${esc(a.conversou || "")} · <b>Ciência do guarda:</b> ${a.ciencia ? esc(dh(a.ciencia)) : "pendente"}</p>${a.manifestacao ? `<p class="pre"><b>Manifestação do guarda:</b> ${esc(a.manifestacao)}</p>` : ""}`;
  function imprimir(L, titulo) { janela(titulo, `<h1>${esc(titulo)}</h1>${L.map(bloco).join("")}`); }
  function imprimirLista() { const L = filtrados(); janela("Apontamentos da Supervisão", `<h1>Apontamentos da Supervisão</h1><p>${L.length} registro(s) · filtro: ${esc(fTipo ? (TIPOS[fTipo] || "sem elogios") : "todos os tipos")}, ${esc({ "30": "últimos 30 dias", "90": "últimos 90 dias", "365": "últimos 12 meses", "": "todo o período" }[fPer])}</p>
    <table><tr><th>Data</th><th>Guarda</th><th>Tipo</th><th>Fato</th><th>Conversou</th><th>Ciência</th></tr>${L.map(a => `<tr><td>${dBr(a.data)}</td><td>${esc(a.nome)}</td><td>${esc(TIPOS[a.tipo] || a.tipo)}</td><td>${esc(a.fato)}</td><td>${esc(a.conversou || "")}</td><td>${a.ciencia ? esc(dh(a.ciencia).slice(0, 10)) : "pendente"}</td></tr>`).join("")}</table>`); }
  function imprimirCom(c, aps) {
    janela("Comunicação Disciplinar " + c.numero, `<h1>Comunicação Disciplinar nº ${esc(c.numero)}</h1><p><b>Data:</b> ${dBr(c.data)} · <b>Situação:</b> ${esc(STATUS[c.status] || c.status)}</p>
      <p><b>Guarda(s):</b> ${esc((c.gms || []).map(g => g.nome).join(", "))}</p><p><b>Motivo:</b> ${esc(c.motivo)}</p><h2>Relato</h2><p class="pre">${esc(c.relato)}</p>
      ${aps.length ? `<h2>Orientações anteriores registradas</h2><table><tr><th>Data</th><th>Guarda</th><th>Tipo</th><th>Fato</th><th>Conversou</th><th>Ciência</th></tr>${aps.map(a => `<tr><td>${dBr(a.data)}</td><td>${esc(a.nome)}</td><td>${esc(TIPOS[a.tipo] || a.tipo)}</td><td>${esc(a.fato)}</td><td>${esc(a.conversou || "")}</td><td>${a.ciencia ? esc(dh(a.ciencia).slice(0, 10)) : "pendente"}</td></tr>`).join("")}</table>` : ""}
      ${Object.entries(c.manifestacoes || {}).map(([u, t]) => `<h2>Manifestação de ${esc(((c.gms || []).find(g => g.uid === u) || {}).nome || "")}</h2><p class="pre">${esc(t)}</p>`).join("")}
      <div class="ass"><div>${esc(c.criadoPor || "")}<br>Comunicante</div>${(c.gms || []).map(g => `<div>${esc(g.nome)}<br>Ciente em ___/___/______</div>`).join("")}</div>`);
  }

  /* ==================== App do guarda ==================== */
  let MA = [], MC = [], offA = null, offC = null, ouv = [];
  function ouvirGM(db, uid, cb) {
    if (cb) ouv.push(cb);
    if (offA || !db || !uid) { if (cb) cb(); return; }
    const avisa = () => ouv.forEach(f => { try { f(); } catch (_) { } });
    offA = db.collection("apontamentos").where("uid", "==", uid).onSnapshot(s => { MA = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => !a.retirado).sort((a, b) => String(b.data).localeCompare(String(a.data)) || (b.criadoEm || 0) - (a.criadoEm || 0)); avisa(); }, () => { });
    offC = db.collection("comDisciplinar").where("uids", "array-contains", uid).onSnapshot(s => { MC = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.id).localeCompare(String(a.id))); avisa(); }, () => { });
  }
  function resumoGM(uid) { const p = MA.filter(a => !a.ciencia).length + MC.filter(c => !(c.ciencia || {})[uid]).length; return { pendentes: p, total: MA.length + MC.length, elogios: MA.filter(a => a.tipo === "elogio").length }; }
  function abrirGM(ctx) {
    const { db, U, toast } = ctx, uid = U.uid;
    let m = document.getElementById("mApont"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mApont"; document.body.appendChild(m); }
    const card = a => { const el_ = a.tipo === "elogio", cor = el_ ? "#15803D" : "#B45309";
      return `<div class="card" style="padding:14px;margin:0 0 12px;border:${!a.ciencia ? "2px solid #EA580C" : "1px solid var(--line)"}">
        <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px"><span style="font-size:12px;font-weight:800;letter-spacing:.04em;color:${cor}">${el_ ? "★ ELOGIO" : "APONTAMENTO · " + esc((TIPOS[a.tipo] || "").toUpperCase())}</span><span class="mut" style="font-size:12px;white-space:nowrap">${dBr(a.data)}${a.hora ? " " + esc(a.hora) : ""}</span></div>
        <div style="white-space:pre-wrap;font-size:15px">${esc(a.fato)}</div>
        ${a.orientacao ? `<div style="margin-top:8px;font-size:14px"><b>Orientação:</b> <span style="white-space:pre-wrap">${esc(a.orientacao)}</span></div>` : ""}
        <div class="mut" style="font-size:13px;margin-top:8px">${el_ ? "Registrado por" : "Conversado por"}: ${esc(a.conversou || a.criadoPor || "")}</div>
        ${a.ciencia ? `<div style="font-size:13px;font-weight:700;color:#15803D;margin-top:6px">✓ Ciência em ${esc(dh(a.ciencia))}</div>${a.manifestacao ? `<div class="mut" style="font-size:13px;margin-top:4px;white-space:pre-wrap"><b>Sua manifestação:</b> ${esc(a.manifestacao)}</div>` : ""}`
          : `${el_ ? "" : `<textarea data-apman="${esc(a.id)}" rows="2" maxlength="1000" placeholder="Manifestação (opcional): sua versão ou observação" style="width:100%;margin-top:10px"></textarea>`}<button type="button" class="ok" data-apcie="${esc(a.id)}" style="width:100%;margin-top:8px;min-height:50px;font-size:16px">Dar ciência</button>`}</div>`; };
    const cardC = c => { const ok = (c.ciencia || {})[uid];
      return `<div class="card" style="padding:14px;margin:0 0 12px;border:${!ok ? "2px solid #B91C1C" : "1px solid var(--line)"}">
        <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px"><span style="font-size:12px;font-weight:800;letter-spacing:.04em;color:#B91C1C">COMUNICAÇÃO DISCIPLINAR Nº ${esc(c.numero)}</span><span class="mut" style="font-size:12px">${dBr(c.data)}</span></div>
        <div style="font-weight:700">${esc(c.motivo)}</div><div style="white-space:pre-wrap;font-size:14px;margin-top:6px">${esc(c.relato)}</div>
        <div class="mut" style="font-size:13px;margin-top:8px">Situação: ${esc(STATUS[c.status] || c.status)} · aberta por ${esc(c.criadoPor || "")}</div>
        ${ok ? `<div style="font-size:13px;font-weight:700;color:#15803D;margin-top:6px">✓ Ciência em ${esc(dh(ok))}</div>${(c.manifestacoes || {})[uid] ? `<div class="mut" style="font-size:13px;margin-top:4px;white-space:pre-wrap"><b>Sua manifestação:</b> ${esc(c.manifestacoes[uid])}</div>` : ""}`
          : `<textarea data-cdman="${esc(c.id)}" rows="2" maxlength="2000" placeholder="Manifestação (opcional)" style="width:100%;margin-top:10px"></textarea><button type="button" class="ok" data-cdcie="${esc(c.id)}" style="width:100%;margin-top:8px;min-height:50px;font-size:16px">Dar ciência</button>`}</div>`; };
    const desenha = () => {
      m.innerHTML = `<div class="box" style="max-width:560px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Apontamentos e elogios</h2><button class="sec" id="apX" style="width:auto">Fechar</button></div>
        <p class="mut" style="font-size:13px;margin:6px 0 12px">Registros da Supervisão sobre o seu serviço. Dar ciência confirma que você leu; não significa concordar. Se quiser, escreva sua manifestação antes.</p>
        ${MC.map(cardC).join("")}${MA.map(card).join("") || (MC.length ? "" : '<p class="mut">Nenhum registro.</p>')}</div>`;
      m.querySelector("#apX").onclick = () => m.classList.remove("on");
      m.querySelectorAll("[data-apcie]").forEach(b => b.onclick = async () => { const id = b.dataset.apcie, t = m.querySelector(`[data-apman="${id}"]`); b.disabled = true; b.textContent = "Confirmando…";
        try { await db.collection("apontamentos").doc(id).update({ ciencia: Date.now(), manifestacao: t ? t.value.trim().slice(0, 1000) : "" }); toast && toast("Ciência registrada."); }
        catch (e) { b.disabled = false; b.textContent = "Dar ciência"; alert("Não foi possível: " + (e.code === "unavailable" ? "sem internet. Tente de novo." : (e.code || e.message))); } });
      m.querySelectorAll("[data-cdcie]").forEach(b => b.onclick = async () => { const id = b.dataset.cdcie, t = m.querySelector(`[data-cdman="${id}"]`), man = t ? t.value.trim().slice(0, 2000) : ""; b.disabled = true; b.textContent = "Confirmando…";
        try { await db.collection("comDisciplinar").doc(id).update(Object.assign({ ["ciencia." + uid]: Date.now() }, man ? { ["manifestacoes." + uid]: man } : {})); toast && toast("Ciência registrada."); }
        catch (e) { b.disabled = false; b.textContent = "Dar ciência"; alert("Não foi possível: " + (e.code === "unavailable" ? "sem internet. Tente de novo." : (e.code || e.message))); } });
    };
    ouvirGM(db, uid, () => { if (m.classList.contains("on") && !m.querySelector("textarea:focus")) desenha(); });
    desenha(); m.classList.add("on");
  }

  window.GMI_APONT = { central, novo: o => { if (C) novo(o); }, ouvirGM, resumoGM, abrirGM, TIPOS };
})();

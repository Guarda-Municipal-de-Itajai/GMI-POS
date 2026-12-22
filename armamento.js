/* Reserva de armamento – aba da Central (só Supervisão, Coordenação, Diretoria e Adm.).
   ATENÇÃO: este arquivo é público. A relação de armamentos e as numerações NÃO ficam aqui:
   são importadas pela própria aba (arquivo .json guardado fora do repositório) e ficam só no Firestore.
   Coleções: armamentos, cautelasArm, armUsos, armLimpezas, armConfig/geral. */
window.GMI_ARM = (function () {
  const $ = s => document.querySelector(s), esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PODE = ["comando", "coordenacao", "diretoria", "supervisao"];
  const TIPOS = ["Glock G17", "Glock G19", "TH380", "Carabina", "Calibre 12"];
  let db = null, ME = null, ARM = [], CAU = [], USOS = [], LIMP = [], GUD = [], CFG = { dias: 30 }, subs = [], aba = "cau", sel = new Set(), iniciado = false;
  const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const ontem = () => { const d = new Date(Date.now() - 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dataBR = d => d ? String(d).split("-").reverse().join("/") : "";
  const hm = t => t ? new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const slug = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "").toUpperCase();
  const idArma = (tipo, n) => slug(tipo) + "_" + slug(n);
  const pode = me => !!me && PODE.includes(me.role);
  const ordTipo = t => { const i = TIPOS.indexOf(t); return i < 0 ? 99 : i; };
  const ordArm = (a, b) => ordTipo(a.tipo) - ordTipo(b.tipo) || String(a.tipo).localeCompare(b.tipo) || String(a.numero).localeCompare(String(b.numero), "pt", { numeric: true });

  /* situação de limpeza de cada arma: usada sem limpeza depois → limpar antes de cautelar; senão, a cada CFG.dias */
  function ultUso(a) { let t = a.ultUso || 0; for (const u of USOS) if (u.armaId === a.id && u.t > t) t = u.t; return t; }
  function limpeza(a) {
    const uu = ultUso(a), ul = a.ultLimpezaT || 0, dias = +CFG.dias || 30;
    if (uu && uu > ul) return { k: "uso", txt: `Usada em ${dh(uu)}: limpar antes de cautelar`, bloq: true, cor: "#ffb3b5" };
    if (!ul) return { k: "sem", txt: "Sem registro de limpeza", bloq: false, cor: "#ffd58a" };
    const passou = Math.floor((Date.now() - ul) / 864e5), falta = dias - passou;
    if (falta <= 0) return { k: "venc", txt: `Limpeza vencida há ${-falta} dia(s) (última ${dataBR(a.ultLimpeza)})`, bloq: false, cor: "#ffb3b5" };
    if (falta <= 5) return { k: "perto", txt: `Limpar em ${falta} dia(s) (última ${dataBR(a.ultLimpeza)})`, bloq: false, cor: "#ffd58a" };
    return { k: "ok", txt: `Em dia (última ${dataBR(a.ultLimpeza)}, próxima em ${falta} dias)`, bloq: false, cor: "#a9ecc6" };
  }
  const SIT = { reserva: "Na reserva", cautelado: "Cautelado", manutencao: "Em manutenção", baixado: "Baixado" };

  function html() {
    return `<div class="vsub" id="arSub"><button data-as="cau" class="on">Cautelas <b id="arNC"></b></button><button data-as="arm">Armamentos</button><button data-as="lim">Limpeza e manutenção <b id="arNL"></b></button><button data-as="imp">Importar / configurar</button></div>
<div id="as-cau">
  <p class="mut" style="margin-top:4px">A Supervisão registra quais armamentos cada guarnição cautelou. A guarnição vê os seus no aplicativo e informa se houve uso na via. Armamento usado precisa ser limpo antes de ir para outra guarnição.</p>
  <div class="card"><h3 style="margin-top:0">Nova cautela</h3>
    <div class="g2"><div><label for="arGu">Guarnição do dia</label><select id="arGu"></select></div><div><label for="arBusca">Procurar armamento (número)</label><input id="arBusca" placeholder="Ex.: BYZV372, 122251…" autocomplete="off"></div></div>
    <div id="arEscolha" style="max-height:340px;overflow:auto;margin-top:8px"></div>
    <div id="arSel" style="margin:8px 0"></div><div class="err" id="arErr"></div>
    <div class="acts"><button class="pri" id="arCautelar">Registrar cautela</button></div></div>
  <h3>Cautelas abertas</h3><div id="arAbertas"></div>
  <h3>Devolvidas (últimos 7 dias)</h3><div id="arDev"></div>
</div>
<div id="as-arm" hidden>
  <div class="acts"><select id="arFT" style="width:auto"><option value="">Todos os tipos</option>${TIPOS.map(t => `<option>${t}</option>`).join("")}</select><select id="arFS" style="width:auto"><option value="">Todas as situações</option>${Object.entries(SIT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select><input id="arFN" placeholder="Número" style="width:160px"><button id="arImp">Imprimir relação</button></div>
  <div id="arResumo" class="mut" style="margin:6px 0"></div><div id="arList"></div>
  <details class="card" style="margin-top:10px"><summary style="cursor:pointer;font-weight:700">Cadastrar armamento</summary>
    <div class="g3"><div><label for="arNT">Tipo</label><input id="arNT" list="arTipos" placeholder="Glock G17"><datalist id="arTipos">${TIPOS.map(t => `<option>${t}</option>`).join("")}</datalist></div><div><label for="arNN">Numeração</label><input id="arNN"></div><div style="display:flex;align-items:flex-end"><button id="arNovo">Cadastrar</button></div></div><div class="err" id="arNErr"></div></details>
</div>
<div id="as-lim" hidden>
  <p class="mut" style="margin-top:4px">Sem uso: limpeza a cada <b id="arDiasT">30</b> dias. Com uso na via: limpeza no serviço seguinte, antes de cautelar para outra guarnição (fica bloqueado na cautela até registrar a limpeza).</p>
  <div class="acts"><select id="arLF" style="width:auto"><option value="pend">Precisam de limpeza (usados, vencidos e sem registro)</option><option value="">Todos</option></select><button class="pri" id="arLimpar">Registrar limpeza dos marcados</button></div>
  <div class="g3"><div><label for="arLData">Data da limpeza</label><input id="arLData" type="date"></div><div><label for="arLPor">Responsável</label><input id="arLPor" placeholder="GM …"></div><div><label for="arLObs">Observação</label><input id="arLObs"></div></div>
  <div id="arLList"></div>
  <h3>Histórico de limpezas</h3><div id="arLHist"></div>
</div>
<div id="as-imp" hidden>
  <div class="card"><h3 style="margin-top:0">Importar relação de armamentos</h3>
    <p class="mut">Use o arquivo <b>.json</b> da relação (entregue fora do GitHub). Armamentos novos entram como "Na reserva"; os que já existem não são alterados.</p>
    <input type="file" id="arArq" accept=".json,application/json"><div id="arPrev" style="margin-top:8px"></div><div class="acts"><button class="pri" id="arImpOk" hidden>Gravar relação</button></div></div>
  <div class="card"><h3 style="margin-top:0">Periodicidade</h3><div class="g3"><div><label for="arDias">Limpeza sem uso a cada (dias)</label><input id="arDias" inputmode="numeric"></div><div style="display:flex;align-items:flex-end"><button id="arDiasOk">Salvar</button></div></div><div class="err" id="arCfgErr"></div></div>
</div>`;
  }

  function iniciar(o) {
    db = o.db; ME = o.ME; const tab = $("#tabArm"); if (tab) tab.hidden = !pode(ME);
    if (!pode(ME) || iniciado) return; iniciado = true;
    $("#t-arm").innerHTML = `<h2>Reserva de armamento</h2>` + html();
    $("#arLData").value = hoje(); $("#arLPor").value = guerraME();
    ligar();
    subs.push(db.collection("armamentos").onSnapshot(q => { ARM = q.docs.map(d => ({ id: d.id, ...d.data() })).sort(ordArm); sincUsos(); render(); }, e => erro(e)));
    subs.push(db.collection("cautelasArm").where("status", "==", "aberta").onSnapshot(q => { const ab = q.docs.map(d => ({ id: d.id, ...d.data() })); CAU = ab.concat(CAU.filter(c => c.status !== "aberta")); render(); }, e => erro(e)));
    const de7 = Date.now() - 7 * 864e5;
    subs.push(db.collection("cautelasArm").where("devolvidoEm", ">=", de7).onSnapshot(q => { const dv = q.docs.map(d => ({ id: d.id, ...d.data() })); CAU = CAU.filter(c => c.status === "aberta").concat(dv); render(); }, () => { }));
    subs.push(db.collection("armUsos").orderBy("t", "desc").limit(500).onSnapshot(q => { USOS = q.docs.map(d => ({ id: d.id, ...d.data() })); sincUsos(); render(); }, () => { }));
    subs.push(db.collection("armLimpezas").orderBy("t", "desc").limit(200).onSnapshot(q => { LIMP = q.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, () => { }));
    subs.push(db.collection("armConfig").doc("geral").onSnapshot(x => { CFG = Object.assign({ dias: 30 }, x.exists ? x.data() : {}); $("#arDias").value = CFG.dias; $("#arDiasT").textContent = CFG.dias; render(); }, () => { }));
    subs.push(db.collection("guarnicoes").where("data", "in", [ontem(), hoje()]).onSnapshot(q => { GUD = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(g => !g.encerrada && !g.fim); guSelect(); }, () => { }));
  }
  function guerraME() { try { return window.GMI_GD && GMI_GD.guerra ? GMI_GD.guerra(ME.nome) : ME.nome; } catch (_) { return ME.nome; } }
  function erro(e) { const el = $("#arAbertas"); if (el) el.innerHTML = `<p class="mut">Sem acesso à reserva de armamento (${esc(e.code || e.message)}). Publique as regras do Firestore.</p>`; }
  /* o uso informado pela guarnição vai para a ficha da arma (ultUso), para não depender do histórico carregado */
  function sincUsos() { for (const a of ARM) { const u = ultUso(a); if (u && u > (a.ultUso || 0)) db.collection("armamentos").doc(a.id).set({ ultUso: u }, { merge: true }).catch(() => { }); } }

  function guSelect() {
    const el = $("#arGu"); if (!el) return; const v = el.value;
    el.innerHTML = '<option value="">Escolha a guarnição…</option>' + GUD.sort((a, b) => String(a.vtr).localeCompare(String(b.vtr), "pt", { numeric: true })).map(g => `<option value="${esc(g.id)}">VTR ${esc(g.vtr || "—")} · ${esc(g.tipo || "")}${g.setor ? " · " + esc(g.setor) : ""} · Cmt ${esc(g.comandante || "—")}${g.cautelaArm ? " (já tem cautela)" : ""}</option>`).join("");
    el.value = v;
  }
  function render() { if (!$("#arSub")) return; renderEscolha(); renderAbertas(); renderArm(); renderLim(); const nU = ARM.filter(a => limpeza(a).bloq).length, nV = ARM.filter(a => ["venc", "uso"].includes(limpeza(a).k)).length; $("#arNC").textContent = CAU.filter(c => c.status === "aberta").length ? `(${CAU.filter(c => c.status === "aberta").length})` : ""; $("#arNL").textContent = nV ? `(${nV})` : ""; const b = $("#nArm"); if (b) b.textContent = nU || ""; }

  function renderEscolha() {
    const q = slug($("#arBusca").value || ""), abertos = new Set(CAU.filter(c => c.status === "aberta").flatMap(c => (c.armas || []).map(x => x.id)));
    const L = ARM.filter(a => a.situacao !== "baixado" && (!q || slug(a.numero).includes(q)));
    const grupos = {}; L.forEach(a => (grupos[a.tipo] = grupos[a.tipo] || []).push(a));
    $("#arEscolha").innerHTML = ARM.length ? Object.entries(grupos).sort((a, b) => ordTipo(a[0]) - ordTipo(b[0])).map(([t, as]) => `<div style="margin:6px 0 2px;font-weight:800">${esc(t)} <span class="mut" style="font-weight:400">(${as.filter(a => !abertos.has(a.id) && a.situacao === "reserva").length} na reserva)</span></div><div style="display:flex;flex-wrap:wrap;gap:5px">${as.map(a => {
      const l = limpeza(a), fora = abertos.has(a.id) || a.situacao !== "reserva" || l.bloq, mot = abertos.has(a.id) ? "cautelado" : a.situacao !== "reserva" ? SIT[a.situacao] : l.bloq ? "usado: limpar" : "";
      return `<button class="sm${sel.has(a.id) ? " pri" : ""}" data-ars="${esc(a.id)}" ${fora ? "disabled" : ""} title="${esc(fora ? mot : l.txt)}" style="${fora ? "opacity:.45;text-decoration:line-through" : (l.k === "venc" ? "border-color:#d93025" : "")}">${esc(a.numero)}${fora ? " · " + esc(mot) : ""}</button>`;
    }).join("")}</div>`).join("") : '<p class="mut">Nenhum armamento cadastrado. Importe a relação na sub-aba "Importar / configurar".</p>';
    const S = ARM.filter(a => sel.has(a.id));
    $("#arSel").innerHTML = S.length ? `<b>Selecionados (${S.length}):</b> ${S.map(a => `<span class="chip">${esc(a.tipo)} ${esc(a.numero)}${limpeza(a).k === "venc" ? " ⚠ limpeza vencida" : ""}</span>`).join(" ")}` : '<span class="mut">Toque nos números para selecionar os armamentos cautelados.</span>';
  }
  function renderAbertas() {
    const usosDe = c => USOS.filter(u => u.cautelaId === c.id);
    const lin = (c, dev) => { const us = usosDe(c); return `<tr><td><b>VTR ${esc(c.vtr || "—")}</b><div class="mut" style="font-size:12px">${esc(c.tipoGu || "")} · Cmt ${esc(c.cmt || "—")}</div></td><td>${(c.armas || []).map(a => { const u = us.filter(x => x.armaId === a.id); return `<div>${esc(a.tipo)} <b>${esc(a.numero)}</b>${u.length ? ` <b style="color:#ffb3b5">• USO ${u.map(x => hm(x.t)).join(", ")}</b>` : ""}</div>`; }).join("")}${us.filter(u => u.obs).map(u => `<div class="mut" style="font-size:12px">${esc(u.nome)}: ${esc(u.obs)}</div>`).join("")}</td><td>${dh(c.cauteladoEm)}<div class="mut" style="font-size:12px">${esc(c.cauteladoPor || "")}</div></td><td>${dev ? `${dh(c.devolvidoEm)}<div class="mut" style="font-size:12px">${esc(c.devolvidoPor || "")}</div>` : `<button class="sm ok" data-ardev="${esc(c.id)}">Devolução</button> <button class="sm" data-arimp="${esc(c.id)}">Imprimir</button>`}</td></tr>`; };
    const cab = dev => `<table><thead><tr><th>Guarnição</th><th>Armamentos</th><th>Cautela</th><th>${dev ? "Devolução" : ""}</th></tr></thead><tbody>`;
    const A = CAU.filter(c => c.status === "aberta").sort((a, b) => b.cauteladoEm - a.cauteladoEm), D = CAU.filter(c => c.status === "devolvida").sort((a, b) => b.devolvidoEm - a.devolvidoEm);
    $("#arAbertas").innerHTML = A.length ? cab(false) + A.map(c => lin(c, false)).join("") + "</tbody></table>" : '<p class="mut">Nenhuma cautela aberta.</p>';
    $("#arDev").innerHTML = D.length ? cab(true) + D.map(c => lin(c, true)).join("") + "</tbody></table>" : '<p class="mut">Nenhuma.</p>';
  }
  function filtArm() { const t = $("#arFT").value, s = $("#arFS").value, n = slug($("#arFN").value || ""); return ARM.filter(a => (!t || a.tipo === t) && (!s || a.situacao === s) && (!n || slug(a.numero).includes(n))); }
  function renderArm() {
    const L = filtArm(), cont = {}; ARM.forEach(a => { cont[a.tipo] = cont[a.tipo] || { t: 0, r: 0 }; cont[a.tipo].t++; if (a.situacao === "reserva") cont[a.tipo].r++; });
    $("#arResumo").innerHTML = Object.entries(cont).sort((a, b) => ordTipo(a[0]) - ordTipo(b[0])).map(([t, c]) => `${esc(t)}: <b>${c.t}</b> (${c.r} na reserva)`).join(" • ") + (ARM.length ? ` • Total: <b>${ARM.length}</b>` : "");
    $("#arList").innerHTML = L.length ? `<table><thead><tr><th>Tipo</th><th>Numeração</th><th>Situação</th><th>Limpeza</th><th></th></tr></thead><tbody>${L.map(a => { const l = limpeza(a), c = CAU.find(x => x.status === "aberta" && (x.armas || []).some(y => y.id === a.id)); return `<tr><td>${esc(a.tipo)}</td><td><b>${esc(a.numero)}</b></td><td>${c ? `Cautelado – VTR ${esc(c.vtr)}` : esc(SIT[a.situacao] || a.situacao)}${a.obs ? `<div class="mut" style="font-size:12px">${esc(a.obs)}</div>` : ""}</td><td style="color:${l.cor}">${esc(l.txt)}</td><td><select class="sm" data-arsit="${esc(a.id)}" ${c ? "disabled" : ""} style="width:auto">${Object.entries(SIT).filter(([k]) => k !== "cautelado" || c).map(([k, v]) => `<option value="${k}"${a.situacao === k ? " selected" : ""}>${v}</option>`).join("")}</select></td></tr>`; }).join("")}</tbody></table>` : '<p class="mut">Nenhum armamento no filtro.</p>';
  }
  function renderLim() {
    const f = $("#arLF").value, L = ARM.filter(a => a.situacao !== "baixado" && (!f || ["uso", "venc", "sem"].includes(limpeza(a).k))).sort((a, b) => { const o = { uso: 0, venc: 1, sem: 2, perto: 3, ok: 4 }; return o[limpeza(a).k] - o[limpeza(b).k] || ordArm(a, b); });
    $("#arLList").innerHTML = L.length ? `<table><thead><tr><th><input type="checkbox" id="arLTodos" aria-label="Marcar todos"></th><th>Tipo</th><th>Numeração</th><th>Situação da limpeza</th></tr></thead><tbody>${L.map(a => { const l = limpeza(a); return `<tr><td><input type="checkbox" data-arl="${esc(a.id)}"></td><td>${esc(a.tipo)}</td><td><b>${esc(a.numero)}</b></td><td style="color:${l.cor};font-weight:700">${esc(l.txt)}</td></tr>`; }).join("")}</tbody></table>` : '<p class="mut">Nenhum armamento precisa de limpeza agora.</p>';
    const t = $("#arLTodos"); if (t) t.onchange = () => document.querySelectorAll("[data-arl]").forEach(x => x.checked = t.checked);
    $("#arLHist").innerHTML = LIMP.length ? `<table><thead><tr><th>Data</th><th>Armamento</th><th>Motivo</th><th>Responsável</th><th>Obs.</th></tr></thead><tbody>${LIMP.slice(0, 80).map(l => `<tr><td>${dataBR(l.data)}</td><td>${esc(l.tipo)} <b>${esc(l.numero)}</b></td><td>${l.motivo === "uso" ? "Após uso" : "Periódica"}</td><td>${esc(l.por || "")}</td><td>${esc(l.obs || "")}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhuma limpeza registrada.</p>';
  }

  function brasao() { return new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; c.getContext("2d").drawImage(i, 0, 0); try { r(c.toDataURL("image/png")); } catch (_) { r(""); } }; i.onerror = () => r(""); i.src = "img/brasao_gm.png?v=1"; }); }
  function imprimir(titulo, corpo) {
    const w = window.open("", "_blank"); if (!w) return;
    brasao().then(br => { w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:A4;margin:14mm}body{font:11pt Calibri,Carlito,Arial,sans-serif;color:#222}.cab{text-align:center;line-height:1.35}.cab img{width:22mm;display:block;margin:0 auto 4px}h1{font-size:14pt;margin:8px 0 10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:4px 6px;font-size:10.5pt;text-align:left}th{background:#eee}.ass{margin-top:30px;display:flex;gap:40px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:10pt}.rod{margin-top:16px;text-align:center;font-size:9.5pt;color:#555}</style></head><body><div class="cab">${br ? `<img src="${br}">` : ""}<div>Guarda Municipal de Itajaí</div><div>Diretoria Operacional</div></div><h1>${esc(titulo)}</h1>${corpo}<div class="rod">Documento de controle interno – uso restrito</div><script>window.onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); });
  }

  function ligar() {
    $("#arSub").onclick = e => { const b = e.target.closest("[data-as]"); if (!b) return; aba = b.dataset.as; document.querySelectorAll("#arSub button").forEach(x => x.classList.toggle("on", x === b)); ["cau", "arm", "lim", "imp"].forEach(k => $("#as-" + k).hidden = k !== aba); render(); };
    $("#arBusca").oninput = renderEscolha;
    $("#arEscolha").onclick = e => { const b = e.target.closest("[data-ars]"); if (!b || b.disabled) return; const id = b.dataset.ars; sel.has(id) ? sel.delete(id) : sel.add(id); renderEscolha(); };
    $("#arCautelar").onclick = async () => {
      const gid = $("#arGu").value, g = GUD.find(x => x.id === gid), S = ARM.filter(a => sel.has(a.id));
      if (!g) { $("#arErr").textContent = "Escolha a guarnição."; return; } if (!S.length) { $("#arErr").textContent = "Selecione pelo menos um armamento."; return; }
      const bloq = S.filter(a => limpeza(a).bloq || a.situacao !== "reserva"); if (bloq.length) { $("#arErr").textContent = "Não pode cautelar: " + bloq.map(a => a.numero).join(", ") + "."; return; }
      if (g.cautelaArm && CAU.some(c => c.id === g.cautelaArm && c.status === "aberta")) { $("#arErr").textContent = `A VTR ${g.vtr} já tem cautela aberta. Faça a devolução antes ou registre os armamentos a mais nela depois da devolução.`; return; }
      $("#arErr").textContent = "Gravando…";
      try {
        const ref = db.collection("cautelasArm").doc(), b = db.batch();
        b.set(ref, { data: hoje(), guarnicaoId: g.id, vtr: g.vtr || "", tipoGu: g.tipo || "", setor: g.setor || "", cmt: g.comandante || "", motorista: g.motorista || "", patrulheiros: g.patrulheiros || [], armas: S.map(a => ({ id: a.id, tipo: a.tipo, numero: a.numero })), status: "aberta", cauteladoPor: guerraME(), cauteladoUid: ME.uid, cauteladoEm: Date.now() });
        S.forEach(a => b.set(db.collection("armamentos").doc(a.id), { situacao: "cautelado", cautelaId: ref.id }, { merge: true }));
        b.set(db.collection("guarnicoes").doc(g.id), { cautelaArm: ref.id }, { merge: true });
        await b.commit(); sel.clear(); $("#arErr").innerHTML = `<span class="okmsg">Cautela registrada para a VTR ${esc(g.vtr)}.</span>`; render();
      } catch (e) { $("#arErr").textContent = "Erro: " + (e.code || e.message); }
    };
    $("#arAbertas").onclick = async e => {
      const d = e.target.closest("[data-ardev]"), p = e.target.closest("[data-arimp]");
      if (p) { const c = CAU.find(x => x.id === p.dataset.arimp); if (c) imprimirCautela(c); }
      if (!d) return; const c = CAU.find(x => x.id === d.dataset.ardev); if (!c) return;
      const us = USOS.filter(u => u.cautelaId === c.id), usadas = new Set(us.map(u => u.armaId));
      if (!confirm(`Registrar a devolução dos armamentos da VTR ${c.vtr}?${usadas.size ? `\n\nCom uso informado: ${c.armas.filter(a => usadas.has(a.id)).map(a => a.numero).join(", ")}. Esses ficam bloqueados até registrar a limpeza.` : ""}`)) return;
      try {
        const b = db.batch();
        b.set(db.collection("cautelasArm").doc(c.id), { status: "devolvida", devolvidoPor: guerraME(), devolvidoEm: Date.now(), usos: us.map(u => ({ armaId: u.armaId, numero: u.numero, t: u.t, nome: u.nome, obs: u.obs || "" })) }, { merge: true });
        c.armas.forEach(a => b.set(db.collection("armamentos").doc(a.id), { situacao: "reserva", cautelaId: null, ...(usadas.has(a.id) ? { ultUso: Math.max(...us.filter(u => u.armaId === a.id).map(u => u.t)) } : {}) }, { merge: true }));
        if (c.guarnicaoId) b.set(db.collection("guarnicoes").doc(c.guarnicaoId), { cautelaArm: null }, { merge: true });
        await b.commit();
      } catch (er) { alert("Erro: " + (er.code || er.message)); }
    };
    ["arFT", "arFS"].forEach(i => $("#" + i).onchange = renderArm); $("#arFN").oninput = renderArm; $("#arLF").onchange = renderLim;
    $("#arList").onchange = async e => { const s = e.target.closest("[data-arsit]"); if (!s) return; try { await db.collection("armamentos").doc(s.dataset.arsit).set({ situacao: s.value }, { merge: true }); } catch (er) { alert("Erro: " + (er.code || er.message)); } };
    $("#arImp").onclick = () => { const L = filtArm(); imprimir("Relação de armamentos – situação em " + new Date().toLocaleDateString("pt-BR"), `<table><thead><tr><th>Tipo</th><th>Numeração</th><th>Situação</th><th>Limpeza</th></tr></thead><tbody>${L.map(a => { const c = CAU.find(x => x.status === "aberta" && (x.armas || []).some(y => y.id === a.id)); return `<tr><td>${esc(a.tipo)}</td><td>${esc(a.numero)}</td><td>${c ? "Cautelado – VTR " + esc(c.vtr) : esc(SIT[a.situacao] || "")}</td><td>${esc(limpeza(a).txt)}</td></tr>`; }).join("")}</tbody></table>`); };
    $("#arNovo").onclick = async () => { const t = $("#arNT").value.trim(), n = $("#arNN").value.trim().toUpperCase(); if (!t || !n) { $("#arNErr").textContent = "Informe tipo e numeração."; return; } const id = idArma(t, n); if (ARM.some(a => a.id === id)) { $("#arNErr").textContent = "Esse armamento já está cadastrado."; return; } try { await db.collection("armamentos").doc(id).set({ tipo: t, numero: n, situacao: "reserva", criadoEm: Date.now(), criadoPor: guerraME() }); $("#arNN").value = ""; $("#arNErr").innerHTML = '<span class="okmsg">Cadastrado.</span>'; } catch (e) { $("#arNErr").textContent = "Erro: " + (e.code || e.message); } };
    $("#arLimpar").onclick = async () => {
      const ids = [...document.querySelectorAll("[data-arl]:checked")].map(x => x.dataset.arl), data = $("#arLData").value || hoje(), por = $("#arLPor").value.trim(), obs = $("#arLObs").value.trim();
      if (!ids.length) { alert("Marque os armamentos limpos."); return; } if (!por) { alert("Informe o responsável pela limpeza."); return; }
      const t = new Date(data + "T12:00:00").getTime(), agora = Date.now(), tl = data === hoje() ? agora : t;
      try { const b = db.batch(); ids.forEach(id => { const a = ARM.find(x => x.id === id); if (!a) return; const mot = limpeza(a).k === "uso" ? "uso" : "periodica"; b.set(db.collection("armamentos").doc(id), { ultLimpeza: data, ultLimpezaT: tl }, { merge: true }); b.set(db.collection("armLimpezas").doc(), { armaId: id, tipo: a.tipo, numero: a.numero, data, por, obs, motivo: mot, t: agora, registradoPor: guerraME() }); }); await b.commit(); $("#arLObs").value = ""; } catch (e) { alert("Erro: " + (e.code || e.message)); }
    };
    let PREV = null;
    $("#arArq").onchange = async () => {
      const f = $("#arArq").files[0]; if (!f) return; $("#arImpOk").hidden = true;
      try { const j = JSON.parse(await f.text()), L = (Array.isArray(j) ? j : j.armamentos || []).map(x => ({ tipo: String(x.tipo || "").trim(), numero: String(x.numero || "").trim().toUpperCase() })).filter(x => x.tipo && x.numero);
        const novos = L.filter(x => !ARM.some(a => a.id === idArma(x.tipo, x.numero))), cont = {}; L.forEach(x => cont[x.tipo] = (cont[x.tipo] || 0) + 1);
        PREV = novos; $("#arPrev").innerHTML = `<b>${L.length}</b> armamentos no arquivo (${Object.entries(cont).map(([t, n]) => `${esc(t)}: ${n}`).join(" • ")}). <b>${novos.length}</b> novos; ${L.length - novos.length} já cadastrados.`; $("#arImpOk").hidden = !novos.length;
      } catch (e) { $("#arPrev").textContent = "Arquivo inválido: " + e.message; }
    };
    $("#arImpOk").onclick = async () => { if (!PREV) return; $("#arImpOk").disabled = true; try { for (let i = 0; i < PREV.length; i += 400) { const b = db.batch(); PREV.slice(i, i + 400).forEach(x => b.set(db.collection("armamentos").doc(idArma(x.tipo, x.numero)), { tipo: x.tipo, numero: x.numero, situacao: "reserva", criadoEm: Date.now(), criadoPor: guerraME() })); await b.commit(); } $("#arPrev").innerHTML = `<span class="okmsg">${PREV.length} armamentos gravados.</span>`; $("#arImpOk").hidden = true; $("#arArq").value = ""; PREV = null; } catch (e) { $("#arPrev").textContent = "Erro: " + (e.code || e.message); } $("#arImpOk").disabled = false; };
    $("#arDiasOk").onclick = async () => { const d = +String($("#arDias").value).replace(/\D/g, ""); if (!d) { $("#arCfgErr").textContent = "Informe os dias."; return; } try { await db.collection("armConfig").doc("geral").set({ dias: d }, { merge: true }); $("#arCfgErr").innerHTML = '<span class="okmsg">Salvo.</span>'; } catch (e) { $("#arCfgErr").textContent = "Erro: " + (e.code || e.message); } };
  }
  function imprimirCautela(c) {
    imprimir(`Cautela de armamento – VTR ${c.vtr} – ${dataBR(c.data)}`, `<p><b>Guarnição:</b> ${esc(c.tipoGu || "")}${c.setor ? " – " + esc(c.setor) : ""}<br><b>Comandante:</b> ${esc(c.cmt || "")}${c.motorista ? ` • <b>Motorista:</b> ${esc(c.motorista)}` : ""}${(c.patrulheiros || []).length ? ` • <b>Patrulheiros:</b> ${c.patrulheiros.map(esc).join(", ")}` : ""}<br><b>Cautelado por:</b> ${esc(c.cauteladoPor || "")} em ${dh(c.cauteladoEm)}</p>
<table><thead><tr><th>#</th><th>Tipo</th><th>Numeração</th><th>Uso na via</th></tr></thead><tbody>${(c.armas || []).map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.tipo)}</td><td>${esc(a.numero)}</td><td>${USOS.some(u => u.cautelaId === c.id && u.armaId === a.id) ? "SIM" : ""}</td></tr>`).join("")}</tbody></table>
<div class="ass"><div>Supervisão</div><div>Comandante da guarnição</div></div>`);
  }
  return { iniciar, pode, limpeza };
})();

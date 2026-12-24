/* Almoxarifado – aba da Central (Supervisão, Coordenação, Diretoria e Adm.).
   Estoque de materiais e uniformes da GM e cautela no nome do GM, que confirma o recebimento no app.
   Este arquivo é público: os dados (estoque, notas e cautelas) ficam só no Firestore.
   Coleções: almoxItens (estoque por item e tamanho), almoxCautelas (cautelas no nome do GM), almoxMov (movimentações). */
window.GMI_ALMOX = (function () {
  const $ = s => document.querySelector(s), esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PODE = ["comando", "coordenacao", "diretoria", "supervisao"];
  const CATS = ["Uniforme", "Boné", "Distintivo", "Meia", "Equipamento", "Outro"];
  const ORD_TAM = ["PP", "P", "M", "G", "GG", "XG", "XGG", "EXG"];
  /* kit por GM (decisão da gestão em 22/12/2026): ao selecionar, já entra a quantidade padrão.
     Os demais materiais também podem ser cautelados (entram com 1 e a Supervisão ajusta). */
  const KIT = [
    { k: "combat", rot: "Combat shirt", re: /combat/i, q: 2 },
    { k: "calca", rot: "Calça", re: /cal[çc]a/i, q: 2 },
    { k: "cob", rot: "Cobertura (boné)", re: /bon[ée]/i, q: 2 },
    { k: "dist", rot: "Distintivo de graduação (gola)", re: /^distintivo/i, q: 2 },
    { k: "band", rot: "Bandeira de gola", re: /bandeira/i, q: 2 },
    { k: "meia", rot: "Meia", re: /meia/i, q: 2 },
    { k: "cinto", rot: "Cinto (preto Grayman)", re: /cinto preto grayman/i, q: 1 }
  ];
  const kitDe = item => KIT.find(x => x.re.test(item || "")) || null;
  let db = null, ME = null, IT = [], CAU = [], GMS = [], NGM = [], iniciado = false, sel = {}, PREV = null;
  const dl = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const hoje = () => dl(new Date());
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const slug = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "").toUpperCase();
  const idItem = (item, tam) => (slug(item).slice(0, 60) + "_" + slug(tam || "UNICO")).slice(0, 80);
  const chave = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^\s*gm\.?\s+/, "").replace(/\s+/g, " ").trim();
  const guerraDe = n => { const k = chave(n), p = NGM.find(x => chave(x.n) === k); return p ? p.g : "GM " + n; };
  const ordTam = (a, b) => { const i = ORD_TAM.indexOf(a), j = ORD_TAM.indexOf(b); if (i >= 0 && j >= 0) return i - j; if (!isNaN(+a) && !isNaN(+b)) return +a - +b; return String(a).localeCompare(String(b), "pt", { numeric: true }); };
  const ordIt = (a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || a.item.localeCompare(b.item, "pt") || ordTam(a.tam, b.tam);
  const pode = me => !!me && PODE.includes(me.role);
  const guerraME = () => guerraDe(ME.nome);
  /* AUDITORIA (para sempre): toda gravação no almoxarifado vai no mesmo lote/transação com um registro em almoxLog,
     que ninguém altera nem apaga. As regras só aceitam a gravação com _log = id de um registro novo criado junto. */
  function aud(w, acao, info) {
    const r = db.collection("almoxLog").doc();
    w.set(r, Object.assign({ acao, uid: ME.uid, por: guerraME(), porNome: ME.nome || "", perfil: ME.role || "", t: Date.now(), em: firebase.firestore.FieldValue.serverTimestamp() }, info || {}));
    return r.id;
  }
  const abertas = () => CAU.filter(c => c.status === "aguardando" || c.status === "confirmada" || c.status === "entregue");
  const itensTxt = c => (c.itens || []).map(x => `${x.qtd}× ${x.item}${x.tam && x.tam !== "Único" ? " (" + x.tam + ")" : ""}`);
  const ST = { aguardando: "Aguardando o ok do GM no app", confirmada: "✓ GM deu ok – pode entregar", entregue: "Entregue ao GM", devolvida: "Devolvida", cancelada: "Cancelada" };
  /* aviso na tela da Supervisão quando o GM dá o ok */
  function aviso(t) { let d = document.getElementById("gmiAviso"); if (!d) { d = document.createElement("div"); d.id = "gmiAviso"; d.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:3000;max-width:380px;background:#11683a;color:#fff;border-radius:14px;padding:14px 16px;font-weight:700;box-shadow:0 8px 30px rgba(0,0,0,.35);cursor:pointer"; d.onclick = () => d.remove(); document.body.appendChild(d); } d.textContent = t; clearTimeout(d._t); d._t = setTimeout(() => d.remove(), 12000); }
  let jaVisto = null;

  function html() {
    return `<h2>Almoxarifado</h2><div class="vsub" id="alSub"><button data-al="cau" class="on">Cautelar <b id="alNC"></b></button><button data-al="est">Estoque</button><button data-al="his">Cautelas por GM</button><button data-al="aud">Auditoria</button><button data-al="imp">Entrada / importar</button></div>
<div id="al-cau">
  <p class="mut" style="margin-top:4px">A Supervisão cautela no nome do GM e ele confirma o recebimento no aplicativo. O estoque baixa na hora da cautela. Itens do kit já entram com a quantidade padrão: combat shirt (2), calça (2), cobertura (2), distintivo de graduação de gola (2), bandeira de gola (2), meia (2) e cinto (1). Os demais entram com 1.</p>
  <div class="card"><div class="g2"><div><label for="alGm">GM que recebe</label><select id="alGm"></select></div><div><label for="alBusca">Procurar material</label><input id="alBusca" placeholder="Ex.: camisa, boné, M, 42…" autocomplete="off"></div></div>
    <div id="alKit" style="margin-top:8px"></div>
    <div id="alEscolha" style="max-height:340px;overflow:auto;margin-top:8px"></div>
    <div id="alSel" style="margin:10px 0"></div><label for="alObs">Observação (opcional)</label><input id="alObs"><div class="err" id="alErr"></div>
    <div class="acts"><button class="pri" id="alCautelar">Registrar cautela</button></div></div>
  <h3>Cautelas recentes</h3><div id="alAbertas"></div>
</div>
<div id="al-est" hidden>
  <div class="acts"><select id="alFC" style="width:auto"><option value="">Todas as categorias</option>${CATS.map(c => `<option>${c}</option>`).join("")}</select><input id="alFN" placeholder="Procurar" style="width:200px"><button id="alImpEst">Imprimir estoque</button></div>
  <div id="alResumo" class="mut" style="margin:6px 0"></div><div id="alList"></div>
</div>
<div id="al-his" hidden>
  <div class="g3"><div><label for="alHGm">GM</label><select id="alHGm"></select></div><div><label for="alHDe">De</label><input id="alHDe" type="date"></div><div><label for="alHAte">Até</label><input id="alHAte" type="date"></div></div>
  <div class="acts"><button id="alHImp">Imprimir</button><button id="alHCsv">Baixar planilha (Excel)</button><span class="mut" style="font-size:12px">Escolha “Todos os GMs” para ver e imprimir o que cada um pegou.</span></div>
  <div id="alHList" style="margin-top:8px"></div>
</div>
<div id="al-aud" hidden>
  <p class="mut" style="margin-top:4px">Registro permanente de tudo o que acontece no almoxarifado: entradas, cautelas, confirmações do GM, entregas, devoluções, cancelamentos e ajustes de estoque. Cada registro guarda quem fez, o horário do servidor e o que mudou. <b>Ninguém altera nem apaga</b> (nem o Adm).</p>
  <div class="g3"><div><label for="alADe">De</label><input id="alADe" type="date"></div><div><label for="alAAte">Até</label><input id="alAAte" type="date"></div><div><label for="alAN">Material, GM ou ação</label><input id="alAN" placeholder="ex.: gandola, Mendes, ajuste"></div></div>
  <div class="acts"><button class="pri" id="alABusca">Buscar</button><button id="alAImp">Imprimir</button></div>
  <div id="alATot" class="mut" style="margin:8px 0"></div><div id="alAList"></div>
</div>
<div id="al-imp" hidden>
  <div class="card"><h3 style="margin-top:0">Importar entrada de material (arquivo .json)</h3><p class="mut">Use o arquivo de entrada preparado a partir das notas fiscais (fica fora do GitHub). Uma nota já importada não soma de novo.</p>
    <input type="file" id="alArq" accept=".json,application/json"><div id="alPrev" style="margin-top:8px"></div><div class="acts"><button class="pri" id="alImpOk" hidden>Dar entrada no estoque</button></div></div>
  <div class="card"><h3 style="margin-top:0">Entrada manual</h3>
    <div class="g3"><div><label for="alNC2">Categoria</label><select id="alNC2">${CATS.map(c => `<option>${c}</option>`).join("")}</select></div><div><label for="alNI">Material</label><input id="alNI" list="alItensL" placeholder="Ex.: Camisa Combat GM Itajaí"><datalist id="alItensL"></datalist></div><div><label for="alNT">Tamanho</label><input id="alNT" placeholder="P, M, G, 42… ou Único"></div></div>
    <div class="g3"><div><label for="alNQ">Quantidade</label><input id="alNQ" inputmode="numeric"></div><div><label for="alNNf">Nota fiscal / origem</label><input id="alNNf" placeholder="Ex.: NF 1234"></div><div style="display:flex;align-items:flex-end"><button id="alNOk">Dar entrada</button></div></div><div class="err" id="alNErr"></div></div>
</div>`;
  }

  /* ---- tela de auditoria ---- */
  const ACAO = { entrada: "Entrada no estoque", cautela: "Cautela registrada", confirmacao_gm: "GM confirmou o recebimento", entrega: "Entrega ao GM", devolucao: "Devolução", cancelamento: "Cautela cancelada", ajuste: "Ajuste de estoque" };
  let AUD = null;
  const quando = x => { const ms = x.em && x.em.toMillis ? x.em.toMillis() : x.t; return ms ? new Date(ms).toLocaleString("pt-BR") : ""; };
  const audTxt = x => { const p = []; if (x.gm) p.push(/^gm\b/i.test(x.gm) ? x.gm : "GM " + x.gm);
    if ((x.itens || []).length) p.push(x.itens.map(i => `${i.qtd != null ? i.qtd + "× " : ""}${i.item || ""}${i.tam && i.tam !== "Único" ? " " + i.tam : ""}${i.voltou != null ? " (voltou " + i.voltou + ")" : ""}`).join(", "));
    if (x.item) p.push(`${x.item}${x.tam && x.tam !== "Único" ? " " + x.tam : ""}`); if (x.acao === "entrada") p.push(`+${x.qtd}${x.nf ? " • NF " + x.nf : ""} (estoque antes: ${x.estoqueAntes})`);
    if (x.acao === "ajuste") p.push(`de ${x.de} para ${x.para}`); if (x.motivo) p.push("motivo: " + x.motivo); if (x.obs) p.push("obs.: " + x.obs); return p.join(" • "); };
  async function buscarAud() {
    if (!$("#alADe").value) { $("#alADe").value = dl(new Date(Date.now() - 7 * 864e5)); $("#alAAte").value = hoje(); }
    const de = new Date($("#alADe").value + "T00:00:00").getTime(), ate = new Date(($("#alAAte").value || hoje()) + "T23:59:59").getTime();
    $("#alATot").textContent = "Buscando…";
    try { const q = await db.collection("almoxLog").where("t", ">=", de).where("t", "<=", ate).orderBy("t", "desc").limit(2000).get(); AUD = q.docs.map(d => ({ id: d.id, ...d.data() })); renderAud(); }
    catch (e) { $("#alATot").textContent = "Sem acesso à auditoria (" + (e.code || e.message) + ")."; }
  }
  const audFilt = () => { const f = chave($("#alAN").value || ""); return (AUD || []).filter(x => !f || chave([ACAO[x.acao] || x.acao, x.por, x.gm, audTxt(x)].join(" ")).includes(f)); };
  function renderAud() {
    const L = audFilt(); $("#alATot").textContent = `${L.length} registro(s)${AUD && AUD.length >= 2000 ? " (mostrando os 2000 mais recentes; diminua o período)" : ""}.`;
    $("#alAList").innerHTML = L.length ? `<table><thead><tr><th>Quando</th><th>Ação</th><th>Quem</th><th>Detalhes</th></tr></thead><tbody>${L.map(x => `<tr><td style="white-space:nowrap">${esc(quando(x))}</td><td>${esc(ACAO[x.acao] || x.acao)}</td><td>${esc(x.por || "")}</td><td style="font-size:12.5px">${esc(audTxt(x))}<div class="mut" style="font-size:11px">registro ${esc(x.id)}</div></td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhum registro no período.</p>';
  }
  function iniciar(o) {
    db = o.db; ME = o.ME; const tab = $("#tabAlm"); if (tab) tab.hidden = !pode(ME);
    if (!pode(ME) || iniciado) return; iniciado = true;
    $("#t-alm").innerHTML = html(); ligar();
    db.collection("almoxItens").onSnapshot(q => { IT = q.docs.map(d => ({ id: d.id, ...d.data() })).sort(ordIt); render(); }, e => { $("#alEscolha").innerHTML = `<p class="mut">Sem acesso ao almoxarifado (${esc(e.code || e.message)}).</p>`; });
    db.collection("almoxCautelas").orderBy("criadoEm", "desc").limit(400).onSnapshot(q => { CAU = q.docs.map(d => ({ id: d.id, ...d.data() }));
      const conf = new Set(CAU.filter(c => c.status === "confirmada").map(c => c.id)); if (jaVisto) for (const c of CAU) if (conf.has(c.id) && !jaVisto.has(c.id)) aviso(`✓ ${c.gm} deu ok nos materiais do almoxarifado – pode entregar.`); jaVisto = conf; render(); }, () => { });
    db.collection("config").doc("nomesGM").get().catch(() => null).then(x => { NGM = x && x.exists ? (x.data().lista || []) : []; return db.collection("users").get(); })
      .then(s => { GMS = s.docs.map(x => ({ uid: x.id, ...x.data() })).filter(u => u.nome && !["pendente", "inativo"].includes(u.role)).map(u => ({ uid: u.uid, nome: u.nome, matricula: u.matricula || "", guerra: guerraDe(u.nome) })).sort((a, b) => a.guerra.localeCompare(b.guerra, "pt")); gmSel(); }).catch(() => { });
  }
  function gmSel() {
    for (const id of ["alGm", "alHGm"]) { const el = $("#" + id); if (!el) continue; const v = el.value; el.innerHTML = '<option value="">Escolha o GM…</option>' + (id === "alHGm" ? '<option value="*">Todos os GMs</option>' : "") + GMS.map(g => `<option value="${esc(g.uid)}">${esc(g.guerra)} – ${esc(g.nome)}</option>`).join(""); el.value = v; }
  }
  function render() { if (!$("#alSub")) return; renderEscolha(); renderAbertas(); renderEst(); renderHis(); const n = CAU.filter(c => c.status === "confirmada").length, na = CAU.filter(c => c.status === "aguardando").length; $("#alNC").textContent = n ? `(${n} para entregar)` : na ? `(${na} aguardando)` : ""; const bt = $("#nAlm"); if (bt) bt.textContent = n || ""; $("#alItensL").innerHTML = [...new Set(IT.map(i => i.item))].map(i => `<option value="${esc(i)}">`).join(""); }

  /* ---------- cautelar ---------- */
  function grupos(L) { const g = {}; for (const i of L) { const k = i.cat + "|" + i.item; (g[k] = g[k] || { cat: i.cat, item: i.item, obs: i.obs, tams: [] }).tams.push(i); } return Object.values(g); }
  function renderEscolha() {
    const q = (String($("#alBusca").value || "")).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const L = IT.filter(i => (!q || (i.item + " " + i.cat + " " + i.tam).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q)));
    $("#alEscolha").innerHTML = IT.length ? grupos(L).sort((a, b) => (kitDe(b.item) ? 1 : 0) - (kitDe(a.item) ? 1 : 0)).map(G => `<div style="margin:8px 0 3px"><b>${esc(G.item)}</b>${kitDe(G.item) ? ` <span style="background:#1FA463;color:#fff;border-radius:8px;padding:1px 7px;font-size:11px;font-weight:800">KIT · ${kitDe(G.item).q}</span>` : ""} <span class="mut" style="font-size:12px">${esc(G.cat)}${G.obs ? " · " + esc(G.obs) : ""}</span></div><div style="display:flex;flex-wrap:wrap;gap:5px">${G.tams.map(i => { const d = i.qtd || 0, s = sel[i.id] || 0; return `<button class="sm${s ? " pri" : ""}" data-als="${esc(i.id)}" ${d - s <= 0 && !s ? "disabled" : ""} title="${d} em estoque">${esc(i.tam === "Único" ? "Unidade" : i.tam)} <span style="opacity:.75">(${d - s})</span>${s ? ` · ${s} sel.` : ""}</button>`; }).join("")}</div>`).join("") || '<p class="mut">Nada encontrado.</p>'
      : '<p class="mut">Estoque vazio. Dê entrada em "Entrada / importar".</p>';
    renderKit();
    const S = Object.entries(sel).filter(([, q]) => q > 0).map(([id, q]) => ({ ...IT.find(i => i.id === id), q })).filter(x => x.id);
    $("#alSel").innerHTML = S.length ? `<b>Itens da cautela:</b><table style="margin-top:4px"><tbody>${S.map(x => `<tr><td>${esc(x.item)}${x.tam !== "Único" ? ` <b>${esc(x.tam)}</b>` : ""}</td><td style="white-space:nowrap"><button class="sm" data-alm="${esc(x.id)}" aria-label="menos">−</button> <b style="display:inline-block;min-width:26px;text-align:center">${x.q}</b> <button class="sm" data-alp="${esc(x.id)}" ${x.q >= (x.qtd || 0) ? "disabled" : ""} aria-label="mais">+</button></td><td><button class="sm" data-alx="${esc(x.id)}" title="Tirar">✕</button></td></tr>`).join("")}</tbody></table>` : '<span class="mut">Toque no tamanho: itens do kit já entram com a quantidade padrão; os demais com 1. Ajuste com − e +.</span>';
  }
  function renderKit() {
    const el = $("#alKit"); if (!el) return; const uid = $("#alGm").value;
    const naSel = {}; for (const [id, q] of Object.entries(sel)) { const i = IT.find(x => x.id === id); const K = i && kitDe(i.item); if (K && q > 0) naSel[K.k] = (naSel[K.k] || 0) + q; }
    const ja = {}; if (uid) for (const c of CAU) if (c.gmUid === uid && ["aguardando", "confirmada", "entregue"].includes(c.status)) for (const x of c.itens || []) { const K = kitDe(x.item); if (K) ja[K.k] = (ja[K.k] || 0) + x.qtd; }
    el.innerHTML = `<div class="mut" style="font-size:12px;margin:2px 0 4px">Kit por GM${uid ? " (o que já recebeu + o que está selecionado)" : ""}:</div><div style="display:flex;flex-wrap:wrap;gap:6px">${KIT.map(K => { const t = (ja[K.k] || 0) + (naSel[K.k] || 0), ok = t >= K.q; return `<span style="border:1.5px solid ${ok ? "#1FA463" : "#5B6478"};border-radius:999px;padding:4px 10px;font-size:12.5px;font-weight:700;color:${ok ? "#7ef0b0" : "inherit"}">${ok ? "✓ " : ""}${esc(K.rot)} ${t}/${K.q}${ja[K.k] ? ` <span style="opacity:.7">(já recebeu ${ja[K.k]})</span>` : ""}</span>`; }).join("")}</div>`;
  }
  function renderAbertas() {
    const L = CAU.filter(c => c.status !== "cancelada").slice(0, 60);
    $("#alAbertas").innerHTML = L.length ? `<table><thead><tr><th>GM</th><th>Materiais</th><th>Cautela</th><th></th></tr></thead><tbody>${L.map(c => `<tr${c.status === "confirmada" ? ' style="background:#123d27"' : ""}><td><b>${esc(c.gm)}</b><div class="mut" style="font-size:12px">${esc(c.gmNome || "")}</div><div style="font-size:12.5px;font-weight:800;color:${c.status === "aguardando" ? "#ffd58a" : c.status === "confirmada" ? "#7ef0b0" : "inherit"}">${ST[c.status] || c.status}</div><div class="mut" style="font-size:11.5px">${c.confirmadoEm ? "ok do GM: " + dh(c.confirmadoEm) : ""}${c.entregueEm ? "<br>entregue: " + dh(c.entregueEm) + (c.entreguePor ? " (" + esc(c.entreguePor) + ")" : "") : ""}${c.status === "devolvida" && c.devolucao ? "<br>devolvida: " + dh(c.devolucao.em) : ""}</div></td><td>${itensTxt(c).map(esc).join("<br>")}${c.obs ? `<div class="mut" style="font-size:12px">${esc(c.obs)}</div>` : ""}${c.devolucao ? `<div class="mut" style="font-size:12px">Devolvido: ${esc(c.devolucao.txt || "")}</div>` : ""}</td><td>${dh(c.criadoEm)}<div class="mut" style="font-size:12px">${esc(c.cauteladoPor || "")}</div></td><td><button class="sm" data-alimp="${esc(c.id)}">Termo</button>${c.status === "aguardando" ? ` <button class="sm" data-alcan="${esc(c.id)}">Cancelar</button>` : ""}${c.status === "confirmada" ? ` <button class="sm ok" data-alent="${esc(c.id)}">Entregar</button>` : ""}${c.status === "confirmada" || c.status === "entregue" ? ` <button class="sm" data-aldev="${esc(c.id)}">Devolução</button>` : ""}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhuma cautela ainda.</p>';
  }
  /* ---------- estoque ---------- */
  function filtEst() { const c = $("#alFC").value, q = String($("#alFN").value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); return IT.filter(i => (!c || i.cat === c) && (!q || (i.item + " " + i.tam).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q))); }
  function renderEst() {
    const L = filtEst(), tot = {}; IT.forEach(i => { tot[i.cat] = tot[i.cat] || { e: 0, d: 0 }; tot[i.cat].e += i.entrada || 0; tot[i.cat].d += i.qtd || 0; });
    $("#alResumo").innerHTML = Object.entries(tot).map(([c, t]) => `${esc(c)}: <b>${t.d}</b> em estoque de ${t.e} recebidos`).join(" • ");
    $("#alList").innerHTML = L.length ? grupos(L).map(G => `<div class="card" style="padding:10px 12px;margin:0 0 8px"><b>${esc(G.item)}</b> <span class="mut" style="font-size:12px">${esc(G.cat)}${G.obs ? " · <span style='color:#ffd58a'>" + esc(G.obs) + "</span>" : ""}</span>
      <table style="margin-top:6px"><thead><tr><th>Tamanho</th><th>Recebidos</th><th>Cautelados</th><th>Em estoque</th><th></th></tr></thead><tbody>${G.tams.map(i => `<tr><td><b>${esc(i.tam)}</b></td><td>${i.entrada || 0}</td><td>${(i.entrada || 0) - (i.qtd || 0) + (i.ajuste || 0)}</td><td><b style="color:${(i.qtd || 0) > 0 ? "#a9ecc6" : "#ffb3b5"}">${i.qtd || 0}</b></td><td><button class="sm" data-alaj="${esc(i.id)}">Ajustar</button></td></tr>`).join("")}${(() => { const e = G.tams.reduce((t, i) => t + (i.entrada || 0), 0), d = G.tams.reduce((t, i) => t + (i.qtd || 0), 0), c = G.tams.reduce((t, i) => t + (i.entrada || 0) - (i.qtd || 0) + (i.ajuste || 0), 0); return `<tr style="border-top:2px solid #5B6478"><td><b>TOTAL</b></td><td><b>${e}</b></td><td><b>${c}</b></td><td><b style="color:#7ef0b0;font-size:15px">${d}</b></td><td></td></tr>`; })()}</tbody></table></div>`).join("") : '<p class="mut">Nada no filtro.</p>';
  }
  /* ---------- por GM ---------- */
  /* cautelas do GM escolhido (ou de todos), no período */
  function hisLista() {
    const uid = $("#alHGm").value, de = $("#alHDe").value, ate = $("#alHAte").value;
    const t0 = de ? new Date(de + "T00:00:00").getTime() : 0, t1 = ate ? new Date(ate + "T23:59:59").getTime() : Infinity;
    return CAU.filter(c => c.status !== "cancelada" && (uid === "*" || c.gmUid === uid) && c.criadoEm >= t0 && c.criadoEm <= t1)
      .sort((a, b) => String(a.gm).localeCompare(String(b.gm), "pt") || a.criadoEm - b.criadoEm);
  }
  const sitTxt = c => (ST[c.status] || c.status).replace("✓ ", "");
  function porGm(L) { const g = {}; for (const c of L) (g[c.gmUid || c.gm] = g[c.gmUid || c.gm] || { gm: c.gm, nome: c.gmNome, mat: c.gmMat, L: [] }).L.push(c); return Object.values(g); }
  function totItens(L) { const t = {}; for (const c of L) for (const x of c.itens || []) { const k = x.item + (x.tam && x.tam !== "Único" ? " (" + x.tam + ")" : ""); t[k] = (t[k] || 0) + x.qtd; } return Object.entries(t).sort((a, b) => a[0].localeCompare(b[0], "pt")).map(([k, q]) => `${q}× ${k}`); }
  function tabelaHis(L, comGm) {
    return `<table><thead><tr>${comGm ? "<th>GM</th>" : ""}<th>Data</th><th>Materiais</th><th>Situação</th><th>Ok do GM</th><th>Entregue</th></tr></thead><tbody>${L.map(c => `<tr>${comGm ? `<td><b>${esc(c.gm)}</b><div class="mut" style="font-size:11.5px">${esc(c.gmNome || "")}</div></td>` : ""}<td>${dh(c.criadoEm)}</td><td>${itensTxt(c).map(esc).join("<br>")}</td><td>${esc(sitTxt(c))}${c.devolucao ? `<div class="mut" style="font-size:11.5px">devolvido: ${esc(c.devolucao.txt || "")}</div>` : ""}</td><td>${c.confirmadoEm ? dh(c.confirmadoEm) : "—"}</td><td>${c.entregueEm ? dh(c.entregueEm) : "—"}</td></tr>`).join("")}</tbody></table>`;
  }
  function renderHis() {
    const uid = $("#alHGm").value; if (!uid) { $("#alHList").innerHTML = '<p class="mut">Escolha um GM ou “Todos os GMs”.</p>'; return; }
    const L = hisLista();
    if (!L.length) { $("#alHList").innerHTML = '<p class="mut">Nenhuma cautela no filtro.</p>'; return; }
    $("#alHList").innerHTML = uid === "*" ? `<p class="mut">${porGm(L).length} GM(s) • ${L.length} cautela(s)</p>` + porGm(L).map(G => `<div class="card" style="padding:10px 12px;margin:0 0 8px"><b>${esc(G.gm)}</b> <span class="mut">${esc(G.nome || "")}${G.mat ? " · " + esc(G.mat) : ""}</span><div style="font-size:12.5px;margin:4px 0 6px"><b>Total:</b> ${totItens(G.L).map(esc).join(" • ")}</div>${tabelaHis(G.L, false)}</div>`).join("")
      : `<div style="font-size:12.5px;margin:0 0 6px"><b>Total:</b> ${totItens(L).map(esc).join(" • ")}</div>` + tabelaHis(L, false);
  }
  function brasao() { return new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; c.getContext("2d").drawImage(i, 0, 0); try { r(c.toDataURL("image/png")); } catch (_) { r(""); } }; i.onerror = () => r(""); i.src = "img/brasao_gm.png?v=1"; }); }
  function imprimir(titulo, corpo) {
    const w = window.open("", "_blank"); if (!w) return;
    brasao().then(br => { w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:A4;margin:14mm}body{font:11pt Calibri,Carlito,Arial,sans-serif;color:#222}.cab{text-align:center;line-height:1.35}.cab img{width:22mm;display:block;margin:0 auto 4px}h1{font-size:14pt;margin:8px 0 10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:4px 6px;font-size:10.5pt;text-align:left}th{background:#eee}.ass{margin-top:40px;display:flex;gap:40px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:10pt}.rod{margin-top:16px;text-align:center;font-size:9.5pt;color:#555}</style></head><body><div class="cab">${br ? `<img src="${br}">` : ""}<div>Guarda Municipal de Itajaí</div><div>Diretoria Operacional</div></div><h1>${esc(titulo)}</h1>${corpo}<div class="rod">Almoxarifado – documento de controle interno</div><script>window.onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); });
  }
  function termo(c) {
    imprimir(`Termo de cautela de material – ${c.gm}`, `<p><b>GM:</b> ${esc(c.gm)} – ${esc(c.gmNome || "")}${c.gmMat ? " – matrícula " + esc(c.gmMat) : ""}<br><b>Cautelado por:</b> ${esc(c.cauteladoPor || "")} em ${dh(c.criadoEm)}<br><b>Ok do GM no aplicativo:</b> ${c.confirmadoEm ? dh(c.confirmadoEm) : "não confirmado"}${c.entregueEm ? `<br><b>Entregue em:</b> ${dh(c.entregueEm)}${c.entreguePor ? " por " + esc(c.entreguePor) : ""}` : ""}</p>
<table><thead><tr><th>#</th><th>Material</th><th>Tamanho</th><th>Quantidade</th></tr></thead><tbody>${(c.itens || []).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.item)}</td><td>${esc(x.tam)}</td><td>${x.qtd}</td></tr>`).join("")}</tbody></table>
${c.obs ? `<p><b>Observação:</b> ${esc(c.obs)}</p>` : ""}<p style="margin-top:14px">Declaro ter recebido os materiais acima, comprometendo-me a zelar por sua guarda e conservação e a devolvê-los quando solicitado.</p>
<div class="ass"><div>Supervisão</div><div>${esc(c.gm)}</div></div>`);
  }

  function ligar() {
    $("#alSub").onclick = e => { const b = e.target.closest("[data-al]"); if (!b) return; document.querySelectorAll("#alSub button").forEach(x => x.classList.toggle("on", x === b)); ["cau", "est", "his", "aud", "imp"].forEach(k => $("#al-" + k).hidden = k !== b.dataset.al); if (b.dataset.al === "aud" && !AUD) buscarAud(); render(); };
    $("#alABusca").onclick = buscarAud; $("#alAN").oninput = () => AUD && renderAud();
    $("#alAImp").onclick = () => { const L = audFilt(); imprimir(`Auditoria do almoxarifado – ${$("#alADe").value.split("-").reverse().join("/")} a ${$("#alAAte").value.split("-").reverse().join("/")}`, `<table><thead><tr><th>Quando</th><th>Ação</th><th>Quem</th><th>Detalhes</th></tr></thead><tbody>${L.map(x => `<tr><td>${esc(quando(x))}</td><td>${esc(ACAO[x.acao] || x.acao)}</td><td>${esc(x.por || "")}</td><td>${esc(audTxt(x))} (registro ${esc(x.id)})</td></tr>`).join("")}</tbody></table>`); };
    $("#alBusca").oninput = renderEscolha; $("#alGm").onchange = renderKit; $("#alFC").onchange = renderEst; $("#alFN").oninput = renderEst; $("#alHGm").onchange = renderHis;
    $("#alEscolha").onclick = e => { const b = e.target.closest("[data-als]"); if (!b || b.disabled) return; const i = IT.find(x => x.id === b.dataset.als); if (!i) return; const s = sel[i.id] || 0, K = kitDe(i.item); if (!s) sel[i.id] = Math.min(K ? K.q : 1, i.qtd || 0); else if (s < (i.qtd || 0)) sel[i.id] = s + 1; renderEscolha(); };
    $("#alSel").onclick = e => { const m = e.target.closest("[data-alm]"), p = e.target.closest("[data-alp]"), x = e.target.closest("[data-alx]");
      if (m) { sel[m.dataset.alm] = Math.max(0, (sel[m.dataset.alm] || 0) - 1); if (!sel[m.dataset.alm]) delete sel[m.dataset.alm]; }
      if (p) { const i = IT.find(y => y.id === p.dataset.alp); if (i && (sel[i.id] || 0) < (i.qtd || 0)) sel[i.id] = (sel[i.id] || 0) + 1; }
      if (x) delete sel[x.dataset.alx]; renderEscolha(); };
    $("#alCautelar").onclick = async () => {
      const g = GMS.find(x => x.uid === $("#alGm").value), S = Object.entries(sel).filter(([, q]) => q > 0);
      if (!g) { $("#alErr").textContent = "Escolha o GM."; return; } if (!S.length) { $("#alErr").textContent = "Inclua pelo menos um material."; return; }
      $("#alErr").textContent = "Gravando…";
      try {
        const ref = db.collection("almoxCautelas").doc();
        await db.runTransaction(async tx => {
          const docs = []; for (const [id] of S) docs.push(await tx.get(db.collection("almoxItens").doc(id)));
          const itens = [];
          S.forEach(([id, q], k) => { const d = docs[k].data() || {}; if ((d.qtd || 0) < q) throw new Error(`Estoque insuficiente: ${d.item} ${d.tam} (tem ${d.qtd || 0})`); itens.push({ id, item: d.item, tam: d.tam, cat: d.cat, qtd: q }); });
          const lg = aud(tx, "cautela", { cautelaId: ref.id, gm: g.guerra, gmNome: g.nome, gmMat: g.matricula || "", gmUid: g.uid, itens: itens.map(x => ({ ...x, antes: (docs[S.findIndex(([i]) => i === x.id)].data().qtd || 0) })), obs: $("#alObs").value.trim() });
          S.forEach(([id, q], k) => tx.update(db.collection("almoxItens").doc(id), { qtd: (docs[k].data().qtd || 0) - q, _log: lg }));
          tx.set(ref, { _log: lg, gmUid: g.uid, gm: g.guerra, gmNome: g.nome, gmMat: g.matricula, itens, obs: $("#alObs").value.trim(), status: "aguardando", cauteladoPor: guerraME(), cauteladoUid: ME.uid, criadoEm: Date.now() });
        });
        sel = {}; $("#alObs").value = ""; $("#alErr").innerHTML = `<span class="okmsg">Cautela registrada no nome de ${esc(g.guerra)}. Aguardando o GM confirmar no aplicativo.</span>`; render();
      } catch (e) { $("#alErr").textContent = "Erro: " + (e.code || e.message); }
    };
    const volta = async (c, status, extra) => {
      await db.runTransaction(async tx => {
        const docs = []; for (const x of c.itens || []) docs.push(await tx.get(db.collection("almoxItens").doc(x.id)));
        const lg = aud(tx, status === "cancelada" ? "cancelamento" : "devolucao", { cautelaId: c.id, gm: c.gm || "", gmUid: c.gmUid || "", statusAntes: c.status, itens: (c.itens || []).map((x, k) => ({ id: x.id, item: x.item, tam: x.tam, qtd: x.qtd, voltou: extra && extra.dev ? (extra.dev[x.id] || 0) : x.qtd, estoqueAntes: docs[k].exists ? (docs[k].data().qtd || 0) : null })), ...(extra && extra.motivo ? { motivo: extra.motivo } : {}) });
        (c.itens || []).forEach((x, k) => { if (docs[k].exists) tx.update(db.collection("almoxItens").doc(x.id), { qtd: (docs[k].data().qtd || 0) + (extra && extra.dev ? (extra.dev[x.id] || 0) : x.qtd), _log: lg }); });
        tx.update(db.collection("almoxCautelas").doc(c.id), { status, ...(extra ? extra.campos : {}), alteradoPor: guerraME(), alteradoEm: Date.now(), _log: lg });
      });
    };
    $("#alAbertas").onclick = async e => {
      const t = e.target.closest("[data-alimp]"), cn = e.target.closest("[data-alcan]"), dv = e.target.closest("[data-aldev]"), en = e.target.closest("[data-alent]");
      if (en) { const c = CAU.find(x => x.id === en.dataset.alent); if (!c || !confirm(`Confirmar a entrega dos materiais para ${c.gm}?`)) return; try { const b = db.batch(), lg = aud(b, "entrega", { cautelaId: c.id, gm: c.gm || "", gmUid: c.gmUid || "", itens: c.itens || [] }); b.update(db.collection("almoxCautelas").doc(c.id), { status: "entregue", entregueEm: Date.now(), entreguePor: guerraME(), _log: lg }); await b.commit(); } catch (er) { alert("Erro: " + (er.code || er.message)); } return; }
      if (t) { const c = CAU.find(x => x.id === t.dataset.alimp); if (c) termo(c); }
      if (cn) { const c = CAU.find(x => x.id === cn.dataset.alcan); if (!c || !confirm(`Cancelar a cautela de ${c.gm}? Os materiais voltam ao estoque.`)) return; const mot = prompt("Motivo do cancelamento (fica registrado na auditoria):", ""); if (mot === null) return; if (mot.trim().length < 3) { alert("Informe o motivo."); return; } try { await volta(c, "cancelada", { motivo: mot.trim(), campos: { motivoCancel: mot.trim() } }); } catch (er) { alert("Erro: " + (er.code || er.message)); } }
      if (dv) { const c = CAU.find(x => x.id === dv.dataset.aldev); if (!c) return; const dev = {}, txt = [];
        for (const x of c.itens || []) { const r = prompt(`Quantos "${x.item}${x.tam !== "Único" ? " " + x.tam : ""}" voltaram ao estoque? (cautelados: ${x.qtd})`, x.qtd); if (r === null) return; const n = Math.max(0, Math.min(x.qtd, +r || 0)); dev[x.id] = n; txt.push(`${n}/${x.qtd} ${x.item}${x.tam !== "Único" ? " " + x.tam : ""}`); }
        try { await volta(c, "devolvida", { dev, campos: { devolucao: { em: Date.now(), por: guerraME(), qtd: dev, txt: txt.join("; ") } } }); } catch (er) { alert("Erro: " + (er.code || er.message)); } }
    };
    $("#alList").onclick = async e => { const b = e.target.closest("[data-alaj]"); if (!b) return; const i = IT.find(x => x.id === b.dataset.alaj); const v = prompt(`Quantidade em estoque de "${i.item} ${i.tam}" (contagem física):`, i.qtd || 0); if (v === null) return; const n = Math.max(0, +v || 0), mot = prompt("Motivo do ajuste (ex.: contagem, perda, avaria):", "contagem"); if (mot === null) return;
      try { const b = db.batch(), lg = aud(b, "ajuste", { itemId: i.id, item: i.item, tam: i.tam, de: i.qtd || 0, para: n, motivo: mot }); b.update(db.collection("almoxItens").doc(i.id), { qtd: n, ajuste: (i.ajuste || 0) + (n - (i.qtd || 0)), _log: lg }); b.set(db.collection("almoxMov").doc(), { tipo: "ajuste", itemId: i.id, item: i.item, tam: i.tam, de: i.qtd || 0, para: n, motivo: mot, por: guerraME(), t: Date.now(), _log: lg }); await b.commit(); } catch (er) { alert("Erro: " + (er.code || er.message)); } };
    $("#alImpEst").onclick = () => { const L = filtEst(); imprimir("Estoque do almoxarifado – " + new Date().toLocaleDateString("pt-BR"), `<table><thead><tr><th>Categoria</th><th>Material</th><th>Tamanho</th><th>Recebidos</th><th>Em estoque</th></tr></thead><tbody>${grupos(L).map(G => G.tams.map(i => `<tr><td>${esc(i.cat)}</td><td>${esc(i.item)}</td><td>${esc(i.tam)}</td><td>${i.entrada || 0}</td><td>${i.qtd || 0}</td></tr>`).join("") + `<tr style="background:#f2f2f2"><td></td><td><b>Total – ${esc(G.item)}</b></td><td></td><td><b>${G.tams.reduce((t, i) => t + (i.entrada || 0), 0)}</b></td><td><b>${G.tams.reduce((t, i) => t + (i.qtd || 0), 0)}</b></td></tr>`).join("")}</tbody></table>`); };
    $("#alHImp").onclick = () => { const uid = $("#alHGm").value; if (!uid) { alert("Escolha um GM ou “Todos os GMs”."); return; } const L = hisLista(), de = $("#alHDe").value, ate = $("#alHAte").value, per = de || ate ? ` – ${de ? de.split("-").reverse().join("/") : "início"} a ${ate ? ate.split("-").reverse().join("/") : "hoje"}` : "";
      if (uid === "*") imprimir(`Materiais cautelados – todos os GMs${per}`, `<p>${porGm(L).length} GM(s) • ${L.length} cautela(s)</p>` + porGm(L).map(G => `<h3 style="margin:14px 0 4px;font-size:12pt">${esc(G.gm)} – ${esc(G.nome || "")}${G.mat ? " – matrícula " + esc(G.mat) : ""}</h3><p style="margin:0 0 4px;font-size:10pt"><b>Total:</b> ${totItens(G.L).map(esc).join(" • ")}</p>${tabelaHis(G.L, false)}`).join(""));
      else { const g = GMS.find(x => x.uid === uid) || {}; imprimir(`Materiais cautelados – ${g.guerra || ""}${per}`, `<p><b>GM:</b> ${esc(g.guerra || "")} – ${esc(g.nome || "")}${g.matricula ? " – matrícula " + esc(g.matricula) : ""}</p><p><b>Total:</b> ${totItens(L).map(esc).join(" • ")}</p>${tabelaHis(L, false)}`); } };
    $("#alHCsv").onclick = () => { const uid = $("#alHGm").value; if (!uid) { alert("Escolha um GM ou “Todos os GMs”."); return; } const L = hisLista(), c_ = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      const linhas = [["GM", "Nome", "Matrícula", "Data da cautela", "Categoria", "Material", "Tamanho", "Quantidade", "Situação", "Ok do GM", "Entregue em", "Entregue por", "Devolvido", "Cautelado por"].map(c_).join(";")];
      for (const c of L) for (const x of c.itens || []) linhas.push([c.gm, c.gmNome, c.gmMat, dh(c.criadoEm), x.cat, x.item, x.tam, x.qtd, sitTxt(c), c.confirmadoEm ? dh(c.confirmadoEm) : "", c.entregueEm ? dh(c.entregueEm) : "", c.entreguePor || "", c.devolucao && c.devolucao.qtd ? (c.devolucao.qtd[x.id] || 0) : "", c.cauteladoPor || ""].map(c_).join(";"));
      const b = new Blob(["\ufeff" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `Almoxarifado - cautelas ${uid === "*" ? "todos os GMs" : ((GMS.find(x => x.uid === uid) || {}).guerra || "GM")} - ${hoje()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
    $("#alHDe").onchange = renderHis; $("#alHAte").onchange = renderHis;
    $("#alArq").onchange = async () => {
      const f = $("#alArq").files[0]; if (!f) return; $("#alImpOk").hidden = true;
      try { const j = JSON.parse(await f.text()), L = (j.itens || []).filter(x => x.item && x.qtd > 0).map(x => ({ ...x, tam: x.tam || "Único", cat: CATS.includes(x.cat) ? x.cat : "Outro" }));
        const novos = L.filter(x => { const i = IT.find(y => y.id === idItem(x.item, x.tam)); return !(i && (i.nfs || []).includes(x.nf || "")); }), soma = {}; novos.forEach(x => soma[x.cat] = (soma[x.cat] || 0) + x.qtd);
        PREV = novos; $("#alPrev").innerHTML = `${L.length} linhas no arquivo; <b>${novos.length}</b> a lançar (${Object.entries(soma).map(([c, n]) => `${esc(c)}: ${n}`).join(" • ") || "nada"}).${L.length - novos.length ? ` ${L.length - novos.length} já lançadas antes (mesma nota).` : ""}${L.some(x => x.obs) ? `<br><span style="color:#ffd58a">Itens marcados “confirmar se é da GM” entram com esse aviso no estoque.</span>` : ""}`; $("#alImpOk").hidden = !novos.length;
      } catch (e) { $("#alPrev").textContent = "Arquivo inválido: " + e.message; }
    };
    $("#alImpOk").onclick = async () => { if (!PREV) return; $("#alImpOk").disabled = true; try { for (const x of PREV) await entrada(x); $("#alPrev").innerHTML = `<span class="okmsg">${PREV.length} linhas lançadas no estoque.</span>`; $("#alImpOk").hidden = true; $("#alArq").value = ""; PREV = null; } catch (e) { $("#alPrev").textContent = "Erro: " + (e.code || e.message); } $("#alImpOk").disabled = false; };
    $("#alNOk").onclick = async () => { const x = { cat: $("#alNC2").value, item: $("#alNI").value.trim(), tam: $("#alNT").value.trim().toUpperCase() || "Único", qtd: +String($("#alNQ").value).replace(/\D/g, "") || 0, nf: $("#alNNf").value.trim() }; if (x.tam === "ÚNICO" || x.tam === "UNICO") x.tam = "Único"; if (!x.item || !x.qtd) { $("#alNErr").textContent = "Informe material e quantidade."; return; } try { await entrada(x); $("#alNQ").value = ""; $("#alNErr").innerHTML = '<span class="okmsg">Entrada registrada.</span>'; } catch (e) { $("#alNErr").textContent = "Erro: " + (e.code || e.message); } };
  }
  async function entrada(x) {
    const ref = db.collection("almoxItens").doc(idItem(x.item, x.tam));
    await db.runTransaction(async tx => { const d = await tx.get(ref), a = d.exists ? d.data() : null; const nfs = (a && a.nfs) || [];
      if (a && x.nf && nfs.includes(x.nf)) return;
      const lg = aud(tx, "entrada", { itemId: ref.id, item: x.item, tam: x.tam, cat: x.cat, qtd: x.qtd, nf: x.nf || "", estoqueAntes: (a && a.qtd) || 0 });
      tx.set(db.collection("almoxMov").doc(), { tipo: "entrada", itemId: ref.id, item: x.item, tam: x.tam, qtd: x.qtd, nf: x.nf || "", por: guerraME(), t: Date.now(), _log: lg });
      tx.set(ref, { _log: lg, cat: x.cat, item: x.item, tam: x.tam, qtd: ((a && a.qtd) || 0) + x.qtd, entrada: ((a && a.entrada) || 0) + x.qtd, nfs: x.nf ? nfs.concat([x.nf]) : nfs, ...(x.obs ? { obs: x.obs } : {}), ...(x.valor ? { valor: x.valor } : {}), atualizadoEm: Date.now() }, { merge: true }); });
  }
  return { iniciar, pode };
})();

/* =====================================================================
   Ordens de Serviço (OS) – cadastro na Central e distribuição automática
   ---------------------------------------------------------------------
   Uma OS tem vigência, dias da semana, procedimentos e itens (POs, PO fixo
   e rondas). Para cada dia de vigência, a Central distribui os itens entre
   as guarnições em serviço e grava missões em "missoes" (as mesmas que o
   app da viatura já mostra). Ver ORDENS.md.
   ===================================================================== */
window.GMI_OS = (function () {
  const AREA_SETOR = window.GMI_AREA_OS135 || { "Setor 2": "centro", "Setor 3": "saovicente", "Setor 4": "cordeiros" }; // setores oficiais (dados.js)
  const OPERACIONAIS = ["Rádio Patrulha", "Reforçada", "Guarda Ambiental", "Escola Guardada", "Guardiã Delas"];
  const TIPO_ITEM = { unico: "PO (1 no período)", hora: "PO a cada hora", fixo: "PO fixo (permanência)", ronda: "Ronda (pontos em sequência)" };
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

  /* ---------- regras puras (sem Firebase) ---------- */
  const diaSemana = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };
  function vigente(os, data) {
    if (!os || os.status !== "ativa") return false;
    if (os.inicio && data < os.inicio) return false;
    if (os.fim && data > os.fim) return false;
    const ds = Array.isArray(os.dias) && os.dias.length ? os.dias : [0, 1, 2, 3, 4, 5, 6];
    return ds.includes(diaSemana(data));
  }
  const chave = (osId, data, i, s, p) => `os_${osId}_${data}_${i}_${s}_${p}`.replace(/[^\w-]/g, "_");

  /* Guarnições candidatas do dia: uma por viatura, com o setor da OS 135 quando conhecido */
  function candidatas(guarnicoes, turnos) {
    const por = {};
    for (const g of guarnicoes || []) {
      if (g.encerrada || !g.vtr) continue;
      const v = String(g.vtr).trim();
      por[v] = { vtr: v, tipo: g.tipo || "", area: g.setor || "", setor: AREA_SETOR[g.setor] || "" };
    }
    for (const t of turnos || []) {
      if (t.status !== "ativo" || !t.viatura) continue;
      const v = String(t.viatura).trim(), g = t.guarnicao || {};
      por[v] = Object.assign(por[v] || { vtr: v, tipo: g.tipo || "", area: g.setor || "" }, { setor: t.setor && t.setor !== "livre" ? t.setor : (por[v] && por[v].setor) || "" });
    }
    return Object.values(por).sort((a, b) => a.vtr.localeCompare(b.vtr));
  }
  function carga(m) { if (m.freq !== "hora") return 1; const mi = x => { const [h, mm] = String(x).split(":").map(Number); return h * 60 + mm; }; let d = mi(m.fim) - mi(m.ini); if (d <= 0) d += 1440; return Math.max(1, Math.ceil(d / 60)); }

  /* Planeja as missões de um dia. Determinístico: várias Centrais abertas chegam ao mesmo resultado.
     Retorna { gravar: [{id, doc}], cancelar: [id], resumo: [...] } */
  function planejar({ ordens, data, guarnicoes, turnos, missoes }) {
    const cands = candidatas(guarnicoes, turnos);
    const exist = {}; for (const m of missoes || []) exist[m.id] = m;
    const load = {}; for (const c of cands) load[c.vtr] = 0;
    for (const m of missoes || []) if (!m.os && !m.cancelada && m.viatura && m.viatura in load) load[m.viatura] += carga(m);
    const gravar = [], manter = new Set(), resumo = [];
    const ativas = (ordens || []).filter(o => vigente(o, data)).sort((a, b) => String(a.numero || a.id).localeCompare(String(b.numero || b.id)));

    for (const os of ativas) {
      (os.itens || []).forEach((it, i) => {
        const pts = (it.pontos || []).filter(p => p && p.lat != null && p.lon != null);
        if (!pts.length || !it.ini || !it.fim) return;
        const tipos = Array.isArray(it.tiposGu) && it.tiposGu.length ? it.tiposGu : OPERACIONAIS;
        const elig = cands.filter(c => tipos.includes(c.tipo));
        const noSetor = it.setor && it.setor !== "livre" ? elig.filter(c => c.setor === it.setor) : elig;
        const usados = new Set();
        const n = Math.max(1, Math.min(10, +it.guarnicoes || 1));
        for (let s = 0; s < n; s++) {
          const ids = pts.map((_, p) => chave(os.id, data, i, s, p));
          // preferência: guarnição do setor do item; se não houver livre, qualquer guarnição elegível
          const pref = noSetor.filter(c => !usados.has(c.vtr)), resto = elig.filter(c => !usados.has(c.vtr) && !noSetor.includes(c));
          const pool = pref.length ? pref : resto;
          // mantém a viatura já designada se ela continua sendo da melhor faixa (evita trocar à toa)
          const ant = ids.map(id => exist[id]).find(m => m && m.viatura);
          let vtr = ant && pool.some(c => c.vtr === ant.viatura) ? ant.viatura : "";
          if (!vtr) {
            const ord = pool.slice().sort((a, b) => load[a.vtr] - load[b.vtr] || a.vtr.localeCompare(b.vtr));
            vtr = ord.length ? ord[0].vtr : "";
          }
          if (vtr) usados.add(vtr);
          const freq = it.tipo === "ronda" ? "unico" : it.tipo;
          pts.forEach((pt, p) => {
            const id = ids[p], old = exist[id];
            const titulo = it.tipo === "ronda" ? `Ronda ${it.titulo || ""}`.trim() + ` (${p + 1}/${pts.length})` : (it.titulo || "PO");
            const doc = {
              titulo, local: pt.nome || it.titulo || "", ini: it.ini, fim: it.fim, duracao: +it.duracao || 15, freq,
              viatura: vtr, setor: vtr ? "" : (it.setor || ""), setorOS: it.setor || "",
              obs: [`OS ${os.numero || ""}`.trim(), it.obs || ""].filter(Boolean).join(" • "),
              lat: +pt.lat, lon: +pt.lon, data, cancelada: false,
              os: { id: os.id, numero: os.numero || "", titulo: os.titulo || "" }, osItem: i, osSlot: s, osPonto: p,
              procedimentos: (os.procedimentos || []).concat(it.procedimentos || []).filter(Boolean),
              auto: true, criadoPor: `OS ${os.numero || ""} (automático)`.trim(),
              criadoEm: old && old.criadoEm ? old.criadoEm : (os.criadoEm || 0) + i * 100 + s * 10 + p
            };
            if (vtr) load[vtr] += carga(doc);
            manter.add(id);
            if (!old || mudou(old, doc)) gravar.push({ id, doc });
          });
          resumo.push({ os: os.numero || os.id, item: it.titulo || TIPO_ITEM[it.tipo], ini: it.ini, fim: it.fim, pontos: pts.length, vtr: vtr || null, setor: it.setor || "" });
        }
      });
    }
    const cancelar = (missoes || []).filter(m => m.os && m.auto && m.data === data && !m.cancelada && !manter.has(m.id)).map(m => m.id);
    return { gravar, cancelar, resumo, candidatas: cands };
  }
  const CAMPOS = ["titulo", "local", "ini", "fim", "duracao", "freq", "viatura", "setor", "obs", "lat", "lon", "cancelada"];
  function mudou(a, b) { return CAMPOS.some(k => String(a[k] ?? "") !== String(b[k] ?? "")) || JSON.stringify(a.procedimentos || []) !== JSON.stringify(b.procedimentos || []); }

  /* ---------- tela da Central ---------- */
  let C = null, ORD = [], GUH = [], TUR = [], MISH = [], edit = null, itens = [], pickIdx = null, prevLayer = null, timer = null, ultimo = "";
  const pode = () => C && GMI.pode(C.ME, "ordens");
  /* só edita ou suspende a OS quem está no mesmo nível de quem a criou ou acima */
  const podeOS = o => pode() && (o.criadoNivel == null || GMI.nivel(C.ME.role) <= o.criadoNivel);

  function iniciar(ctx) {
    C = ctx; const { db, L, map } = C;
    prevLayer = L.layerGroup().addTo(map);
    map.on("click", e => { if (pickIdx == null) return; const i = pickIdx; pickIdx = null; document.getElementById("map").classList.remove("pick");
      const nome = prompt("Nome do local (como a guarnição verá):", ""); if (!nome) return;
      itens[i].pontos.push({ nome: nome.trim(), lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.lng.toFixed(6) }); renderForm(); });
    db.collection("ordens").onSnapshot(s => { ORD = s.docs.map(x => ({ id: x.id, ...x.data() })); render(); agenda(); }, e => erroLista(e));
    db.collection("guarnicoes").where("data", "==", GMI.hoje()).onSnapshot(s => { GUH = s.docs.map(x => ({ id: x.id, ...x.data() })); agenda(); }, () => { });
    db.collection("turnos").where("status", "==", "ativo").onSnapshot(s => { TUR = s.docs.map(x => ({ id: x.id, ...x.data() })); agenda(); }, () => { });
    db.collection("missoes").where("data", "==", GMI.hoje()).onSnapshot(s => { MISH = s.docs.map(x => ({ id: x.id, ...x.data() })); agenda(); }, () => { });
    setInterval(() => { if (GMI.hoje() !== C.dia) location.reload(); }, 60000); C.dia = GMI.hoje();
  }
  function erroLista(e) { const el = document.getElementById("osList"); if (el) el.innerHTML = `<p class="err">Não foi possível ler as ordens de serviço (${GMI.esc(e.code || e.message)}). Confira as regras do Firestore (ver ORDENS.md).</p>`; }

  /* distribuição automática do dia: roda sempre que mudam OS, guarnições, turnos ou missões */
  function agenda() { if (!pode()) return; clearTimeout(timer); timer = setTimeout(() => distribuir(GMI.hoje(), true), 1500); }
  async function distribuir(data, auto) {
    const { db } = C;
    let gus = GUH, tur = TUR, mis = MISH;
    if (data !== GMI.hoje()) {
      const [g, m] = await Promise.all([db.collection("guarnicoes").where("data", "==", data).get(), db.collection("missoes").where("data", "==", data).get()]);
      gus = g.docs.map(x => ({ id: x.id, ...x.data() })); mis = m.docs.map(x => ({ id: x.id, ...x.data() })); tur = [];
    }
    const plano = planejar({ ordens: ORD, data, guarnicoes: gus, turnos: tur, missoes: mis });
    const assin = JSON.stringify([plano.gravar.map(x => x.id + x.doc.viatura), plano.cancelar]);
    if (auto && assin === ultimo && !plano.gravar.length && !plano.cancelar.length) return plano;
    ultimo = assin;
    let erro = null;
    for (const { id, doc } of plano.gravar) { try { await db.collection("missoes").doc(id).set({ ...doc, distribuidoEm: Date.now(), distribuidoPor: C.ME.nome || "" }, { merge: true }); } catch (e) { erro = e; break; } }
    if (!erro) for (const id of plano.cancelar) { try { await db.collection("missoes").doc(id).set({ cancelada: true, canceladoPor: "OS (automático)", canceladoEm: Date.now() }, { merge: true }); } catch (e) { erro = e; break; } }
    const st = document.getElementById("osStatus");
    if (st) st.innerHTML = erro ? `<span class="err">Erro ao distribuir: ${GMI.esc(erro.code || erro.message)}</span>`
      : `Distribuição de ${GMI.dataBR(data)} atualizada às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}: ${plano.gravar.length} missão(ões) gravada(s), ${plano.cancelar.length} cancelada(s).`;
    if (data === GMI.hoje()) renderHoje(plano);
    return plano;
  }

  const S = () => window.GMI_SET || {};
  const nomeSetor = k => (S()[k] || {}).nome || (k ? k : "Qualquer setor");
  function render() {
    const el = document.getElementById("t-os"); if (!el || !C) return;
    if (!el.dataset.ok) { el.dataset.ok = "1"; el.innerHTML = esqueleto(); ligar(); }
    const L = ORD.slice().sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0)), hoje = GMI.hoje(), esc = GMI.esc;
    document.getElementById("osList").innerHTML = L.length ? `<table><thead><tr><th>OS</th><th>Vigência</th><th>Itens</th><th>Situação</th><th></th></tr></thead><tbody>${L.map(o => `<tr>
      <td><b>${esc(o.numero || "s/n")}</b><br>${esc(o.titulo || "")}</td>
      <td>${o.inicio ? GMI.dataBR(o.inicio) : "—"} a ${o.fim ? GMI.dataBR(o.fim) : "—"}<br><span class="mut">${(o.dias && o.dias.length && o.dias.length < 7) ? o.dias.map(d => DIAS[d]).join(", ") : "todos os dias"}</span></td>
      <td>${(o.itens || []).length}<br><span class="mut">${(o.itens || []).reduce((a, it) => a + (it.pontos || []).length, 0)} ponto(s)</span></td>
      <td><span class="badge" style="background:${o.status === "ativa" ? (vigente(o, hoje) ? "var(--ok)" : "var(--run)") : "#555"}">${o.status === "ativa" ? (vigente(o, hoje) ? "Em vigor hoje" : "Ativa") : o.status === "suspensa" ? "Suspensa" : "Encerrada"}</span></td>
      <td>${podeOS(o) ? `<button class="sm" data-osed="${o.id}">Editar</button><br><button class="sm" data-osst="${o.id}" style="margin-top:4px">${o.status === "ativa" ? "Suspender" : "Reativar"}</button>` : ""}</td></tr>`).join("")}</tbody></table>`
      : `<p class="mut">Nenhuma ordem de serviço cadastrada.</p>`;
  }
  function esqueleto() {
    return `<div class="acts" style="margin-top:0">${pode() ? '<button class="pri" id="osNova">+ Nova ordem de serviço</button>' : ""}<button id="osDist">Distribuir agora</button><input id="osData" type="date" style="max-width:170px"><button id="osPrev">Prévia do dia</button></div>
    <p class="mut" id="osStatus">A distribuição de hoje é automática: muda quando uma OS é salva e quando guarnições entram ou saem de serviço.</p>
    <div class="card" id="osForm" hidden></div>
    <div id="osList"></div><h3>Distribuição</h3><div id="osHoje"><p class="mut">—</p></div>`;
  }
  function ligar() {
    const $ = s => document.getElementById(s);
    $("osData").value = GMI.hoje();
    if ($("osNova")) $("osNova").onclick = () => abrir(null);
    $("osDist").onclick = async () => { const b = $("osDist"); b.disabled = true; await distribuir($("osData").value || GMI.hoje(), false).catch(e => $("osStatus").textContent = "Erro: " + (e.code || e.message)); b.disabled = false; };
    $("osPrev").onclick = async () => { const d = $("osData").value || GMI.hoje(); const { db } = C;
      const [g, m] = await Promise.all([db.collection("guarnicoes").where("data", "==", d).get(), db.collection("missoes").where("data", "==", d).get()]);
      const p = planejar({ ordens: ORD, data: d, guarnicoes: g.docs.map(x => x.data()), turnos: d === GMI.hoje() ? TUR : [], missoes: m.docs.map(x => ({ id: x.id, ...x.data() })) });
      renderHoje(p, d, true); };
    $("osList").onclick = async e => {
      const ed = e.target.closest("[data-osed]"); if (ed) { abrir(ORD.find(o => o.id === ed.dataset.osed)); return; }
      const st = e.target.closest("[data-osst]"); if (st) { const o = ORD.find(x => x.id === st.dataset.osst); const novo = o.status === "ativa" ? "suspensa" : "ativa";
        if (novo === "suspensa" && !confirm(`Suspender a OS ${o.numero || ""}? As missões de hoje que vieram dela serão canceladas.`)) return;
        try { await C.db.collection("ordens").doc(o.id).set({ status: novo, alteradoPor: C.ME.nome, alteradoEm: Date.now() }, { merge: true }); } catch (err) { alert("Erro: " + (err.code || err.message)); } }
    };
  }
  function renderHoje(p, d, previa) {
    const el = document.getElementById("osHoje"); if (!el) return; const esc = GMI.esc; d = d || GMI.hoje();
    if (prevLayer) { prevLayer.clearLayers(); }
    if (!p.resumo.length) { el.innerHTML = `<p class="mut">Nenhuma OS em vigor em ${GMI.dataBR(d)}.</p>`; return; }
    el.innerHTML = `<p class="mut">${previa ? "Prévia" : "Distribuição"} de ${GMI.dataBR(d)} • ${p.candidatas.length} guarnição(ões) em serviço${p.candidatas.length ? ": " + p.candidatas.map(c => "VTR " + esc(c.vtr) + (c.tipo ? " (" + esc(c.tipo) + ")" : "")).join(", ") : ""}.</p>
    <table><thead><tr><th>OS</th><th>Item</th><th>Horário</th><th>Guarnição</th></tr></thead><tbody>${p.resumo.map(r => `<tr><td>${esc(r.os)}</td><td>${esc(r.item)}<br><span class="mut">${r.pontos} ponto(s) • ${esc(nomeSetor(r.setor))}</span></td><td>${esc(r.ini)}–${esc(r.fim)}</td><td>${r.vtr ? "VTR " + esc(r.vtr) : `<span style="color:#ffb3b5">sem guarnição: fica para qualquer guarnição ${r.setor ? "do setor" : ""}</span>`}</td></tr>`).join("")}</tbody></table>`;
  }

  /* ---------- formulário ---------- */
  function abrir(o) {
    edit = o ? o.id : null; itens = o ? JSON.parse(JSON.stringify(o.itens || [])) : [];
    const f = document.getElementById("osForm"); f.hidden = false; const esc = GMI.esc, v = (k, d = "") => esc(o && o[k] != null ? o[k] : d);
    const dias = o && o.dias && o.dias.length ? o.dias : [0, 1, 2, 3, 4, 5, 6];
    f.innerHTML = `<h3 style="margin-top:0">${o ? "Editar" : "Nova"} ordem de serviço</h3>
    <div class="g3"><div><label for="osNum">Número</label><input id="osNum" placeholder="Ex.: 012/2027" value="${v("numero")}"></div><div><label for="osIni">Início da vigência</label><input id="osIni" type="date" value="${v("inicio", GMI.hoje())}"></div><div><label for="osFim">Fim da vigência</label><input id="osFim" type="date" value="${v("fim")}"></div></div>
    <label for="osTit">Assunto</label><input id="osTit" placeholder="Ex.: Operação Verão – orla e centro" value="${v("titulo")}">
    <label>Dias da semana</label><div class="acts" style="margin-top:0">${DIAS.map((d, i) => `<label style="margin:0;display:flex;gap:4px;align-items:center;color:var(--ink)"><input type="checkbox" class="osDia" value="${i}"${dias.includes(i) ? " checked" : ""} style="width:auto">${d}</label>`).join("")}</div>
    <label for="osProc">Procedimentos para todas as guarnições (um por linha)</label><textarea id="osProc" rows="4" placeholder="Ex.: Abordar com prioridade ciclistas na calçada&#10;Registrar no app cada PO realizado">${esc((o && o.procedimentos || []).join("\n"))}</textarea>
    <h3>Itens da OS</h3><div id="osItens"></div>
    <div class="acts"><button class="sm" id="osAddPo">+ Ponto de observação</button><button class="sm" id="osAddRonda">+ Ronda</button></div>
    <div class="err" id="osErr"></div>
    <div class="acts"><button class="ok" id="osSalvar">Salvar e distribuir</button><button id="osCancel">Cancelar</button></div>`;
    renderForm();
    const $ = s => document.getElementById(s);
    $("osAddPo").onclick = () => { lerItens(); itens.push(novoItem("unico")); renderForm(); };
    $("osAddRonda").onclick = () => { lerItens(); itens.push(novoItem("ronda")); renderForm(); };
    $("osCancel").onclick = () => { f.hidden = true; pickIdx = null; };
    $("osSalvar").onclick = salvar;
    f.scrollIntoView({ behavior: "smooth" });
  }
  const novoItem = tipo => ({ tipo, titulo: "", setor: "", ini: "08:00", fim: "12:00", duracao: 15, guarnicoes: 1, tiposGu: [], pontos: [], obs: "" });
  function opPontos() {
    return '<option value="">+ ponto cadastrado…</option>' + Object.entries(S()).filter(([, s]) => s.pos.length).map(([k, s]) => `<optgroup label="${GMI.esc(s.nome)}">${s.pos.concat(s.comp || []).map(p => `<option value="${k}|${p[0]}">${p[0]} – ${GMI.esc(p[1])}</option>`).join("")}</optgroup>`).join("");
  }
  function renderForm() {
    const esc = GMI.esc, el = document.getElementById("osItens"); if (!el) return;
    const tiposGu = window.GMI_SETORES_GU || OPERACIONAIS;
    el.innerHTML = itens.length ? itens.map((it, i) => `<div class="card" data-i="${i}" style="margin:8px 0">
      <div class="g3"><div><label>Tipo</label><select data-k="tipo">${Object.entries(TIPO_ITEM).map(([k, n]) => `<option value="${k}"${it.tipo === k ? " selected" : ""}>${n}</option>`).join("")}</select></div>
      <div><label>Nome do item</label><input data-k="titulo" value="${esc(it.titulo)}" placeholder="${it.tipo === "ronda" ? "Ex.: Orla Cabeçudas" : "Ex.: PO escolar"}"></div>
      <div><label>Setor</label><select data-k="setor"><option value="">Qualquer setor</option>${Object.entries(S()).map(([k, s]) => `<option value="${k}"${it.setor === k ? " selected" : ""}>${esc(s.nome)}</option>`).join("")}</select></div></div>
      <div class="g3"><div><label>Início</label><input type="time" data-k="ini" value="${esc(it.ini)}"></div><div><label>Fim</label><input type="time" data-k="fim" value="${esc(it.fim)}"></div><div><label>Duração em cada ponto (min)</label><input type="number" min="5" data-k="duracao" value="${esc(it.duracao)}"></div></div>
      <div class="g2"><div><label>Guarnições para este item</label><input type="number" min="1" max="10" data-k="guarnicoes" value="${esc(it.guarnicoes || 1)}"></div>
      <div><label>Tipo de guarnição (vazio = operacionais)</label><select data-k="tiposGu" multiple size="3">${tiposGu.map(t => `<option${(it.tiposGu || []).includes(t) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div></div>
      <label>${it.tipo === "ronda" ? "Pontos da ronda, na ordem" : "Pontos"}</label>
      ${(it.pontos || []).map((p, j) => `<div class="acts" style="margin:2px 0;align-items:center"><span style="flex:1">${j + 1}. ${esc(p.nome)}</span><button class="sm no" data-rmp="${j}">Remover</button></div>`).join("") || '<p class="mut" style="margin:2px 0">Nenhum ponto.</p>'}
      <div class="acts" style="margin-top:4px"><select data-addp style="flex:1">${opPontos()}</select><button class="sm" data-pick>Marcar no mapa</button></div>
      <label>Observações deste item</label><input data-k="obs" value="${esc(it.obs || "")}">
      <div class="acts"><button class="sm no" data-rmi>Excluir item</button></div></div>`).join("") : '<p class="mut">Adicione ao menos um ponto de observação ou ronda.</p>';
    el.onchange = e => { const c = e.target.closest("[data-i]"); if (!c) return; const i = +c.dataset.i;
      if (e.target.matches("[data-addp]")) { const v = e.target.value; if (!v) return; const [k, cod] = v.split("|"); const s = S()[k], p = s.pos.concat(s.comp || []).find(x => x[0] === cod);
        lerItens(); itens[i].pontos.push({ nome: `${p[0]} – ${p[1]}`, lat: p[2], lon: p[3], cod: p[0] }); if (!itens[i].setor) itens[i].setor = k; renderForm(); return; }
      if (e.target.matches('[data-k="tipo"]')) { lerItens(); renderForm(); } };
    el.onclick = e => { const c = e.target.closest("[data-i]"); if (!c) return; const i = +c.dataset.i;
      const rp = e.target.closest("[data-rmp]"); if (rp) { lerItens(); itens[i].pontos.splice(+rp.dataset.rmp, 1); renderForm(); return; }
      if (e.target.closest("[data-rmi]")) { lerItens(); itens.splice(i, 1); renderForm(); return; }
      if (e.target.closest("[data-pick]")) { lerItens(); pickIdx = i; document.getElementById("map").classList.add("pick"); document.getElementById("osErr").textContent = "Clique no mapa no local do ponto."; } };
  }
  function lerItens() {
    document.querySelectorAll("#osItens [data-i]").forEach(c => { const it = itens[+c.dataset.i]; if (!it) return;
      c.querySelectorAll("[data-k]").forEach(x => { const k = x.dataset.k;
        it[k] = k === "tiposGu" ? [...x.selectedOptions].map(o => o.value) : (k === "duracao" || k === "guarnicoes") ? +x.value : x.value.trim(); }); });
  }
  async function salvar() {
    lerItens(); const $ = s => document.getElementById(s), err = $("osErr");
    const o = { numero: $("osNum").value.trim(), titulo: $("osTit").value.trim(), inicio: $("osIni").value, fim: $("osFim").value,
      dias: [...document.querySelectorAll(".osDia:checked")].map(x => +x.value), procedimentos: $("osProc").value.split("\n").map(x => x.trim()).filter(Boolean), itens };
    if (!o.numero || !o.titulo) { err.textContent = "Informe número e assunto da OS."; return; }
    if (!o.inicio) { err.textContent = "Informe o início da vigência."; return; }
    if (o.fim && o.fim < o.inicio) { err.textContent = "O fim da vigência é antes do início."; return; }
    if (!o.dias.length) { err.textContent = "Marque ao menos um dia da semana."; return; }
    if (!itens.length) { err.textContent = "Adicione ao menos um ponto de observação ou ronda."; return; }
    for (const [i, it] of itens.entries()) {
      if (!it.pontos.length) { err.textContent = `Item ${i + 1}: escolha ao menos um ponto.`; return; }
      if (!it.ini || !it.fim) { err.textContent = `Item ${i + 1}: informe início e fim.`; return; }
      if (it.tipo === "ronda" && it.pontos.length < 2) { err.textContent = `Item ${i + 1}: uma ronda precisa de ao menos 2 pontos.`; return; }
    }
    err.textContent = "Salvando…"; $("osSalvar").disabled = true;
    try {
      if (edit) await C.db.collection("ordens").doc(edit).set({ ...o, alteradoPor: C.ME.nome, alteradoEm: Date.now() }, { merge: true });
      else await C.db.collection("ordens").doc().set({ ...o, status: "ativa", criadoPor: C.ME.nome, criadoUid: C.ME.uid, criadoNivel: GMI.nivel(C.ME.role), criadoEm: Date.now() });
      $("osForm").hidden = true; pickIdx = null; err.textContent = "";
      document.getElementById("osStatus").textContent = "OS salva. Distribuindo…";
    } catch (e) { err.textContent = "Erro ao salvar: " + (e.code || e.message) + ". Confira as regras do Firestore (ver ORDENS.md)."; }
    $("osSalvar").disabled = false;
  }

  return { iniciar, render, planejar, vigente, candidatas };
})();

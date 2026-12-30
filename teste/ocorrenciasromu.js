/* GMI – ROMU › Ocorrências (ver OCORRENCIAS_ROMU.md)
   Central, aba ROMU: cola o relatório de ocorrência da ROMU, o sistema lê os campos no próprio aparelho (nada vai para IA),
   marca os locais no mapa da aba (endereços pelo OpenStreetMap; o marcador pode ser arrastado para corrigir) e liga os
   envolvidos aos Abordados pelo CPF (ou pelo nome, sem CPF). Quem ainda não está nos Abordados pode ser cadastrado na hora,
   só com nome e CPF (a ficha fica "sem foto" até a próxima abordagem).
   Quem usa: os mesmos dos Abordados (GMI.pode(u, "abordados")). Dados só no Firestore (ocorrenciasRomu), nunca no repositório. */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const busca = s => semAc(s).toUpperCase().replace(/\s+/g, " ").trim();
  const so = v => String(v || "").replace(/\D/g, "");
  const fmtCPF = v => { const d = so(v); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : String(v || ""); };
  const p2 = n => String(n).padStart(2, "0");
  const dBR = iso => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "";
  const FV = () => firebase.firestore.FieldValue;
  const ITJ = [[-26.99, -48.80], [-26.83, -48.58]];   // caixa de Itajaí para conferir os endereços encontrados
  const dentro = (la, lo) => la > ITJ[0][0] && la < ITJ[1][0] && lo > ITJ[0][1] && lo < ITJ[1][1];
  const CORES = ["#dc2626", "#2563eb", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#be185d", "#4d7c0f"];
  const corDe = n => { let h = 0; for (const c of busca(n)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return CORES[h % CORES.length]; };

  /* ---------------- leitura do relatório ---------------- */
  const CAB = { "ENVOLVIDOS": "env", "VEICULO APREENDIDO": "vei", "VEICULOS APREENDIDOS": "vei", "VEICULO": "vei", "HISTORICO": "his", "TOTAL APREENDIDO": "apr", "MATERIAL APREENDIDO": "apr", "APREENSOES": "apr", "APREENDIDO": "apr" };
  function ler(txt) {
    const L = String(txt || "").replace(/\u00a0/g, " ").split(/\r?\n/).map(x => x.trim());
    const o = { natureza: "", data: "", hora: "", localTxt: "", guarnicao: "", vtr: "", equipe: [], envolvidos: [], veiculo: [], historico: "", apreensoes: [], titulo: "" };
    let sec = "cab"; const his = [];
    for (const l0 of L) {
      if (!l0) { if (sec === "his") his.push(""); continue; }
      const l = l0.replace(/^[*•\-–]\s*/, ""), bala = l !== l0, k = busca(l.replace(/:$/, ""));
      if (CAB[k]) { sec = CAB[k]; continue; }
      if (!o.titulo && /RELAT[ÓO]RIO/i.test(l)) { o.titulo = l; continue; }
      const m = l.match(/^([^:]{2,40}):\s*(.*)$/), ch = m ? busca(m[1]) : "";
      if (sec === "cab" || sec === "eq") {
        if (ch === "NATUREZA") { o.natureza = m[2]; continue; }
        if (ch === "DATA/HORA" || ch === "DATA E HORA" || ch === "DATA") { o.dataTxt = m[2]; const d = m[2].match(/(\d{2})\/(\d{2})\/(\d{4})/); if (d) o.data = d[3] + "-" + d[2] + "-" + d[1]; const h = m[2].match(/(\d{1,2})\s*[h:]\s*(\d{2})?/i); if (h && /\d{1,2}\s*[h:]/i.test(m[2].replace(/\d{2}\/\d{2}\/\d{4}/, ""))) { const hh = m[2].replace(/\d{2}\/\d{2}\/\d{4}/, "").match(/(\d{1,2})\s*[h:]\s*(\d{2})?/i); o.hora = p2(hh[1]) + ":" + (hh[2] || "00"); } continue; }
        if (ch === "HORA") { const hh = m[2].match(/(\d{1,2})\s*[h:]\s*(\d{2})?/i); if (hh) o.hora = p2(hh[1]) + ":" + (hh[2] || "00"); continue; }
        if (ch === "LOCAL" || ch === "ENDERECO") { o.localTxt = m[2]; continue; }
        if (ch === "GUARNICAO" || ch === "VIATURA" || ch === "VTR") { o.guarnicao = m[2]; const v = m[2].match(/(?:VTR\s*)?(\d{4})/i); if (v) o.vtr = v[1]; sec = "eq"; continue; }
        if (bala && m) { o.equipe.push({ funcao: m[1].trim(), nome: m[2].trim() }); continue; }
        continue;
      }
      if (sec === "env") {
        if (!m) continue;
        const cpf = (m[2].match(/CPF[:\s]*([\d.\-\/ ]{11,18})/i) || [])[1] || "", rg = (m[2].match(/RG[:\s]*([\dXx.\-]{5,15})/i) || [])[1] || "";
        const nome = m[2].replace(/,?\s*(CPF|RG)[:\s]*[\dXx.\-\/ ]+/gi, "").replace(/[,;]\s*$/, "").trim();
        if (nome) o.envolvidos.push({ papel: m[1].trim(), nome: nome.toUpperCase(), cpf: so(cpf).length === 11 ? so(cpf) : "", rg: rg.trim() });
        continue;
      }
      if (sec === "vei") { if (m) o.veiculo.push({ k: m[1].trim(), v: m[2].trim() }); else o.veiculo.push({ k: "", v: l }); continue; }
      if (sec === "his") { if (/^total apreendido:?$/i.test(l)) { sec = "apr"; continue; } his.push(l0); continue; }
      if (sec === "apr") { if (bala) o.apreensoes.push(l); else { sec = "fim"; his.push(l0); } continue; }
      if (sec === "fim") his.push(l0);
    }
    o.historico = his.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    o.locais = locais(o.localTxt);
    return o;
  }
  /* "Rua A (abordagem) e Rua B, nº 390 (residência), bairro X, Itajaí/SC" → [{rotulo, endereco}] com o bairro e a cidade em cada um */
  function locais(t) {
    if (!t) return [];
    let s = String(t).replace(/\s+/g, " ").trim(), bairro = "";
    s = s.replace(/[,–-]\s*Itaja[íi]\s*(\/|-)?\s*SC\.?$/i, "").trim();
    const b = s.match(/,\s*bairro\s+([^,()]+)\s*$/i); if (b) { bairro = b[1].trim(); s = s.slice(0, b.index).trim(); }
    const partes = s.split(/\s+e\s+(?=(?:Rua|R\.|Av\.?|Avenida|Travessa|Tv\.?|Rodovia|Estrada|Servid[ãa]o|Pra[çc]a|Alameda|Beco|Largo)\b)/i);
    return partes.map(p => { const r = (p.match(/\(([^)]+)\)/) || [])[1] || ""; let end = p.replace(/\([^)]*\)/g, "").replace(/\s+,/g, ",").replace(/,\s*$/, "").trim(); return { rotulo: r.trim(), endereco: end, bairro }; }).filter(x => x.endereco);
  }

  /* ---------------- endereço → mapa (OpenStreetMap) ---------------- */
  async function geocode(l) {
    const tenta = async q => { try { const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=br&accept-language=pt-BR&q=" + encodeURIComponent(q)); if (!r.ok) return null; const j = await r.json(); const x = (j || []).find(y => dentro(+y.lat, +y.lon)); return x ? { lat: +x.lat, lon: +x.lon } : null; } catch (e) { return null; } };
    const sem = l.endereco.replace(/,?\s*n[ºo°.]*\s*\d+\w?/i, "");
    const qs = [[l.endereco.replace(/n[ºo°.]*\s*/i, ""), l.bairro, "Itajaí", "SC"], [sem, l.bairro, "Itajaí", "SC"], [sem, "Itajaí", "SC"]].map(a => a.filter(Boolean).join(", "));
    for (const q of qs) { const p = await tenta(q); if (p) return p; await new Promise(r => setTimeout(r, 1100)); }   // Nominatim: 1 pedido por segundo
    return null;
  }

  /* ---------------- ligação com os Abordados ---------------- */
  async function acha(db, e) {
    try {
      if (e.cpf) { const q = await db.collection("abordados").where("cpf", "==", e.cpf).limit(1).get(); if (!q.empty) return { id: q.docs[0].id, nome: q.docs[0].data().nome, por: "CPF" }; }
      const q2 = await db.collection("abordados").where("nome", "==", e.nome).limit(2).get();
      if (q2.size === 1 && (!e.cpf || !q2.docs[0].data().cpf)) return { id: q2.docs[0].id, nome: q2.docs[0].data().nome, por: "nome" };
    } catch (x) { }
    return null;
  }

  /* ---------------- tela (Central) ---------------- */
  let st = null;
  function central(ctx, el) {
    if (!el) return; if (st && st.off) st.off();
    const { db } = ctx; st = { L: [], dias: 90, nat: "", q: "", off: null, map: null, layer: null };
    if (window.GMI_ABORD && GMI_ABORD.estilo) GMI_ABORD.estilo();
    el.innerHTML = `<div class="abL">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0">
        <button type="button" id="ocNova" style="background:#15803d;color:#fff;border:0;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer">+ Nova ocorrência</button>
        <select id="ocDias" style="padding:8px;border-radius:9px"><option value="30">30 dias</option><option value="90" selected>90 dias</option><option value="365">1 ano</option><option value="0">Tudo</option></select>
        <select id="ocNat" style="padding:8px;border-radius:9px;max-width:180px"><option value="">Todas as naturezas</option></select>
      </div>
      <div id="ocMapa" style="height:340px;border-radius:12px;overflow:hidden;border:1px solid rgba(127,141,179,.35);margin-bottom:8px"></div>
      <input type="search" id="ocQ" placeholder="Buscar por natureza, nome, CPF, VTR, endereço ou texto do histórico">
      <div id="ocLs" class="mt">Carregando…</div></div>`;
    const $ = s => el.querySelector(s);
    try { st.map = L.map($("#ocMapa"), { zoomControl: true }).setView([-26.91, -48.67], 12); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(st.map); st.layer = L.layerGroup().addTo(st.map); setTimeout(() => st.map && st.map.invalidateSize(), 120); } catch (e) { $("#ocMapa").innerHTML = '<p class="mt" style="padding:10px">Mapa indisponível.</p>'; }
    $("#ocNova").onclick = () => nova(ctx);
    $("#ocDias").onchange = e => { st.dias = +e.target.value; desenha(); };
    $("#ocNat").onchange = e => { st.nat = e.target.value; desenha(); };
    $("#ocQ").oninput = e => { st.q = e.target.value; desenha(); };
    el.addEventListener("click", e => { const r = e.target.closest("[data-oc]"); if (r) detalhe(ctx, r.dataset.oc); });
    function filtra() {
      const lim = st.dias ? Date.now() - st.dias * 864e5 : 0, t = busca(st.q), d = so(st.q);
      return st.L.filter(o => (!lim || (o.data ? new Date(o.data + "T12:00").getTime() : 0) >= lim) && (!st.nat || busca(o.natureza) === st.nat)
        && (!t || busca([o.natureza, o.localTxt, o.vtr, o.historico, (o.envolvidos || []).map(x => x.nome).join(" "), (o.apreensoes || []).join(" ")].join(" ")).includes(t) || (d.length >= 3 && (o.cpfs || []).some(c => c.includes(d)))));
    }
    function desenha() {
      const nats = [...new Set(st.L.map(o => busca(o.natureza)).filter(Boolean))].sort(), sel = $("#ocNat");
      sel.innerHTML = '<option value="">Todas as naturezas</option>' + nats.map(n => `<option value="${esc(n)}"${n === st.nat ? " selected" : ""}>${esc(n.charAt(0) + n.slice(1).toLowerCase())}</option>`).join("");
      const R = filtra();
      $("#ocLs").innerHTML = R.length ? R.map(o => `<div class="row" data-oc="${esc(o.id)}"><div class="av" style="width:12px;height:44px;background:${corDe(o.natureza)}"></div><div style="flex:1;min-width:0">
        <div class="nm">${esc(o.natureza || "Ocorrência")}</div><div class="mt">${esc([dBR(o.data) + (o.hora ? " " + o.hora : ""), o.vtr ? "VTR " + o.vtr : "", (o.locais || [])[0] ? o.locais[0].endereco + (o.locais[0].bairro ? ", " + o.locais[0].bairro : "") : ""].filter(Boolean).join(" · "))}</div>
        <div class="mt">${esc((o.envolvidos || []).map(x => x.papel + ": " + x.nome).join(" · ")).slice(0, 220)}</div></div></div>`).join("") : `<div class="mt" style="padding:8px">${st.L.length ? "Nada neste filtro." : "Nenhuma ocorrência registrada ainda."}</div>`;
      if (st.layer) { st.layer.clearLayers(); const b = [];
        R.forEach(o => (o.locais || []).forEach(l => { if (l.lat == null) return; b.push([l.lat, l.lon]);
          const mk = L.circleMarker([l.lat, l.lon], { radius: 8, color: "#fff", weight: 2, fillColor: corDe(o.natureza), fillOpacity: .95 }).addTo(st.layer);
          mk.bindPopup(`<b>${esc(o.natureza)}</b><br>${esc(dBR(o.data))} ${esc(o.hora || "")}${l.rotulo ? "<br>" + esc(l.rotulo) : ""}<br>${esc(l.endereco)}<br><a href="#" data-ocp="${esc(o.id)}">Abrir ocorrência</a>`);
          mk.on("popupopen", ev => { const a = ev.popup.getElement && ev.popup.getElement(); const lk = a && a.querySelector("[data-ocp]"); if (lk) lk.onclick = x => { x.preventDefault(); detalhe(ctx, o.id); }; }); }));
        if (b.length && st.map) try { st.map.fitBounds(b, { padding: [24, 24], maxZoom: 16 }); } catch (e) { } }
    }
    st.off = db.collection("ocorrenciasRomu").orderBy("data", "desc").limit(2000).onSnapshot(s => { st.L = s.docs.map(d => ({ id: d.id, ...d.data() })); desenha(); }, e => { $("#ocLs").innerHTML = `<div style="color:#b91c1c">Sem acesso: ${esc(e.code || e.message)}</div>`; });
    st.redesenha = desenha;
  }
  function mostrar() { if (st && st.map) setTimeout(() => { st.map.invalidateSize(); if (st.redesenha) st.redesenha(); }, 80); }

  /* ---------------- nova ocorrência ---------------- */
  function nova(ctx, ed) {   // ed: { id, o } para editar uma ocorrência já salva
    const { db, ME } = ctx; const m = GMI_ABORD.modal("ocNovaM"); let O = null, mini = null;
    m.innerHTML = `<div class="bx"><div class="top"><h2>${ed ? "Editar ocorrência (ROMU)" : "Nova ocorrência (ROMU)"}</h2><button class="b" id="ocX">Fechar</button></div>
      <div class="priv">Relato com dados pessoais: fica só no sistema, atrás do login. A leitura é feita neste computador; nada vai para a IA.</div>
      <div class="cd"><b>1. Cole o relatório da ocorrência</b><textarea id="ocTxt" rows="10" placeholder="RELATÓRIO DE OCORRÊNCIA – GUARDA MUNICIPAL DE ITAJAÍ / ROMU&#10;Natureza: …&#10;Data/Hora: …&#10;Local: …&#10;Guarnição: VTR …&#10;&#10;ENVOLVIDOS&#10;* Conduzido: …, CPF …&#10;&#10;HISTÓRICO&#10;…"></textarea>
        <button class="b pri" id="ocLer" style="margin-top:6px">Ler relatório</button> <span class="mut" id="ocLerMsg"></span></div>
      <div id="ocPrev"></div><div class="err" id="ocErr"></div></div>`;
    const $ = s => m.querySelector(s);
    if (ed) { $("#ocTxt").value = ed.o.texto || ""; $("#ocLerMsg").textContent = "Corrija o relatório e toque em “Ler relatório”. A versão anterior fica guardada no histórico de edições."; }
    $("#ocX").onclick = () => { if (O && !confirm(ed ? "Sair sem salvar as alterações?" : "Sair sem salvar a ocorrência?")) return; m.hidden = true; m.innerHTML = ""; };
    $("#ocLer").onclick = async () => {
      O = ler($("#ocTxt").value); O.texto = $("#ocTxt").value.trim();
      if (ed && !O.texto) { $("#ocLerMsg").textContent = "Cole o relatório."; O = null; return; }
      if (!O.natureza && !O.historico) { $("#ocLerMsg").textContent = "Não reconheci o relatório. Confira se tem as linhas Natureza:, Data/Hora:, Local: e o HISTÓRICO."; O = null; return; }
      $("#ocLerMsg").textContent = "Procurando os envolvidos nos Abordados e os endereços no mapa…";
      const antL = ed ? (ed.o.locais || []) : [], antE = ed ? (ed.o.envolvidos || []) : [];
      for (const e of O.envolvidos) { const a = antE.find(x => x.abordadoId && ((e.cpf && x.cpf === e.cpf) || x.nome === e.nome)); e.ab = a ? { id: a.abordadoId, nome: a.nome, por: "edição anterior" } : await acha(db, e); e.cadastrar = !e.ab; }
      for (const l of O.locais) { const a = antL.find(x => busca(x.endereco) === busca(l.endereco) && busca(x.bairro) === busca(l.bairro) && x.lat != null);
        if (a) { l.lat = a.lat; l.lon = a.lon; l.fonte = a.fonte || "anterior"; continue; }
        const p = await geocode(l); if (p) { l.lat = p.lat; l.lon = p.lon; l.fonte = "OpenStreetMap"; } }
      $("#ocLerMsg").textContent = ""; prev();
    };
    function prev() {
      const lin = (k, v) => v ? `<div><label>${k}</label><div>${v}</div></div>` : "";
      $("#ocPrev").innerHTML = `<div class="cd"><b>2. Confira</b>
        <div class="g2"><div><label>Natureza</label><input type="text" id="ocNatI" value="${esc(O.natureza)}"></div><div><label>Data e hora</label><div style="display:flex;gap:6px"><input type="text" id="ocDataI" value="${esc(dBR(O.data))}" placeholder="dd/mm/aaaa"><input type="text" id="ocHoraI" value="${esc(O.hora)}" placeholder="hh:mm" style="max-width:90px"></div></div>
        ${lin("Guarnição", esc(O.guarnicao))}${lin("Equipe", esc(O.equipe.map(x => x.funcao + ": " + x.nome).join(" · ")))}</div>
        <h3>Envolvidos</h3>${O.envolvidos.length ? O.envolvidos.map((e, i) => `<div style="padding:6px 0;border-top:1px solid #dfe5f2"><b>${esc(e.papel)}:</b> ${esc(e.nome)}${e.cpf ? " · CPF " + esc(fmtCPF(e.cpf)) : ""}<br>
          ${e.ab ? `<span style="color:#15803d;font-weight:700">✓ Já está nos Abordados</span> <span class="mut">(pelo ${e.ab.por})</span>` : `<label style="display:flex;gap:8px;align-items:center;margin:4px 0;font-weight:500;font-size:14px;color:#0b1b3f;width:auto"><input type="checkbox" data-occ="${i}" ${e.cadastrar ? "checked" : ""} style="width:18px;height:18px;min-height:0;flex:none;margin:0"> Não está nos Abordados: cadastrar só com nome${e.cpf ? " e CPF" : ""}</label>`}</div>`).join("") : '<div class="mut">Nenhum envolvido reconhecido (seção ENVOLVIDOS).</div>'}
        ${O.veiculo.length ? `<h3>Veículo</h3><div>${esc(O.veiculo.map(x => (x.k ? x.k + ": " : "") + x.v).join(" · "))}</div>` : ""}
        ${O.apreensoes.length ? `<h3>Apreendido</h3><ul style="margin:4px 0 0 18px;padding:0">${O.apreensoes.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
        <h3>Locais no mapa</h3><div class="mut" style="margin-bottom:4px">Arraste o marcador se o ponto não estiver certo. Sem ponto? Clique no mapa para marcar o local que estiver sem ponto.</div>
        ${O.locais.map((l, i) => `<div style="font-size:14px"><b>${i + 1}.</b> ${esc(l.endereco)}${l.bairro ? ", " + esc(l.bairro) : ""}${l.rotulo ? " <span class='mut'>(" + esc(l.rotulo) + ")</span>" : ""} – <span id="ocLs${i}">${l.lat != null ? "no mapa" : "<b style='color:#b45309'>sem ponto</b>"}</span></div>`).join("") || '<div class="mut">Nenhum local reconhecido (linha Local:).</div>'}
        <div id="ocMini" style="height:280px;border-radius:10px;overflow:hidden;margin-top:6px;border:1px solid #c9d2e6"></div>
        <h3>Histórico</h3><div style="white-space:pre-wrap;font-size:14px;max-height:220px;overflow:auto;background:#fff;border:1px solid #dfe5f2;border-radius:10px;padding:8px">${esc(O.historico)}</div>
      </div><button class="b ok" id="ocSalvar" style="width:100%;min-height:50px;font-size:16px">${ed ? "Salvar alterações" : "Salvar ocorrência"}</button>`;
      m.querySelectorAll("[data-occ]").forEach(c => c.onchange = () => { O.envolvidos[+c.dataset.occ].cadastrar = c.checked; });
      try {
        mini = L.map($("#ocMini")).setView([-26.91, -48.67], 13); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mini);
        const pts = [], marca = (l, i) => { const mk = L.marker([l.lat, l.lon], { draggable: true, title: String(i + 1) }).addTo(mini).bindTooltip(String(i + 1), { permanent: true, direction: "top" }); mk.on("dragend", () => { const p = mk.getLatLng(); l.lat = p.lat; l.lon = p.lng; l.fonte = "ajustado"; }); };
        O.locais.forEach((l, i) => { if (l.lat != null) { marca(l, i); pts.push([l.lat, l.lon]); } });
        mini.on("click", ev => { const i = O.locais.findIndex(l => l.lat == null); if (i < 0) return; const l = O.locais[i]; l.lat = ev.latlng.lat; l.lon = ev.latlng.lng; l.fonte = "marcado"; marca(l, i); const s = $("#ocLs" + i); if (s) s.textContent = "marcado no mapa"; });
        setTimeout(() => { mini.invalidateSize(); if (pts.length) mini.fitBounds(pts, { padding: [30, 30], maxZoom: 17 }); }, 120);
      } catch (e) { }
      $("#ocSalvar").onclick = salvar;
    }
    async function salvar() {
      const err = $("#ocErr"); err.textContent = "";
      const nat = $("#ocNatI").value.trim(), dm = $("#ocDataI").value.match(/(\d{2})\/(\d{2})\/(\d{4})/), hm = $("#ocHoraI").value.match(/(\d{1,2}):(\d{2})/);
      if (!nat) { err.textContent = "Falta a natureza."; return; }
      if (!dm) { err.textContent = "Data no formato dd/mm/aaaa."; return; }
      const b = $("#ocSalvar"); b.disabled = true; b.textContent = "Salvando…";
      try {
        const uid = firebase.auth().currentUser.uid, ts = FV().serverTimestamp();
        for (const e of O.envolvidos) if (!e.ab && e.cadastrar) {
          const r = db.collection("abordados").doc();
          await r.set({ nome: e.nome, nomeBusca: busca(e.nome), cpf: e.cpf || "", rg: e.rg || "", fotos: {}, tatuagens: [], nAbordagens: 0, origem: "ocorrencia", criadoPor: uid, criadoEm: ts, criadoNome: ME.nome || "", atualizadoPor: uid, atualizadoEm: ts });
          e.ab = { id: r.id, nome: e.nome, por: "novo" };
        }
        const env = O.envolvidos.map(e => ({ papel: e.papel, nome: e.nome, cpf: e.cpf || "", rg: e.rg || "", abordadoId: e.ab ? e.ab.id : "" }));
        const doc = { natureza: nat, data: dm[3] + "-" + dm[2] + "-" + dm[1], hora: hm ? p2(hm[1]) + ":" + hm[2] : "", localTxt: O.localTxt, locais: O.locais.map(l => ({ rotulo: l.rotulo, endereco: l.endereco, bairro: l.bairro, lat: l.lat == null ? null : l.lat, lon: l.lon == null ? null : l.lon, fonte: l.fonte || "" })),
          guarnicao: O.guarnicao, vtr: O.vtr, equipe: O.equipe, envolvidos: env, cpfs: env.map(e => e.cpf).filter(Boolean), abordadoIds: env.map(e => e.abordadoId).filter(Boolean),
          veiculo: O.veiculo, apreensoes: O.apreensoes, historico: O.historico, texto: O.texto, atualizadoPor: uid, atualizadoEm: ts };
        let r;
        if (ed) {
          r = db.collection("ocorrenciasRomu").doc(ed.id);
          await r.update({ ...doc, atualizadoNome: ME.nome || "", edicoes: FV().arrayUnion({ em: Date.now(), por: ME.nome || uid, natureza: ed.o.natureza || "", data: ed.o.data || "", texto: ed.o.texto || "" }) });
        } else r = await db.collection("ocorrenciasRomu").add({ ...doc, criadoPor: uid, criadoEm: ts, criadoNome: ME.nome || "" });
        try { db.collection("abordadosAcessos").add({ uid, em: ts, acao: ed ? "edicao" : "ocorrencia", id: r.id }); } catch (e) { }
        m.hidden = true; m.innerHTML = ""; detalhe(ctx, r.id);
      } catch (e) { err.textContent = "Não foi possível salvar: " + (e.code || e.message); b.disabled = false; b.textContent = "Salvar ocorrência"; }
    }
  }

  /* ---------------- detalhe ---------------- */
  async function detalhe(ctx, id) {
    const { db } = ctx; const m = GMI_ABORD.modal("ocDet"); m.innerHTML = `<div class="bx"><div class="top"><h2>Carregando…</h2><button class="b" id="ocDx">Fechar</button></div></div>`;
    const fecha = () => { m.hidden = true; m.innerHTML = ""; }; m.querySelector("#ocDx").onclick = fecha;
    try { db.collection("abordadosAcessos").add({ uid: firebase.auth().currentUser.uid, em: FV().serverTimestamp(), acao: "ocorrencia", id }); } catch (e) { }
    try {
      const o = (await db.collection("ocorrenciasRomu").doc(id).get()).data() || {};
      m.innerHTML = `<div class="bx"><div class="top"><h2>${esc(o.natureza)}</h2><div style="display:flex;gap:6px"><button class="b pri" id="ocEd">Editar</button><button class="b" id="ocDx">Fechar</button></div></div>
        <div class="mut">${esc(dBR(o.data))}${o.hora ? " · " + esc(o.hora) : ""}${o.guarnicao ? " · " + esc(o.guarnicao) : ""}</div>
        ${(o.equipe || []).length ? `<div style="margin-top:4px;font-size:14px">${esc(o.equipe.map(x => x.funcao + ": " + x.nome).join(" · "))}</div>` : ""}
        <h3>Locais</h3>${(o.locais || []).map(l => `<div style="font-size:14px">${esc(l.endereco)}${l.bairro ? ", " + esc(l.bairro) : ""}${l.rotulo ? " <span class='mut'>(" + esc(l.rotulo) + ")</span>" : ""}${l.lat != null ? ` · <a href="https://www.google.com/maps?q=${l.lat},${l.lon}" target="_blank" rel="noopener">abrir no mapa</a>` : " · sem ponto"}</div>`).join("")}
        <h3>Envolvidos</h3>${(o.envolvidos || []).map(e => `<div style="padding:5px 0;border-top:1px solid #dfe5f2;font-size:14px"><b>${esc(e.papel)}:</b> ${esc(e.nome)}${e.cpf ? " · CPF " + esc(fmtCPF(e.cpf)) : ""} ${e.abordadoId ? `<button class="b" data-abf="${esc(e.abordadoId)}" style="min-height:30px;padding:4px 10px;font-size:13px">Ficha nos Abordados</button>` : ""}</div>`).join("") || '<div class="mut">Nenhum.</div>'}
        ${(o.veiculo || []).length ? `<h3>Veículo</h3><div style="font-size:14px">${esc(o.veiculo.map(x => (x.k ? x.k + ": " : "") + x.v).join(" · "))}</div>` : ""}
        ${(o.apreensoes || []).length ? `<h3>Apreendido</h3><ul style="margin:4px 0 0 18px;padding:0;font-size:14px">${o.apreensoes.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
        <h3>Histórico</h3><div style="white-space:pre-wrap;font-size:14px">${esc(o.historico)}</div>
        <p class="mut">Registrada${o.criadoNome ? " por " + esc(o.criadoNome) : ""}.${(o.edicoes || []).length ? ` Editada ${o.edicoes.length} vez(es); última por ${esc(o.edicoes[o.edicoes.length - 1].por)} em ${esc(new Date(o.edicoes[o.edicoes.length - 1].em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }))}.` : ""}</p>
        ${(o.edicoes || []).length ? `<details><summary class="mut" style="cursor:pointer">Ver versões anteriores</summary>${o.edicoes.slice().reverse().map(v => `<div class="cd" style="padding:8px 10px"><b>Antes da edição de ${esc(new Date(v.em).toLocaleString("pt-BR"))}</b> <span class="mut">(por ${esc(v.por)})</span><div style="white-space:pre-wrap;font-size:13px;max-height:200px;overflow:auto;margin-top:4px">${esc(v.texto)}</div></div>`).join("")}</details>` : ""}</div>`;
      m.querySelector("#ocDx").onclick = fecha;
      m.querySelector("#ocEd").onclick = () => { fecha(); nova(ctx, { id, o }); };
      m.querySelectorAll("[data-abf]").forEach(b => b.onclick = () => GMI_ABORD.ficha(ctx, b.dataset.abf));
    } catch (e) { m.querySelector(".bx").insertAdjacentHTML("beforeend", `<p class="err">Sem acesso: ${esc(e.code || e.message)}</p>`); }
  }

  window.GMI_OCROMU = { central, mostrar, detalhe, ler, locais };
})();

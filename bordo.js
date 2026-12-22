/* Diário de Bordo das Viaturas da GMI – mesmo modelo do Google Forms usado até hoje.
   Usado no app (preenchimento pelo motorista na entrada e na saída do serviço) e na Central (aba Viaturas › Diário de bordo).
   A lista de viaturas vem do Firestore; nada de frota fica neste arquivo. */
window.GMI_BORDO = (function () {
  const TURNOS = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOX"];
  const SETORES = ["SUPERVISÃO", "01", "02", "03", "04", "SANTA REGINA", "05", "GAMF", "GPCAMI", "ESCOLA GUARDADA", "REFORÇADA", "HORA EXTRA", "OFICINA/MECÂNICA/MANUTENÇÃO"];
  const GRUPOS = [
    { k: "seguranca", t: "SEGURANÇA", op: ["BOM", "RUIM"], itens: [["pneus", "ESTADO PNEUS"], ["estepe", "ESTEPE"], ["freios", "FREIOS"], ["fluidos", "FLUÍDOS MOTOR"], ["radio", "RÁDIO COMUNICADOR"], ["giroflex", "GIROFLEX / SIRENE"]] },
    { k: "acessorios", t: "ACESSÓRIOS", op: ["OK", "FALTANDO"], itens: [["cones", "5 CONES"], ["pasta", "PASTA DOCUMENTOS (cartão abastecimento, TRV, RRD, Termo constatação)"], ["talonario", "TALONÁRIO"]] },
    { k: "iluminacao", t: "ILUMINAÇÃO", op: ["OK", "QUEIMADO"], itens: [["dianteiros", "FARÓIS DIANTEIROS"], ["traseiros", "FARÓIS TRASEIROS"]] }
  ];
  const CONDICAO = ["SUJA", "RAZOÁVEL", "LIMPA"];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dataBR = d => d ? String(d).split("-").reverse().join("/") : "";

  /* setores do formulário a partir da guarnição (Setor 2 → 02, Escola Guardada, Reforçada...) */
  function setoresDe(g) {
    const r = [], txt = [g && g.setor, g && g.setor2, g && g.tipo].filter(Boolean).join(" | ");
    for (const m of txt.matchAll(/Setor\s*(\d)/gi)) r.push("0" + m[1]);
    const T = txt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (/SUPERVIS/.test(T)) r.push("SUPERVISÃO");
    if (/ESCOLA GUARDADA/.test(T)) r.push("ESCOLA GUARDADA");
    if (/REFORCADA/.test(T)) r.push("REFORÇADA");
    if (/AMBIENTAL|GAMF/.test(T)) r.push("GAMF");
    if (/MANUTEN/.test(T)) r.push("OFICINA/MECÂNICA/MANUTENÇÃO");
    return [...new Set(r)];
  }
  /* itens com problema (RUIM / FALTANDO / QUEIMADO) */
  function problemas(d) {
    const r = [];
    if (!d || d.feito === false || d.tipo === "saida") return r;
    for (const G of GRUPOS) for (const [k, n] of G.itens) { const v = (d[G.k] || {})[k]; if (v && v === G.op[1]) r.push(n.replace(/ \(.*\)/, "") + ": " + v); }
    return r;
  }
  function css() {
    if (document.getElementById("dbCss")) return;
    const s = document.createElement("style"); s.id = "dbCss";
    s.textContent = `.dbf label.t{display:block;font-weight:800;font-size:13px;margin:12px 0 4px}.dbf .req{color:#d93025}
.dbf .ops{display:flex;flex-wrap:wrap;gap:6px}.dbf .ops label,.dbf .mx label{display:inline-flex;align-items:center;gap:6px;padding:8px 11px;border:1.5px solid #c9d1e3;border-radius:12px;font-weight:700;font-size:13px;cursor:pointer;background:#fff;color:#1d2433}
.dbf .ops input,.dbf .mx input{accent-color:#003a9b;width:17px;height:17px;margin:0}
.dbf .ops label:has(input:checked){border-color:#003a9b;background:#e8efff}
.dbf .mx{width:100%;border-collapse:separate;border-spacing:0 5px}.dbf .mx td{padding:4px;font-size:13px;color:#1d2433}.dbf .mx td:first-child{font-weight:700;background:#f4f6fa;border-radius:10px 0 0 10px;padding:8px}
.dbf .mx td:not(:first-child){text-align:center;background:#f4f6fa;width:92px}.dbf .mx td:last-child{border-radius:0 10px 10px 0}
.dbf .mx th{font-size:11px;font-weight:800;color:#55607a;text-align:center}
.dbf .mx label{padding:6px 8px;border:0;background:transparent}
.dbf .mx label:has(input[value="RUIM"]:checked),.dbf .mx label:has(input[value="FALTANDO"]:checked),.dbf .mx label:has(input[value="QUEIMADO"]:checked){background:#ffe1e1;color:#a01818}
.dbf .mx label:has(input[value="BOM"]:checked),.dbf .mx label:has(input[value="OK"]:checked){background:#dff5e8;color:#11683a}
.dbf .hd{background:#003a9b;color:#fff;border-radius:12px;padding:10px 14px;font-weight:800;letter-spacing:.3px;margin:4px 0 2px}
.dbf input[type=text],.dbf input[type=date],.dbf input[type=time],.dbf input[inputmode],.dbf textarea{width:100%;box-sizing:border-box}
.dbf .rapido{margin:8px 0 0;display:flex;gap:6px;flex-wrap:wrap}`;
    document.head.appendChild(s);
  }
  /* desenha o formulário. o = {tipo:"entrada"|"saida", vtrs:[[prefixo,placa]], listaNomes:"id do datalist", pre:{...}} */
  function formulario(el, o) {
    css(); o = o || {}; const p = o.pre || {};
    const radios = (nome, ops, val) => `<div class="ops">${ops.map(v => `<label><input type="radio" name="${nome}" value="${esc(v)}"${val === v ? " checked" : ""}>${esc(v)}</label>`).join("")}</div>`;
    const vt = (o.vtrs || []).map(v => String(v[0])).filter(Boolean);
    if (p.vtr && !vt.includes(String(p.vtr))) vt.unshift(String(p.vtr));
    el.innerHTML = `<div class="dbf">
 <label class="t">ENTRADA OU SAÍDA <span class="req">*</span></label>${radios("dbTipo", ["Entrada", "Saída"], p.tipo === "saida" ? "Saída" : p.tipo === "entrada" ? "Entrada" : "")}
 <div class="hd" id="dbHd">${p.tipo === "saida" ? "SAÍDA SERVIÇO" : "ENTRADA SERVIÇO"}</div>
 <div style="display:flex;gap:8px"><div style="flex:1"><label class="t" for="dbData">DATA <span class="req">*</span></label><input type="date" id="dbData" value="${esc(p.data || "")}"></div>
 <div style="flex:1"><label class="t" for="dbHora">HORÁRIO <span class="req">*</span></label><input type="time" id="dbHora" value="${esc(p.hora || "")}"></div></div>
 <label class="t">TURNO <span class="req">*</span></label>${radios("dbTurno", TURNOS, p.turno)}
 <label class="t" for="dbVtr">VTR <span class="req">*</span></label><select id="dbVtr"><option value="">Escolher…</option>${vt.map(v => `<option${String(p.vtr) === v ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>
 <div id="dbSoEnt1"><label class="t">SETOR <span class="req">*</span></label><div class="ops">${SETORES.map(v => `<label><input type="checkbox" name="dbSetor" value="${esc(v)}"${(p.setores || []).includes(v) ? " checked" : ""}>${esc(v)}</label>`).join("")}</div></div>
 <label class="t" for="dbKm">QUILOMETRAGEM <span class="req">*</span></label><input id="dbKm" inputmode="numeric" placeholder="Km do painel" value="${esc(p.km || "")}">
 <div id="dbSoEnt2">${GRUPOS.map(G => `<label class="t">${G.t} <span class="req">*</span></label><table class="mx"><thead><tr><th></th><th>${G.op[0]}</th><th>${G.op[1]}</th></tr></thead><tbody>${G.itens.map(([k, n]) => `<tr><td>${esc(n)}</td>${G.op.map(v => `<td><label><input type="radio" name="db_${G.k}_${k}" value="${v}"${((p[G.k] || {})[k]) === v ? " checked" : ""}></label></td>`).join("")}</tr>`).join("")}</tbody></table>
 <div class="rapido"><button type="button" class="sm" data-todos="${G.k}">Tudo ${G.op[0]}</button></div>`).join("")}
 <label class="t">CONDIÇÃO <span class="req">*</span></label>${radios("dbCond", CONDICAO, p.condicao)}</div>
 <label class="t" for="dbObs" id="dbObsL"></label><textarea id="dbObs" rows="3">${esc(p.obs || "")}</textarea>
 <label class="t" for="dbCondutor">CONDUTOR <span class="req">*</span></label><input type="text" id="dbCondutor" ${o.listaNomes ? `list="${o.listaNomes}"` : ""} autocomplete="off" value="${esc(p.condutor || "")}" placeholder="GM …">
</div>`;
    const q = s => el.querySelector(s);
    /* a saída do serviço (como no Google Forms) só tem data, horário, turno, VTR, km, observações e condutor */
    const modo = () => { const sai = val("dbTipo") === "Saída"; q("#dbHd").textContent = sai ? "SAÍDA SERVIÇO" : "ENTRADA SERVIÇO"; q("#dbSoEnt1").hidden = sai; q("#dbSoEnt2").hidden = sai;
      q("#dbObsL").textContent = sai ? "OBSERVAÇÕES da VTR (descreva o(s) item(ns) faltante(s) / defeito(s) da viatura conforme check list preenchido)" : "OBSERVAÇÕES da VTR (descreva o(s) item(ns) faltante(s) / defeito(s) da viatura conforme check list preenchido acima)"; };
    el.querySelectorAll('input[name="dbTipo"]').forEach(r => r.onchange = modo);
    el.querySelectorAll("[data-todos]").forEach(b => b.onclick = () => { const G = GRUPOS.find(x => x.k === b.dataset.todos); for (const [k] of G.itens) { const r = el.querySelector(`input[name="db_${G.k}_${k}"][value="${G.op[0]}"]`); if (r) r.checked = true; } });
    const val = n => (el.querySelector(`input[name="${n}"]:checked`) || {}).value || "";
    function coletar() {
      const d = {
        tipo: val("dbTipo") === "Saída" ? "saida" : val("dbTipo") === "Entrada" ? "entrada" : "",
        data: q("#dbData").value, hora: q("#dbHora").value, turno: val("dbTurno"), vtr: q("#dbVtr").value,
        setores: [...el.querySelectorAll('input[name="dbSetor"]:checked')].map(x => x.value),
        km: q("#dbKm").value.replace(/\D/g, ""), condicao: val("dbCond"), obs: q("#dbObs").value.trim(), condutor: q("#dbCondutor").value.trim(), feito: true
      };
      if (d.tipo === "saida") { d.setores = []; d.condicao = ""; return d; }
      for (const G of GRUPOS) { d[G.k] = {}; for (const [k] of G.itens) d[G.k][k] = val(`db_${G.k}_${k}`); }
      return d;
    }
    function erro(d) {
      d = d || coletar(); const f = [];
      if (!d.tipo) f.push("Entrada ou saída"); if (!d.data) f.push("Data"); if (!d.hora) f.push("Horário"); if (!d.turno) f.push("Turno");
      if (!d.vtr) f.push("VTR"); const ent = d.tipo !== "saida"; if (ent && !d.setores.length) f.push("Setor"); if (!d.km) f.push("Quilometragem");
      if (ent) for (const G of GRUPOS) { const fal = G.itens.filter(([k]) => !d[G.k][k]); if (fal.length) f.push(G.t.charAt(0) + G.t.slice(1).toLowerCase() + " (" + fal.map(x => x[1].replace(/ \(.*\)/, "").toLowerCase()).join(", ") + ")"); }
      if (ent && !d.condicao) f.push("Condição"); if (!d.condutor) f.push("Condutor");
      if (f.length) return "Falta preencher: " + f.join("; ") + ".";
      if (problemas(d).length && d.obs.length < 5) return "Há item RUIM, FALTANDO ou QUEIMADO: descreva em Observações.";
      return "";
    }
    modo();
    return { coletar, erro };
  }
  function resumo(d) {
    if (d.feito === false) return `${d.tipo === "saida" ? "Saída" : "Entrada"} – NÃO PREENCHIDO (${d.motivo || "o GM optou por não fazer"})`;
    const L = [`Diário de bordo – ${d.tipo === "saida" ? "SAÍDA" : "ENTRADA"} SERVIÇO`, `Data: ${dataBR(d.data)} ${d.hora || ""} • Turno: ${d.turno || ""}`, `VTR: ${d.vtr || ""}${d.placa ? " (" + d.placa + ")" : ""} • Setor: ${(d.setores || []).join(", ")} • Km: ${d.km || ""}`];
    if (d.tipo === "saida") L[2] = `VTR: ${d.vtr || ""}${d.placa ? " (" + d.placa + ")" : ""} • Km: ${d.km || ""}`;
    else for (const G of GRUPOS) L.push(`${G.t}: ` + G.itens.map(([k, n]) => `${n.replace(/ \(.*\)/, "")} ${(d[G.k] || {})[k] || "—"}`).join("; "));
    if (d.tipo !== "saida") L.push(`CONDIÇÃO: ${d.condicao || ""}`); if (d.obs) L.push(`OBSERVAÇÕES: ${d.obs}`); L.push(`CONDUTOR: ${d.condutor || ""}`);
    return L.join("\n");
  }
  function csv(lista) {
    const cab = ["Data", "Horário", "Entrada/Saída", "Preenchido", "Turno", "VTR", "Placa", "Setor", "Km"];
    for (const G of GRUPOS) for (const [, n] of G.itens) cab.push(n.replace(/ \(.*\)/, ""));
    cab.push("Condição", "Observações", "Condutor", "Registrado por", "Problemas");
    const c = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const linhas = lista.map(d => { const r = [dataBR(d.data), d.hora, d.tipo === "saida" ? "Saída" : "Entrada", d.feito === false ? "Não" : "Sim", d.turno, d.vtr, d.placa, (d.setores || []).join(", "), d.km];
      for (const G of GRUPOS) for (const [k] of G.itens) r.push((d[G.k] || {})[k] || "");
      r.push(d.condicao, d.obs, d.condutor, d.nome, problemas(d).join("; ")); return r.map(c).join(";"); });
    return "\ufeff" + [cab.map(c).join(";"), ...linhas].join("\r\n");
  }
  return { TURNOS, SETORES, GRUPOS, CONDICAO, setoresDe, problemas, formulario, resumo, csv };
})();

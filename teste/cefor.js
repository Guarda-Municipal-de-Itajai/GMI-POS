/* Centro de Formação e Aperfeiçoamento da Guarda Municipal de Itajaí – CEFOR-GMI (LC 274/2014, arts. 9º-A a 9º-D, LC 538/2026). 01/01/2027.
   Central › área Comando › grupo "Centro de Ensino": Painel, Instruções, Cursos obrigatórios, Cadastro de ensino, Plano anual,
   Registro acadêmico e Encargos de ensino. Altera: Diretor Acadêmico de Ensino e Adm (GMI.pode(ME,"ceforEd")); veem também o
   Comandante e os diretores (GMI.pode(ME,"ceforVer")).
   Coleções (só no Firestore, nada no repositório):
     ceforEnsino/{id}   instrutores, monitores e conteudistas (art. 9º-D): { mat, nome, funcoes[], areas, habilitacao, validade, externo, instituicao, ativo, obs }
     ceforPlano/{ano}   plano anual de formação e capacitação (art. 9º-C, II): { itens:{id:{...}}, status, enviadoEm, aprovado... }
     ceforTurmas/{id}   registro acadêmico (art. 9º-C, VII): { titulo, tipo, inicio, fim, carga, conta80, instrutores[], alunos:{mat:{nome,horas,nota,sit}} }
     ceforEncargos/{id} encargos de ensino com dois atestos: o Diretor e outro servidor, nenhum deles o beneficiário (art. 9º-C, VIII) */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const dBr = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const num = v => { const n = +String(v == null ? "" : v).replace(",", "."); return isFinite(n) ? n : 0; };
  const fmt = n => String(Math.round(n * 10) / 10).replace(".", ",");
  const FUN = { instrutor: "Instrutor", monitor: "Monitor", conteudista: "Conteudista" };
  const TIPOS = { formacao: "Curso de formação (ingresso, 600 h)", qualificacao: "Qualificação profissional anual (80 h)", progressao: "Capacitação para progressão (60 h)", aperfeicoamento: "Aperfeiçoamento / atualização", especializacao: "Especialização", treinamento: "Treinamento / instrução", outro: "Outro" };
  const SIT = { andamento: "Em andamento", aprovado: "Aprovado", reprovado: "Reprovado", desistente: "Desistente" };
  const META = 80;   // art. 8º, II: 80 h anuais de qualificação profissional
  let C = null, G = [], P = [], PLANO = {}, T = [], E = [], ok = {}, ano = String(new Date().getFullYear()), EL = {}, msg = {};
  const podeEd = () => GMI.pode(C.ME, "ceforEd");
  const gPor = m => G.find(g => g.id === String(m));
  const nomeG = g => g ? (g.nomeGuerra ? (/^gm\s/i.test(g.nomeGuerra) ? g.nomeGuerra : "GM " + g.nomeGuerra) : g.nome || g.id) : "";
  const quem = () => ({ atualizadoPor: C.ME.nome || "", atualizadoUid: (firebase.auth().currentUser || {}).uid || C.ME.uid, atualizadoEm: Date.now() });
  const meuUid = () => (firebase.auth().currentUser || {}).uid || C.ME.uid;
  function erro(k, e) { msg[k] = "Não foi possível: " + (e && (e.code === "permission-denied" ? "sem permissão" : e.code || e.message) || e); R(k); }
  const R = k => { if (k === "cef") painel(); if (k === "cefc") cadastro(); if (k === "cefp") plano(); if (k === "cefr") registro(); if (k === "cefe") encargos(); };
  const redesenha = () => ["cef", "cefc", "cefp", "cefr", "cefe"].forEach(k => { if (EL[k] && !EL[k].querySelector("[data-editando]")) R(k); });
  const caixa = k => `<p class="err" style="margin:4px 0">${esc(msg[k] || "")}</p>`;
  const selGuarda = (id, vazio) => `<select id="${id}"><option value="">${esc(vazio || "Escolha o guarda")}</option>${G.slice().sort((a, b) => nomeG(a).localeCompare(nomeG(b), "pt-BR")).map(g => `<option value="${esc(g.id)}">${esc(nomeG(g))} · ${esc(g.id)}</option>`).join("")}</select>`;
  function janela(titulo, corpo) {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>body{font:10pt Arial,Helvetica,sans-serif;margin:0;color:#111}h1{font-size:14pt;margin:4px 0 8px}h2{font-size:11pt;color:#0b2a5b;margin:12px 0 4px}
      table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eef1f7}.ass{display:flex;gap:40px;margin-top:36px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:9pt}@page{size:A4;margin:12mm}</style></head><body>
      ${GMI.timbre("Centro de Formação e Aperfeiçoamento – CEFOR-GMI")}${corpo}${GMI.rodapeDoc(C.ME.nome || "")}</body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
  }

  /* ---------------- dados ---------------- */
  function ouvir() {
    const db = C.db;
    db.collection("guardas_pub").get().then(s => { G = s.docs.map(d => ({ id: d.id, ...d.data() })); ok.g = true; redesenha(); }).catch(() => { ok.g = true; });
    db.collection("ceforEnsino").onSnapshot(s => { P = s.docs.map(d => ({ id: d.id, ...d.data() })); ok.p = true; redesenha(); }, e => erro("cefc", e));
    db.collection("ceforTurmas").onSnapshot(s => { T = s.docs.map(d => ({ id: d.id, ...d.data() })); ok.t = true; redesenha(); }, e => erro("cefr", e));
    db.collection("ceforEncargos").onSnapshot(s => { E = s.docs.map(d => ({ id: d.id, ...d.data() })); ok.e = true; redesenha(); }, e => erro("cefe", e));
    ouvirPlano();
  }
  let subP = null;
  function ouvirPlano() { if (subP) subP(); subP = C.db.collection("ceforPlano").doc(ano).onSnapshot(d => { PLANO[ano] = d.exists ? d.data() : {}; redesenha(); }, e => erro("cefp", e)); }
  /* horas de qualificação no ano por matrícula (turmas que contam para as 80 h, com o aluno aprovado ou em andamento) */
  function horasAno(a) {
    const H = {}; for (const t of T) { if (!t.conta80 || String(t.inicio || "").slice(0, 4) !== a) continue;
      for (const [m, x] of Object.entries(t.alunos || {})) if (x && x.sit !== "reprovado" && x.sit !== "desistente") H[m] = (H[m] || 0) + num(x.horas); }
    return H;
  }

  /* ---------------- Painel ---------------- */
  function painel() {
    const el = EL.cef; if (!el) return;
    const pl = PLANO[ano] || {}, itens = Object.keys(pl.itens || {}).length, H = horasAno(ano), abaixo = G.filter(g => (H[g.id] || 0) < META).length;
    const ativos = P.filter(p => p.ativo !== false), vence = ativos.filter(p => p.validade && p.validade <= new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10));
    const andam = T.filter(t => (t.fim || "9") >= hoje() && (t.inicio || "") <= hoje()), pend = E.filter(x => x.status === "pendente");
    const card = (t, n, txt, aba, cor) => `<div class="card" style="margin:0;border-left:5px solid ${cor}"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">${esc(t)}</h3><b style="font-size:22px;color:${cor}">${n}</b></div><p class="mut" style="margin:6px 0">${txt}</p>${aba ? `<button class="sm" data-cefir="${aba}">Abrir ›</button>` : ""}</div>`;
    el.innerHTML = `<h2 style="margin-top:0">Centro de Formação e Aperfeiçoamento – CEFOR-GMI</h2>
      <p class="mut" style="margin-top:0">Formação, capacitação, treinamento e aperfeiçoamento dos guardas (LC 274/2014, arts. 9º-A a 9º-D). Direção: Diretor Acadêmico de Ensino.${podeEd() ? "" : " <b>Somente visualização.</b>"}</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">
      ${card("Instruções", "", "Calendário das instruções, área do instrutor e avaliações.", "cefi", "#60a5fa")}
      ${card("Cadastro de ensino", ativos.length, `instrutores, monitores e conteudistas ativos${vence.length ? ` · <b style="color:#f4b400">${vence.length} habilitação(ões) vencendo em 60 dias</b>` : ""}`, "cefc", "#22c55e")}
      ${card("Plano anual " + ano, itens, `ação(ões) no plano · ${esc({ enviado: "enviado à Coordenação", aprovado: "aprovado pela Coordenação" }[pl.status] || "em elaboração")}`, "cefp", "#a78bfa")}
      ${card("Registro acadêmico", andam.length, `turma(s) em andamento · ${T.length} no total`, "cefr", "#38bdf8")}
      ${card("Qualificação anual (80 h)", abaixo, `guarda(s) abaixo de ${META} h em ${ano} (art. 8º, II)`, "cefr", abaixo ? "#f87171" : "#22c55e")}
      ${card("Encargos de ensino", pend.length, "aguardando atesto (o Diretor e outro servidor; art. 9º-C, VIII)", "cefe", pend.length ? "#f4b400" : "#64748b")}
      ${card("Cursos obrigatórios", "", "Cursos com validade (lançados aqui ou na ficha funcional), com aviso antes de vencer.", "cur", "#94a3b8")}
      </div>`;
  }

  /* ---------------- Cadastro de ensino (art. 9º-D) ---------------- */
  let cadEd = null, cadF = "";
  function cadastro() {
    const el = EL.cefc; if (!el) return; const ed = podeEd();
    const L = P.filter(p => !cadF || (p.funcoes || []).includes(cadF)).sort((a, b) => (a.ativo === false) - (b.ativo === false) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
    const x = cadEd == null ? null : cadEd === "novo" ? {} : (P.find(p => p.id === cadEd) || {});
    el.innerHTML = `<h2 style="margin-top:0">Cadastro de ensino</h2><p class="mut" style="margin-top:0">Instrutores, monitores e conteudistas do CEFOR-GMI (art. 9º-D): encargos eventuais, não são cargos. Guardas da GMI ou profissionais externos credenciados.</p>${caixa("cefc")}
      <div class="acts"><select id="ccF"><option value="">Todas as funções</option>${Object.entries(FUN).map(([k, v]) => `<option value="${k}" ${k === cadF ? "selected" : ""}>${v}</option>`).join("")}</select>${ed ? '<button class="pri" id="ccN">+ Cadastrar</button>' : ""}<button id="ccImp">🖨 Imprimir</button></div>
      ${x ? `<div class="card" data-editando="1" style="margin:8px 0"><b>${x.id ? "Editar" : "Novo cadastro"}</b>
        <div class="g2"><div><label>Guarda da GMI</label>${selGuarda("ccG", "— profissional externo —")}</div><div><label>Nome (externo)</label><input id="ccNome" value="${esc(x.externo ? x.nome : "")}" maxlength="100"></div>
        <div><label>Instituição (externo)</label><input id="ccInst" value="${esc(x.instituicao || "")}" maxlength="100"></div><div><label>Funções</label><div>${Object.entries(FUN).map(([k, v]) => `<label style="display:inline-flex;gap:6px;margin-right:12px"><input type="checkbox" data-ccf="${k}" ${(x.funcoes || []).includes(k) ? "checked" : ""} style="width:auto;min-height:0"> ${v}</label>`).join("")}</div></div>
        <div style="grid-column:1/-1"><label>Áreas de conhecimento (ex.: tiro defensivo, APH, legislação)</label><input id="ccArea" value="${esc(x.areas || "")}" maxlength="300"></div>
        <div><label>Habilitação / certificação</label><input id="ccHab" value="${esc(x.habilitacao || "")}" maxlength="200"></div><div><label>Válida até</label><input type="date" id="ccVal" value="${esc(x.validade || "")}"></div>
        <div style="grid-column:1/-1"><label>Observação</label><input id="ccObs" value="${esc(x.obs || "")}" maxlength="300"></div>
        <div><label><input type="checkbox" id="ccAt" ${x.ativo === false ? "" : "checked"} style="width:auto;min-height:0"> Ativo</label></div></div>
        <div class="acts"><button class="pri" id="ccS">Salvar</button><button id="ccC">Cancelar</button></div></div>` : ""}
      ${L.length ? `<table><thead><tr><th>Nome</th><th>Funções</th><th>Áreas</th><th>Habilitação</th><th>Situação</th><th></th></tr></thead><tbody>${L.map(p => { const venc = p.validade && p.validade < hoje();
        return `<tr${p.ativo === false ? ' style="opacity:.55"' : ""}><td>${esc(p.nome || "")}${p.externo ? `<div class="mut" style="font-size:12px">externo${p.instituicao ? " · " + esc(p.instituicao) : ""}</div>` : `<div class="mut" style="font-size:12px">${esc(p.mat || "")}</div>`}</td><td>${(p.funcoes || []).map(f => FUN[f]).join(", ")}</td><td>${esc(p.areas || "")}</td>
          <td>${esc(p.habilitacao || "—")}${p.validade ? `<div style="font-size:12px;color:${venc ? "#f87171" : "inherit"}">até ${dBr(p.validade)}${venc ? " – vencida" : ""}</div>` : ""}</td><td>${p.ativo === false ? "Inativo" : "Ativo"}</td><td>${ed ? `<button class="sm" data-cce="${p.id}">Editar</button>` : ""}</td></tr>`; }).join("")}</tbody></table>` : '<p class="mut">Ninguém cadastrado ainda.</p>'}`;
    const $ = s => el.querySelector(s);
    $("#ccF").onchange = e => { cadF = e.target.value; cadastro(); };
    $("#ccImp").onclick = () => janela("Cadastro de ensino – CEFOR-GMI", `<h1>Cadastro de instrutores, monitores e conteudistas</h1><table><tr><th>Nome</th><th>Funções</th><th>Áreas</th><th>Habilitação</th><th>Situação</th></tr>${L.map(p => `<tr><td>${esc(p.nome || "")}${p.externo ? " (externo" + (p.instituicao ? ", " + esc(p.instituicao) : "") + ")" : " · " + esc(p.mat || "")}</td><td>${(p.funcoes || []).map(f => FUN[f]).join(", ")}</td><td>${esc(p.areas || "")}</td><td>${esc(p.habilitacao || "")}${p.validade ? " – até " + dBr(p.validade) : ""}</td><td>${p.ativo === false ? "Inativo" : "Ativo"}</td></tr>`).join("")}</table><div class="ass"><div>Diretor Acadêmico de Ensino</div></div>`);
    if (!ed) return;
    $("#ccN").onclick = () => { cadEd = "novo"; cadastro(); };
    el.querySelectorAll("[data-cce]").forEach(b => b.onclick = () => { cadEd = b.dataset.cce; cadastro(); });
    if (x) {
      if (x.mat && $("#ccG")) $("#ccG").value = x.mat;
      $("#ccC").onclick = () => { cadEd = null; cadastro(); };
      $("#ccS").onclick = async () => {
        const mat = $("#ccG").value, g = gPor(mat), nomeExt = $("#ccNome").value.trim(), funcoes = [...el.querySelectorAll("[data-ccf]")].filter(c => c.checked).map(c => c.dataset.ccf);
        if (!mat && !nomeExt) { msg.cefc = "Escolha o guarda ou escreva o nome do profissional externo."; return cadastro(); }
        if (!funcoes.length) { msg.cefc = "Marque ao menos uma função."; return cadastro(); }
        const d = { mat: mat || "", nome: g ? nomeG(g) : nomeExt, externo: !mat, instituicao: mat ? "" : $("#ccInst").value.trim(), funcoes, areas: $("#ccArea").value.trim(), habilitacao: $("#ccHab").value.trim(), validade: $("#ccVal").value, obs: $("#ccObs").value.trim(), ativo: $("#ccAt").checked, ...quem() };
        try { if (x.id) await C.db.collection("ceforEnsino").doc(x.id).set(d, { merge: true }); else await C.db.collection("ceforEnsino").add(d); msg.cefc = ""; cadEd = null; cadastro(); } catch (e) { erro("cefc", e); }
      };
    }
  }

  /* ---------------- Plano anual (art. 9º-C, II) ---------------- */
  let plAdd = false;
  function plano() {
    const el = EL.cefp; if (!el) return; const ed = podeEd(), pl = PLANO[ano] || {}, It = Object.entries(pl.itens || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => String(a.mesIni || "").localeCompare(String(b.mesIni || "")));
    const trav = pl.status === "aprovado", anoAt = new Date().getFullYear(), totH = It.reduce((a, x) => a + num(x.carga), 0);
    el.innerHTML = `<h2 style="margin-top:0">Plano anual de formação e capacitação</h2><p class="mut" style="margin-top:0">Elaborado pelo Diretor Acadêmico de Ensino e submetido à aprovação do Coordenador da Guarda Municipal (art. 9º-C, II).</p>${caixa("cefp")}
      <div class="acts" style="align-items:center"><label>Ano <select id="cpAno">${[anoAt - 1, anoAt, anoAt + 1].map(a => `<option ${String(a) === ano ? "selected" : ""}>${a}</option>`).join("")}</select></label>
        <span class="mut">Situação: <b>${esc({ enviado: "enviado à Coordenação em " + dBr(pl.enviadoEm), aprovado: "aprovado" + (pl.aprovadoPor ? " por " + pl.aprovadoPor : "") + (pl.aprovadoEm ? " em " + dBr(pl.aprovadoEm) : "") }[pl.status] || "em elaboração")}</b></span>
        ${ed && !trav ? '<button class="pri" id="cpN">+ Ação</button>' : ""}${ed && It.length && pl.status !== "enviado" && !trav ? '<button class="ok" id="cpEnv">Marcar como enviado à Coordenação</button>' : ""}${ed && pl.status === "enviado" ? '<button class="ok" id="cpApr">Registrar aprovação da Coordenação</button>' : ""}<button id="cpImp">🖨 Imprimir para a Coordenação</button></div>
      ${plAdd && ed ? `<div class="card" data-editando="1" style="margin:8px 0"><b>Nova ação do plano</b><div class="g2">
        <div style="grid-column:1/-1"><label>Título</label><input id="cpT" maxlength="150" placeholder="Ex.: Qualificação profissional anual 2027"></div>
        <div><label>Tipo</label><select id="cpTi">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div><div><label>Carga horária (h)</label><input id="cpC" inputmode="numeric" maxlength="4"></div>
        <div><label>Mês de início</label><input type="month" id="cpMi" min="${ano}-01" max="${ano}-12"></div><div><label>Mês de término</label><input type="month" id="cpMf" min="${ano}-01" max="${ano}-12"></div>
        <div><label>Público (quem participa)</label><input id="cpP" maxlength="150" placeholder="Ex.: todo o efetivo"></div><div><label>Vagas / turmas</label><input id="cpV" maxlength="60"></div>
        <div style="grid-column:1/-1"><label>Instrutores previstos e observações</label><input id="cpO" maxlength="300"></div></div>
        <div class="acts"><button class="pri" id="cpS">Adicionar</button><button id="cpX">Cancelar</button></div></div>` : ""}
      ${It.length ? `<table><thead><tr><th>Ação</th><th>Tipo</th><th>Período</th><th>Carga</th><th>Público</th><th></th></tr></thead><tbody>${It.map(x => `<tr><td><b>${esc(x.titulo)}</b>${x.obs ? `<div class="mut" style="font-size:12px">${esc(x.obs)}</div>` : ""}</td><td>${esc(TIPOS[x.tipo] || x.tipo)}</td><td>${esc(mesBr(x.mesIni))}${x.mesFim && x.mesFim !== x.mesIni ? " a " + esc(mesBr(x.mesFim)) : ""}</td><td>${fmt(num(x.carga))} h</td><td>${esc(x.publico || "")}${x.vagas ? `<div class="mut" style="font-size:12px">${esc(x.vagas)}</div>` : ""}</td><td>${ed && !trav ? `<a href="#" data-cpx="${x.id}" style="color:#f87171">tirar</a>` : ""}</td></tr>`).join("")}
        <tr><td colspan="3"><b>Total</b></td><td><b>${fmt(totH)} h</b></td><td colspan="2"></td></tr></tbody></table>` : '<p class="mut">Nenhuma ação no plano deste ano.</p>'}`;
    const $ = s => el.querySelector(s);
    $("#cpAno").onchange = e => { ano = e.target.value; ouvirPlano(); plano(); };
    $("#cpImp").onclick = () => janela("Plano anual " + ano + " – CEFOR-GMI", `<h1>Plano anual de formação e capacitação – ${ano}</h1><p>Submetido à aprovação do Coordenador da Guarda Municipal (LC 274/2014, art. 9º-C, II).</p>
      <table><tr><th>Ação</th><th>Tipo</th><th>Período</th><th>Carga</th><th>Público</th></tr>${It.map(x => `<tr><td>${esc(x.titulo)}${x.obs ? "<br><small>" + esc(x.obs) + "</small>" : ""}</td><td>${esc(TIPOS[x.tipo] || x.tipo)}</td><td>${esc(mesBr(x.mesIni))}${x.mesFim && x.mesFim !== x.mesIni ? " a " + esc(mesBr(x.mesFim)) : ""}</td><td>${fmt(num(x.carga))} h</td><td>${esc(x.publico || "")}${x.vagas ? " · " + esc(x.vagas) : ""}</td></tr>`).join("")}<tr><th colspan="3">Total</th><th>${fmt(totH)} h</th><th></th></tr></table>
      <div class="ass"><div>Diretor Acadêmico de Ensino</div><div>Coordenador da Guarda Municipal<br>(aprovação)</div></div>`);
    if (!ed) return;
    if ($("#cpN")) $("#cpN").onclick = () => { plAdd = true; plano(); };
    if ($("#cpX")) $("#cpX").onclick = () => { plAdd = false; plano(); };
    const grava = async (d, m) => { try { await C.db.collection("ceforPlano").doc(ano).set({ ...d, ...quem() }, { merge: true }); msg.cefp = m || ""; } catch (e) { erro("cefp", e); } };
    if ($("#cpS")) $("#cpS").onclick = async () => { const t = $("#cpT").value.trim(); if (!t) { msg.cefp = "Escreva o título."; return plano(); }
      plAdd = false; await grava({ itens: { ["i" + Date.now().toString(36)]: { titulo: t, tipo: $("#cpTi").value, carga: $("#cpC").value.replace(/\D/g, ""), mesIni: $("#cpMi").value, mesFim: $("#cpMf").value || $("#cpMi").value, publico: $("#cpP").value.trim(), vagas: $("#cpV").value.trim(), obs: $("#cpO").value.trim() } }, status: pl.status || "elaboracao" }); };
    el.querySelectorAll("[data-cpx]").forEach(a => a.onclick = async e => { e.preventDefault(); if (!confirm("Tirar esta ação do plano?")) return;
      try { await C.db.collection("ceforPlano").doc(ano).update({ ["itens." + a.dataset.cpx]: firebase.firestore.FieldValue.delete(), ...quem() }); } catch (er) { erro("cefp", er); } });
    if ($("#cpEnv")) $("#cpEnv").onclick = () => grava({ status: "enviado", enviadoEm: hoje() }, "Plano marcado como enviado à Coordenação.");
    if ($("#cpApr")) $("#cpApr").onclick = () => { const por = prompt("Aprovado por (nome do Coordenador):", ""); if (por == null) return; grava({ status: "aprovado", aprovadoPor: por.trim().slice(0, 100), aprovadoEm: hoje() }, "Aprovação registrada."); };
  }
  const mesBr = m => { const x = String(m || "").match(/^(\d{4})-(\d{2})$/); return x ? `${x[2]}/${x[1]}` : ""; };

  /* ---------------- Registro acadêmico (art. 9º-C, VII) ---------------- */
  let tSel = null, tNova = false, rAno = ano, busca = "";
  function registro() {
    const el = EL.cefr; if (!el) return; const ed = podeEd();
    const L = T.filter(t => String(t.inicio || "").slice(0, 4) === rAno).sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));
    const H = horasAno(rAno), t = tSel ? T.find(x => x.id === tSel) : null, anoAt = new Date().getFullYear();
    el.innerHTML = `<h2 style="margin-top:0">Registro acadêmico</h2><p class="mut" style="margin-top:0">Turmas, frequência (horas), nota e situação de cada guarda (art. 9º-C, VII). As turmas marcadas "conta para as 80 h" somam na qualificação profissional anual (art. 8º, II).</p>${caixa("cefr")}
      <div class="acts" style="align-items:center"><label>Ano <select id="crAno">${[anoAt - 1, anoAt, anoAt + 1].map(a => `<option ${String(a) === rAno ? "selected" : ""}>${a}</option>`).join("")}</select></label>${ed ? '<button class="pri" id="crN">+ Turma</button>' : ""}<button id="cr80">🖨 Qualificação anual (80 h) de ${rAno}</button></div>
      ${tNova && ed ? `<div class="card" data-editando="1" style="margin:8px 0"><b>Nova turma</b><div class="g2"><div style="grid-column:1/-1"><label>Título</label><input id="ctT" maxlength="150"></div>
        <div><label>Tipo</label><select id="ctTi">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${k === "qualificacao" ? "selected" : ""}>${v}</option>`).join("")}</select></div><div><label>Carga horária (h)</label><input id="ctC" inputmode="numeric" maxlength="4"></div>
        <div><label>Início</label><input type="date" id="ctI"></div><div><label>Término</label><input type="date" id="ctF"></div>
        <div style="grid-column:1/-1"><label><input type="checkbox" id="ct80" checked style="width:auto;min-height:0"> Conta para as 80 h anuais de qualificação profissional (art. 8º, II)</label></div></div>
        <div class="acts"><button class="pri" id="ctS">Criar turma</button><button id="ctX">Cancelar</button></div></div>` : ""}
      ${L.length ? `<table><thead><tr><th>Turma</th><th>Período</th><th>Carga</th><th>Alunos</th><th>Instrutores</th><th></th></tr></thead><tbody>${L.map(x => `<tr${x.id === tSel ? ' style="outline:2px solid #4c8dff"' : ""}><td><b>${esc(x.titulo)}</b><div class="mut" style="font-size:12px">${esc(TIPOS[x.tipo] || "")}${x.conta80 ? " · conta para as 80 h" : ""}</div></td><td>${dBr(x.inicio)}${x.fim ? " a " + dBr(x.fim) : ""}</td><td>${fmt(num(x.carga))} h</td><td>${Object.keys(x.alunos || {}).length}</td><td>${(x.instrutores || []).length}</td><td><button class="sm" data-crv="${x.id}">Abrir</button></td></tr>`).join("")}</tbody></table>` : `<p class="mut">Nenhuma turma em ${rAno}.</p>`}
      ${t ? turmaHtml(t, ed) : ""}`;
    const $ = s => el.querySelector(s);
    $("#crAno").onchange = e => { rAno = e.target.value; tSel = null; registro(); };
    el.querySelectorAll("[data-crv]").forEach(b => b.onclick = () => { tSel = b.dataset.crv; registro(); });
    $("#cr80").onclick = () => { const L2 = G.slice().sort((a, b) => nomeG(a).localeCompare(nomeG(b), "pt-BR"));
      janela("Qualificação anual " + rAno, `<h1>Qualificação profissional anual – ${rAno}</h1><p>Meta: ${META} h por guarda (LC 274/2014, art. 8º, II). Soma das turmas marcadas como qualificação anual, exceto reprovados e desistentes.</p><table><tr><th>Guarda</th><th>Matrícula</th><th>Horas</th><th>Situação</th></tr>${L2.map(g => { const h = H[g.id] || 0; return `<tr><td>${esc(nomeG(g))}</td><td>${esc(g.id)}</td><td>${fmt(h)} h</td><td>${h >= META ? "Cumpriu" : "Faltam " + fmt(META - h) + " h"}</td></tr>`; }).join("")}</table><div class="ass"><div>Diretor Acadêmico de Ensino</div></div>`); };
    if (ed) { if ($("#crN")) $("#crN").onclick = () => { tNova = true; registro(); };
      if ($("#ctTi")) $("#ctTi").onchange = e => { $("#ct80").checked = ["qualificacao", "treinamento", "aperfeicoamento"].includes(e.target.value); };
      if ($("#ctX")) $("#ctX").onclick = () => { tNova = false; registro(); };
      if ($("#ctS")) $("#ctS").onclick = async () => { const ti = $("#ctT").value.trim(), i = $("#ctI").value; if (!ti || !i) { msg.cefr = "Preencha o título e o início."; return registro(); }
        try { const r = await C.db.collection("ceforTurmas").add({ titulo: ti, tipo: $("#ctTi").value, carga: $("#ctC").value.replace(/\D/g, ""), inicio: i, fim: $("#ctF").value, conta80: $("#ct80").checked, instrutores: [], alunos: {}, ...quem() }); tNova = false; tSel = r.id; msg.cefr = ""; registro(); } catch (e) { erro("cefr", e); } }; }
    if (t) ligarTurma(t, ed);
  }
  function turmaHtml(t, ed) {
    const A = Object.entries(t.alunos || {}).map(([m, x]) => ({ m, ...x })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
    const sel = `<select id="ctSit">${Object.entries(SIT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>`;
    return `<div class="card" style="margin-top:10px"><h3 style="margin:0 0 4px">${esc(t.titulo)}</h3><p class="mut" style="margin:0 0 8px">${esc(TIPOS[t.tipo] || "")} · ${dBr(t.inicio)}${t.fim ? " a " + dBr(t.fim) : ""} · ${fmt(num(t.carga))} h${t.conta80 ? " · conta para as 80 h" : ""}</p>
      <b>Instrutores, monitores e conteudistas</b>
      ${(t.instrutores || []).length ? `<table style="margin:4px 0 8px"><tr><th>Nome</th><th>Função</th><th>Horas-aula</th><th></th></tr>${t.instrutores.map((x, i) => `<tr><td>${esc(x.nome)}</td><td>${esc(FUN[x.funcao] || x.funcao)}</td><td>${fmt(num(x.horas))}</td><td>${ed ? `<a href="#" data-cti="${i}" style="color:#f87171">tirar</a>` : ""}</td></tr>`).join("")}</table>` : '<p class="mut" style="margin:4px 0 8px">Nenhum.</p>'}
      ${ed ? `<div class="acts" style="align-items:flex-end"><label style="flex:1 1 220px">Do cadastro de ensino<select id="ctIp"><option value=""></option>${P.filter(p => p.ativo !== false).map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}</select></label><label>Função<select id="ctIf">${Object.entries(FUN).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label><label>Horas<input id="ctIh" inputmode="decimal" style="width:80px"></label><button id="ctIa">Adicionar</button>
        ${(t.instrutores || []).length ? '<button class="ok" id="ctEnc">Gerar encargos de ensino</button>' : ""}</div>` : ""}
      <b style="display:block;margin-top:10px">Alunos (${A.length})</b>
      ${ed ? `<div class="acts" style="align-items:flex-end"><label style="flex:1 1 220px">Guarda${selGuarda("ctAg")}</label><button id="ctAa">Adicionar</button><button id="ctTodos" title="Inclui todos os guardas da lista">Incluir todo o efetivo</button></div>` : ""}
      ${A.length ? `<table style="margin-top:4px"><tr><th>Guarda</th><th>Horas presentes</th><th>Nota</th><th>Situação</th>${ed ? "<th></th>" : ""}</tr>${A.map(a => `<tr><td>${esc(a.nome)}<div class="mut" style="font-size:11.5px">${esc(a.m)}</div></td>
        <td>${ed ? `<input data-cth="${esc(a.m)}" value="${esc(a.horas || "")}" inputmode="decimal" style="width:80px">` : fmt(num(a.horas)) + " h"}</td><td>${ed ? `<input data-ctn="${esc(a.m)}" value="${esc(a.nota || "")}" inputmode="decimal" style="width:70px">` : esc(a.nota || "—")}</td>
        <td>${ed ? `<select data-cts="${esc(a.m)}">${Object.entries(SIT).map(([k, v]) => `<option value="${k}" ${k === (a.sit || "andamento") ? "selected" : ""}>${v}</option>`).join("")}</select>` : esc(SIT[a.sit] || SIT.andamento)}</td>${ed ? `<td><a href="#" data-ctx="${esc(a.m)}" style="color:#f87171">tirar</a></td>` : ""}</tr>`).join("")}</table>
        ${ed ? '<div class="acts"><button class="pri" id="ctSalva">Salvar frequência, notas e situação</button><button id="ctCheia" title="Preenche a carga horária inteira para quem está sem horas">Carga cheia para quem está em branco</button></div>' : ""}` : '<p class="mut">Nenhum aluno.</p>'}
      <div class="acts"><button id="ctImp">🖨 Ata da turma</button></div></div>`;
  }
  function ligarTurma(t, ed) {
    const el = EL.cefr, $ = s => el.querySelector(s), ref = C.db.collection("ceforTurmas").doc(t.id);
    const up = async (d, m) => { try { await ref.update({ ...d, ...quem() }); msg.cefr = m || ""; } catch (e) { erro("cefr", e); } };
    $("#ctImp").onclick = () => { const A = Object.entries(t.alunos || {}).map(([m, x]) => ({ m, ...x })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
      janela("Ata – " + t.titulo, `<h1>Ata da turma – ${esc(t.titulo)}</h1><p>${esc(TIPOS[t.tipo] || "")} · ${dBr(t.inicio)}${t.fim ? " a " + dBr(t.fim) : ""} · carga de ${fmt(num(t.carga))} h${t.conta80 ? " · conta para a qualificação anual (art. 8º, II)" : ""}</p>
        <h2>Corpo docente</h2><table><tr><th>Nome</th><th>Função</th><th>Horas-aula</th></tr>${(t.instrutores || []).map(x => `<tr><td>${esc(x.nome)}</td><td>${esc(FUN[x.funcao] || x.funcao)}</td><td>${fmt(num(x.horas))}</td></tr>`).join("")}</table>
        <h2>Alunos</h2><table><tr><th>Guarda</th><th>Matrícula</th><th>Horas presentes</th><th>Frequência</th><th>Nota</th><th>Situação</th></tr>${A.map(a => `<tr><td>${esc(a.nome)}</td><td>${esc(a.m)}</td><td>${fmt(num(a.horas))} h</td><td>${num(t.carga) ? Math.round(num(a.horas) / num(t.carga) * 100) + "%" : "—"}</td><td>${esc(a.nota || "—")}</td><td>${esc(SIT[a.sit] || SIT.andamento)}</td></tr>`).join("")}</table>
        <div class="ass"><div>Diretor Acadêmico de Ensino</div><div>Instrutor responsável</div></div>`); };
    if (!ed) return;
    if ($("#ctIa")) $("#ctIa").onclick = () => { const p = P.find(x => x.id === $("#ctIp").value); if (!p) { msg.cefr = "Escolha alguém do cadastro de ensino."; return registro(); }
      up({ instrutores: [...(t.instrutores || []), { pid: p.id, mat: p.mat || "", nome: p.nome, funcao: $("#ctIf").value, horas: String(num($("#ctIh").value)) }] }); };
    el.querySelectorAll("[data-cti]").forEach(a => a.onclick = e => { e.preventDefault(); const L = (t.instrutores || []).slice(); L.splice(+a.dataset.cti, 1); up({ instrutores: L }); });
    if ($("#ctAa")) $("#ctAa").onclick = () => { const g = gPor($("#ctAg").value); if (!g) return; up({ ["alunos." + g.id]: { nome: nomeG(g), horas: "", nota: "", sit: "andamento" } }); };
    if ($("#ctTodos")) $("#ctTodos").onclick = () => { if (!confirm(`Incluir os ${G.length} guardas da lista nesta turma?`)) return; const d = {}; G.forEach(g => { if (!(t.alunos || {})[g.id]) d["alunos." + g.id] = { nome: nomeG(g), horas: "", nota: "", sit: "andamento" }; }); if (Object.keys(d).length) up(d); };
    el.querySelectorAll("[data-ctx]").forEach(a => a.onclick = e => { e.preventDefault(); if (confirm("Tirar este aluno da turma?")) up({ ["alunos." + a.dataset.ctx]: firebase.firestore.FieldValue.delete() }); });
    if ($("#ctSalva")) $("#ctSalva").onclick = () => { const d = {}; Object.keys(t.alunos || {}).forEach(m => { const h = el.querySelector(`[data-cth="${m}"]`), n = el.querySelector(`[data-ctn="${m}"]`), s = el.querySelector(`[data-cts="${m}"]`);
      d["alunos." + m + ".horas"] = h ? String(h.value).replace(",", ".").trim() : ""; d["alunos." + m + ".nota"] = n ? String(n.value).replace(",", ".").trim() : ""; d["alunos." + m + ".sit"] = s ? s.value : "andamento"; }); up(d, "Registro salvo."); };
    if ($("#ctCheia")) $("#ctCheia").onclick = () => { const d = {}; Object.entries(t.alunos || {}).forEach(([m, x]) => { if (!x.horas) d["alunos." + m + ".horas"] = String(num(t.carga)); }); if (Object.keys(d).length) up(d, "Carga cheia preenchida para quem estava em branco."); };
    if ($("#ctEnc")) $("#ctEnc").onclick = async () => {
      const ja = new Set(E.filter(x => x.turmaId === t.id && x.status !== "cancelado").map(x => x.pid + "|" + x.funcao)), L = (t.instrutores || []).filter(x => !ja.has(x.pid + "|" + x.funcao) && num(x.horas) > 0);
      if (!L.length) { msg.cefr = "Os encargos desta turma já foram gerados (ou faltam as horas)."; return registro(); }
      if (!confirm(`Gerar ${L.length} encargo(s) de ensino para atesto?`)) return;
      try { for (const x of L) await C.db.collection("ceforEncargos").add({ turmaId: t.id, turma: t.titulo, inicio: t.inicio, fim: t.fim || "", pid: x.pid, mat: x.mat || "", nome: x.nome, funcao: x.funcao, horas: String(num(x.horas)), atestos: [], status: "pendente", criadoPor: C.ME.nome || "", criadoUid: meuUid(), criadoEm: Date.now() });
        msg.cefr = `${L.length} encargo(s) gerado(s): veja em Encargos de ensino.`; registro(); } catch (e) { erro("cefr", e); } };
  }

  /* ---------------- Encargos de ensino (art. 9º-C, VIII) ---------------- */
  let eF = "pendente";
  function encargos() {
    const el = EL.cefe; if (!el) return; const uid = meuUid(), minhaMat = String(C.ME.matricula || "");
    const L = E.filter(x => !eF || x.status === eF).sort((a, b) => String(b.inicio || "").localeCompare(String(a.inicio || "")));
    const posso = x => { if (x.status !== "pendente" || (x.mat && x.mat === minhaMat)) return false; const n = (x.atestos || []).length; return n === 0 ? podeEd() : n === 1 && x.atestos[0].uid !== uid && GMI.pode(C.ME, "ceforVer"); };
    el.innerHTML = `<h2 style="margin-top:0">Encargos de ensino</h2><p class="mut" style="margin-top:0">Execução das atividades de ensino que geram gratificação: atestada pelo Diretor Acadêmico de Ensino <b>e</b> por outro servidor, nenhum deles o beneficiário (art. 9º-C, VIII). O Diretor não recebe encargo pelas atividades de direção (parágrafo único).</p>${caixa("cefe")}
      <div class="acts"><select id="ceF"><option value="pendente" ${eF === "pendente" ? "selected" : ""}>Aguardando atesto</option><option value="atestado" ${eF === "atestado" ? "selected" : ""}>Atestados</option><option value="cancelado" ${eF === "cancelado" ? "selected" : ""}>Cancelados</option><option value="" ${eF === "" ? "selected" : ""}>Todos</option></select><button id="ceImp">🖨 Imprimir a lista</button></div>
      ${L.length ? `<table><thead><tr><th>Beneficiário</th><th>Função</th><th>Turma</th><th>Horas</th><th>Atestos</th><th></th></tr></thead><tbody>${L.map(x => `<tr><td>${esc(x.nome)}${x.mat ? `<div class="mut" style="font-size:11.5px">${esc(x.mat)}</div>` : ""}</td><td>${esc(FUN[x.funcao] || x.funcao)}</td><td>${esc(x.turma)}<div class="mut" style="font-size:11.5px">${dBr(x.inicio)}${x.fim ? " a " + dBr(x.fim) : ""}</div></td><td>${fmt(num(x.horas))}</td>
        <td>${(x.atestos || []).map((a, i) => `${i + 1}º ${esc(a.nome)} (${esc(a.papel)}), ${new Date(a.em).toLocaleDateString("pt-BR")}`).join("<br>") || "—"}${x.status === "cancelado" ? `<div class="mut">cancelado: ${esc(x.motivo || "")}</div>` : ""}</td>
        <td style="white-space:nowrap">${posso(x) ? `<button class="sm ok" data-cea="${x.id}">Atestar (${(x.atestos || []).length ? "2º" : "1º, Diretor"})</button>` : x.status === "pendente" && x.mat === minhaMat ? '<span class="mut">você é o beneficiário</span>' : ""}${podeEd() && x.status === "pendente" ? ` <button class="sm no" data-cec="${x.id}">Cancelar</button>` : ""}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhum encargo neste filtro.</p>'}`;
    const $ = s => el.querySelector(s);
    $("#ceF").onchange = e => { eF = e.target.value; encargos(); };
    $("#ceImp").onclick = () => janela("Encargos de ensino", `<h1>Encargos de ensino</h1><table><tr><th>Beneficiário</th><th>Função</th><th>Turma</th><th>Horas</th><th>Atestos</th><th>Situação</th></tr>${L.map(x => `<tr><td>${esc(x.nome)} ${x.mat ? "· " + esc(x.mat) : ""}</td><td>${esc(FUN[x.funcao] || x.funcao)}</td><td>${esc(x.turma)} (${dBr(x.inicio)}${x.fim ? " a " + dBr(x.fim) : ""})</td><td>${fmt(num(x.horas))}</td><td>${(x.atestos || []).map(a => esc(a.nome) + " – " + esc(a.papel) + " – " + new Date(a.em).toLocaleDateString("pt-BR")).join("<br>")}</td><td>${esc({ pendente: "Aguardando atesto", atestado: "Atestado", cancelado: "Cancelado" }[x.status] || x.status)}</td></tr>`).join("")}</table>`);
    el.querySelectorAll("[data-cea]").forEach(b => b.onclick = async () => { const x = E.find(y => y.id === b.dataset.cea); if (!x) return; const n = (x.atestos || []).length;
      if (!confirm(`Atestar que ${x.nome} executou ${fmt(num(x.horas))} h como ${FUN[x.funcao] || x.funcao} na turma "${x.turma}"?`)) return;
      const a = { uid: meuUid(), nome: C.ME.nome || "", papel: n === 0 ? "Diretor Acadêmico de Ensino" : (GMI.rotulo ? GMI.rotulo(C.ME.role) : "servidor"), em: Date.now() };
      try { await C.db.collection("ceforEncargos").doc(x.id).update({ atestos: [...(x.atestos || []), a], status: n === 1 ? "atestado" : "pendente" }); msg.cefe = ""; } catch (e) { erro("cefe", e); } });
    el.querySelectorAll("[data-cec]").forEach(b => b.onclick = async () => { const mot = prompt("Motivo do cancelamento:", ""); if (mot == null) return;
      try { await C.db.collection("ceforEncargos").doc(b.dataset.cec).update({ status: "cancelado", canceladoPor: C.ME.nome || "", canceladoUid: meuUid(), canceladoEm: Date.now(), motivo: mot.trim().slice(0, 200) }); } catch (e) { erro("cefe", e); } });
  }

  function iniciar(o) {
    C = o; EL = o.els || {};
    if (EL.cef) EL.cef.addEventListener("click", e => { const b = e.target.closest("[data-cefir]"); if (b && o.ir) o.ir(b.dataset.cefir); });
    ouvir(); redesenha();
  }
  window.GMI_CEFOR = { iniciar, horasAno, TIPOS, FUN };
})();

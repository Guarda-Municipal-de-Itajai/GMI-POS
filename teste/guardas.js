/* =====================================================================
   Guardas – cadastro funcional de todos os guardas (ver GUARDAS.md)
   ---------------------------------------------------------------------
   Os dados vêm da planilha da Guarda, convertida FORA deste repositório
   (gerar_guardas_json.py) e importada pela Central. NENHUM dado pessoal
   fica no repositório: tudo vai para o Firestore, atrás do login.
     guardas/{matricula}      ficha (CNH, ETSP, conta ligada) – níveis 1 a 3 e o próprio guarda
     guardas_pub/{matricula}  dados de serviço e cargo – níveis 1 a 4
     afastamentos/{id}        férias, licenças, exoneração – níveis 1 a 4
   A ficha é ligada à conta do app pela matrícula (campo uid).
   ===================================================================== */
window.GMI_GD = (function () {
  const PUB = ["matricula", "nome", "nomeGuerra", "telFuncional", "tipoSanguineo"];
  /* dados pessoais (filiação, endereço, telefone particular, nascimento, escolaridade, validade da CNH) NÃO entram no app (decisão do comando) */
  const FICHA = PUB.concat(["cnhCategoria", "etsp"]);
  const ROT = { matricula: "Matrícula", nome: "Nome", nomeGuerra: "Nome de guerra", telFuncional: "Telefone funcional", tipoSanguineo: "Tipo sanguíneo",
    cnhCategoria: "CNH – categoria", etsp: "ETSP", cargo: "Cargo" };
  /* cargo (função) de cada GM – não confundir com o perfil de acesso ao app (HIERARQUIA.md) */
  const CARGOS = { radio_patrulha: "Rádio Patrulha", reforcada: "Reforçada", escola_guardada: "Escola Guardada", guardia_delas: "Guardiã Delas", guarda_ambiental: "Guarda Ambiental",
    nic: "NIC", drones: "Drones", coi: "COI", administrativo: "Administrativo", secretario: "Secretário", psicologa: "Psicóloga", supervisor: "Supervisor", diretor: "Diretor",
    coordenador: "Comandante", corregedor: "Corregedor", ouvidor: "Ouvidor" };
  /* afastamentos: sem "fim" = tempo indeterminado. Sem afastamento vigente = "Na escala" */
  const AFAST = { ferias: "Férias", licenca_premio: "Licença prêmio", licenca_medica: "Licença médica / atestado",
    licenca_maternidade: "Licença maternidade", licenca_paternidade: "Licença paternidade", licenca_luto: "Licença luto (nojo)", licenca_matrimonio: "Licença matrimônio (gala)",
    licenca_nao_remunerada: "Licença não remunerada", exonerado: "Exonerado" };
  const matId = m => String(m || "").replace(/\D/g, "");
  const esc = s => GMI.esc(s);
  const dBR = d => d ? GMI.dataBR(d) : "";
  const fmt = (k, v) => k === "cargo" ? (CARGOS[v] || "—") : v === true ? "Sim" : v === false ? "Não" : v == null || v === "" ? "—" : /^\d{4}-\d{2}-\d{2}$/.test(v) ? GMI.dataBR(v) : String(v);

  /* ---------- regras puras ---------- */
  /* lê o arquivo gerado por gerar_guardas_json.py e devolve só os campos permitidos */
  function validar(json) {
    const lista = json && Array.isArray(json.guardas) ? json.guardas : null;
    if (!lista) throw new Error("Arquivo inválido: use o guardas-AAAA.json gerado por gerar_guardas_json.py.");
    const out = {}, erros = [];
    lista.forEach((g, i) => {
      const id = matId(g.matricula);
      if (!id) { erros.push(`item ${i + 1} sem matrícula`); return; }
      const f = {};
      FICHA.forEach(k => { if (g[k] !== undefined && g[k] !== null && g[k] !== "") f[k] = g[k]; });
      f.matricula = id; out[id] = f;
    });
    return { fichas: out, erros };
  }
  /* compara com o que já está no banco */
  function comparar(fichas, existentes) {
    const novos = [], atualizados = [], iguais = [], fora = [];
    for (const [id, f] of Object.entries(fichas)) {
      const e = existentes[id];
      if (!e) novos.push(id);
      else if (FICHA.some(k => (f[k] ?? "") !== (e[k] ?? ""))) atualizados.push(id);
      else iguais.push(id);
    }
    for (const id of Object.keys(existentes)) if (!fichas[id]) fora.push(id);
    return { novos, atualizados, iguais, fora };
  }
  /* quais contas do app ligar a quais fichas: só fichas ainda sem conta, uma conta por ficha */
  function vinculos(pubs, users) {
    const out = [], usados = new Set(Object.values(pubs).map(p => p.uid).filter(Boolean));
    for (const u of users) {
      if (!GMI.pode(u, "app") || usados.has(u.uid)) continue;
      const p = pubs[matId(u.matricula)];
      if (p && !p.uid) { out.push({ id: p.matricula, uid: u.uid }); usados.add(u.uid); p.uid = u.uid; }
    }
    return out;
  }
  /* afastamento que vale na data (o mais restritivo: exoneração primeiro, depois o que termina mais tarde) */
  function situacaoEm(afs, mat, data) {
    const v = (afs || []).filter(a => !a.cancelado && a.matricula === mat && a.inicio && a.inicio <= data && (!a.fim || a.fim >= data));
    if (!v.length) return null;
    return v.sort((a, b) => (b.tipo === "exonerado") - (a.tipo === "exonerado") || (b.fim || "9999") .localeCompare(a.fim || "9999"))[0];
  }
  function validarAfast(a, eu) {
    if (!AFAST[a.tipo]) return "Escolha o tipo.";
    if (!GMI.podeAfastar(eu, a.tipo)) return "Afastamentos são registrados pelo Diretor Administrativo (ou pelo Adm).";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.inicio || "")) return "Informe a data de início.";
    if (a.tipo === "exonerado" && a.fim) return "Exoneração não tem data de término.";
    if (a.fim && a.fim < a.inicio) return "O término é antes do início.";
    return "";
  }
  /* "GM Fulano" (texto livre das guarnições) -> matrícula, pelo nome de guerra, nome ou nome da conta do app */
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/^\s*GM\.?\s+/, "").replace(/\s+/g, " ").trim();
  function indiceNomes(pubs, users) {
    const m = {}, add = (k, mat) => { k = norm(k); if (!k) return; m[k] = m[k] && m[k] !== mat ? "?" : mat; };
    Object.values(pubs).forEach(p => { add(p.nomeGuerra, p.matricula); add(p.nome, p.matricula); });
    (users || []).forEach(u => { const mt = matId(u.matricula); if (pubs[mt]) add(u.nome, mt); });
    return m;
  }

  /* ---------- Central ---------- */
  let C = null, PUBS = {}, USERS = [], AFS = [], IDX = {}, aberto = null, modo = null, prev = null, dia = GMI.hoje(), filtro = "";
  const pode = a => C && GMI.pode(C.ME, a);
  const podeAf = () => C && GMI.podeAfastar(C.ME);
  const reIdx = () => { IDX = indiceNomes(PUBS, USERS); };
  const visivel = id => { const t = document.querySelector(id); return t && !t.hidden; };
  function aoMudar() {
    reIdx(); if (visivel("#t-gd")) render();
    if (window.renderCad && visivel("#t-cad")) renderCad();
    if (window.renderGu && visivel("#t-gu")) renderGu();
    nomesGu(); sincNomesApp();
    if (window.GMI_CP && visivel("#t-cp")) GMI_CP.render();
  }
  function iniciar(ctx) {
    C = ctx; if (!pode("guardasLista")) return;
    C.db.collection("guardas_pub").onSnapshot(s => { PUBS = {}; s.forEach(d => PUBS[d.id] = { ...d.data(), matricula: d.id }); ligar(); aoMudar(); }, () => {});
    C.db.collection("users").onSnapshot(s => { USERS = s.docs.map(x => ({ uid: x.id, ...x.data() })); ligar(); aoMudar(); }, () => {});
    C.db.collection("afastamentos").onSnapshot(s => { AFS = s.docs.map(x => ({ id: x.id, ...x.data() })); aoMudar(); }, () => {});
  }
  /* sugestões de nomes na aba Guarnições: guardas sem conta entram; afastados na data saem */
  function nomesGu() {
    const dl = document.querySelector("#gNomes"); if (!dl) return;
    const d = (document.querySelector("#gData") || {}).value || GMI.hoje();
    const base = typeof NOMES !== "undefined" && Array.isArray(NOMES) ? NOMES : [];
    const ok = n => { const m = IDX[norm(n)]; return !(m && m !== "?" && situacaoEm(AFS, m, d)); };
    const L = [...new Set(base.concat(Object.values(PUBS).map(p => "GM " + (p.nomeGuerra || p.nome))))].filter(ok);
    dl.innerHTML = L.map(n => `<option value="${esc(n)}">`).join("");
  }
  /* usado na aba Guarnições: integrantes afastados na data */
  function bloqueados(nomes, data) {
    const out = [];
    for (const n of nomes) {
      const m = IDX[norm(n)]; if (!m || m === "?") continue;
      const a = situacaoEm(AFS, m, data); if (a) out.push({ nome: n, tipo: AFAST[a.tipo], fim: a.fim });
    }
    return out;
  }
  const textoBloq = b => `${b.nome}: ${b.tipo}${b.fim ? " até " + dBR(b.fim) : b.tipo === "Exonerado" ? "" : " (tempo indeterminado)"}`;
  async function ligar() {
    if (!pode("guardasFicha") || !USERS.length || !Object.keys(PUBS).length) return;
    for (const v of vinculos(JSON.parse(JSON.stringify(PUBS)), USERS)) {
      const b = C.db.batch(), x = { uid: v.uid, vinculadoEm: Date.now() };
      b.set(C.db.collection("guardas").doc(v.id), x, { merge: true }); b.set(C.db.collection("guardas_pub").doc(v.id), x, { merge: true });
      try { await b.commit(); } catch (e) { return; }
    }
  }
  /* usado na aba Cadastros: a matrícula do cadastro consta na planilha? */
  function situacao(u) {
    if (!Object.keys(PUBS).length) return "";
    const p = PUBS[matId(u.matricula)];
    if (!p) return `<br><span class="mut" style="color:var(--no)">⚠ Matrícula não consta na lista de guardas</span>`;
    if (p.uid && p.uid !== u.uid) return `<br><span class="mut" style="color:var(--no)">⚠ Matrícula já ligada a outra conta</span>`;
    const a = situacaoEm(AFS, p.matricula, GMI.hoje());
    if (a && a.tipo === "exonerado" && u.role !== "inativo") return `<br><span class="mut" style="color:var(--no)">⚠ Exonerado desde ${dBR(a.inicio)}: considere mudar o perfil para Inativo</span>`;
    return `<br><span class="mut">✓ Consta na lista: ${esc(p.nomeGuerra || p.nome)}${p.cargo ? " • " + esc(CARGOS[p.cargo] || p.cargo) : ""}</span>`;
  }

  const badge = a => a ? `<span class="badge" style="background:#8a3b12">${esc(AFAST[a.tipo])}${a.tipo === "exonerado" ? "" : a.fim ? " até " + dBR(a.fim) : " (indeterminado)"}</span>` : `<span class="badge" style="background:#1f6f4a">Na escala</span>`;
  function render() {
    const t = document.querySelector("#t-gd"); if (!t || !C) return;
    if (!pode("guardasLista")) { t.innerHTML = `<p class="mut">Sem acesso.</p>`; return; }
    const q = (document.querySelector("#gdBusca") || {}).value || "";
    const n = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const sit = p => situacaoEm(AFS, p.matricula, dia);
    const exo = p => { const a = sit(p); return !!a && a.tipo === "exonerado"; };   // exonerados ficam numa lista à parte
    const EXO = Object.values(PUBS).filter(exo), todos = Object.values(PUBS).filter(p => !exo(p));
    const L = (filtro === "_exo" ? EXO : todos).filter(p => (!q || n(p.nome + " " + p.nomeGuerra + " " + p.matricula).includes(n(q)))
        && (!filtro || filtro === "_exo" || (filtro === "_af" ? sit(p) : filtro === "_esc" ? !sit(p) : filtro === "_sem" ? !p.cargo : filtro === "_24" ? (onde(p.matricula) || {}).regime === "24x72" : filtro === "_12" ? (onde(p.matricula) || {}).regime === "12x12x12x60" : filtro === "_fora" ? !onde(p.matricula) : p.cargo === filtro)))
      .sort((a, b) => String(a.nomeGuerra || a.nome).localeCompare(b.nomeGuerra || b.nome));
    const tot = todos.length, lig = todos.filter(p => p.uid).length, af = todos.filter(sit).length;
    const cols = 8 + (pode("guardasFicha") || podeAf() ? 1 : 0);
    t.innerHTML = `${pode("guardasImportar") ? cardImport() + cardNomes() : ""}
     <div class="card"><h3 style="margin-top:0">${filtro === "_exo" ? `Exonerados (${EXO.length})` : `Guardas (${tot})`}</h3>
     <div class="g3"><div><label for="gdDia">Situação em</label><input type="date" id="gdDia" value="${esc(dia)}"></div>
      <div><label for="gdFiltro">Mostrar</label><select id="gdFiltro"><option value="">Todos</option><option value="_esc">Na escala</option><option value="_af">Afastados</option><option value="_sem">Sem cargo definido</option><option value="_24">Escala 24x72</option><option value="_12">Escala 12x12x12x60</option><option value="_fora">Fora da escala</option><option value="_exo">Exonerados (lista à parte)</option>${Object.entries(CARGOS).map(([k, v]) => `<option value="${k}">Cargo: ${esc(v)}</option>`).join("")}</select></div>
      <div><label for="gdBusca">Buscar</label><input id="gdBusca" placeholder="Nome, nome de guerra ou matrícula" value="${esc(q)}"></div></div>
     <p class="mut">${dBR(dia)}: <b>${tot - af}</b> na escala, <b>${af}</b> afastado(s). ${lig} com conta no app.${EXO.length ? ` <a href="#" id="gdExo">${filtro === "_exo" ? "Voltar para a lista principal" : `${EXO.length} exonerado(s) em lista à parte`}</a>` : ""}${pode("guardasFicha") ? "" : " A ficha completa é dos níveis 1 a 3."}</p>
     ${tot ? `<table><thead><tr><th>Nome de guerra</th><th class="hide-m">Nome</th><th>Matrícula</th><th>Cargo</th><th>Escala</th><th>Situação</th><th class="hide-m">Tel. funcional</th><th class="hide-m">Sangue</th>${cols > 8 ? "<th></th>" : ""}</tr></thead><tbody>
     ${L.map(p => `<tr><td><b>${esc(p.nomeGuerra || "—")}</b>${p.uid ? ` <span class="mut" title="Tem conta no app">●</span>` : ""}</td><td class="hide-m">${esc(p.nome || "")}</td><td>${esc(p.matricula)}</td>
       <td>${pode("cargos") ? `<select data-gdc="${esc(p.matricula)}" aria-label="Cargo"><option value="">—</option>${Object.entries(CARGOS).map(([k, v]) => `<option value="${k}"${p.cargo === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>
         <label style="display:flex;gap:6px;align-items:center;font-size:12px;margin-top:4px" title="NGA 002/2026, art. 28: no máximo 50% de desarmados por horário de hora extra"><input type="checkbox" data-gdd="${esc(p.matricula)}" ${p.desarmado === true ? "checked" : ""} style="width:auto;min-height:0;margin:0"> Desarmado</label>` : esc(CARGOS[p.cargo] || "—") + (p.desarmado === true ? ` <span class="mut">· desarmado</span>` : "")}</td>
       <td>${(o => o ? `${esc(o.equipe)} <span class="mut">${esc(o.funcao)} · ${o.regime === "24x72" ? "24x72" : "12x12x12x60"}</span>` : `<span class="mut">—</span>`)(onde(p.matricula))}</td>
       <td>${badge(sit(p))}</td><td class="hide-m">${esc(p.telFuncional || "—")}</td><td class="hide-m">${esc(p.tipoSanguineo || "—")}</td>
       ${cols > 8 ? `<td style="white-space:nowrap">${podeAf() ? `<button class="sm" data-gda="${esc(p.matricula)}">${aberto === p.matricula && modo === "af" ? "Fechar" : "Afastamentos"}</button> ` : ""}${pode("guardasFicha") ? `<button class="sm" data-gdf="${esc(p.matricula)}">${aberto === p.matricula && modo === "ficha" ? "Fechar" : "Ficha"}</button>` : ""}</td>` : ""}</tr>
       ${aberto === p.matricula ? `<tr><td colspan="${cols}" id="gdFicha">${modo === "af" ? afHtml(p) : `<span class="mut">Carregando…</span>`}</td></tr>` : ""}`).join("")}</tbody></table>`
      : `<p class="mut">Nenhum guarda importado ainda.${pode("guardasImportar") ? " Use \"Importar lista de guardas\" acima." : ""}</p>`}</div>`;
    const b = document.querySelector("#gdBusca");
    b.oninput = () => { const pos = b.selectionStart; render(); const nb = document.querySelector("#gdBusca"); nb.focus(); nb.setSelectionRange(pos, pos); };
    document.querySelector("#gdFiltro").value = filtro;
    { const x = document.querySelector("#gdExo"); if (x) x.onclick = e => { e.preventDefault(); filtro = filtro === "_exo" ? "" : "_exo"; render(); }; }
    document.querySelector("#gdFiltro").onchange = e => { filtro = e.target.value; render(); };
    document.querySelector("#gdDia").onchange = e => { dia = e.target.value || GMI.hoje(); render(); };
    t.onclick = clique; t.onchange = mudanca; const f = t.querySelector("#gdFile"); if (f) f.onchange = arquivo; const fn = t.querySelector("#gdNomesF"); if (fn) fn.onchange = arquivoNomes;
    if (aberto && modo === "ficha") ficha(aberto);
  }
  function afHtml(p) {
    const tipos = Object.entries(AFAST).filter(([k]) => GMI.podeAfastar(C.ME, k));
    const lista = AFS.filter(a => a.matricula === p.matricula && !a.cancelado).sort((a, b) => b.inicio.localeCompare(a.inicio));
    const hoje = GMI.hoje();
    return `<div style="padding:4px 0"><b>Afastamentos de ${esc(p.nomeGuerra || p.nome)}</b>
     ${lista.length ? `<table style="margin:6px 0"><tbody>${lista.map(a => `<tr><td>${esc(AFAST[a.tipo] || a.tipo)}</td><td>${dBR(a.inicio)}${a.tipo === "exonerado" ? "" : " a " + (a.fim ? dBR(a.fim) : "tempo indeterminado")}</td><td class="mut">${esc(a.obs || "")}</td><td class="mut hide-m">${esc(a.criadoPor || "")}</td>
       <td style="white-space:nowrap">${GMI.podeAfastar(C.ME, a.tipo) ? `${!a.fim && a.tipo !== "exonerado" && a.inicio <= hoje ? `<button class="sm" data-afe="${a.id}">Encerrar hoje</button> ` : ""}<button class="sm no" data-afx="${a.id}">Excluir</button>` : ""}</td></tr>`).join("")}</tbody></table>` : `<p class="mut">Nenhum afastamento registrado.</p>`}
     <div class="g3"><div><label for="afTipo">Tipo</label><select id="afTipo">${tipos.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></div>
      <div><label for="afIni">Início</label><input type="date" id="afIni" value="${hoje}"></div>
      <div><label for="afFim">Término (vazio = tempo indeterminado)</label><input type="date" id="afFim"></div></div>
     <label for="afObs">Observação (sem diagnóstico ou CID)</label><input id="afObs" maxlength="120">
     <div class="err" id="afErr"></div><div class="acts"><button class="ok" data-afs="${esc(p.matricula)}">Registrar afastamento</button></div></div>`;
  }
  function cardImport() {
    return `<div class="card"><h3 style="margin-top:0">Importar lista de guardas</h3>
      <p class="mut">Escolha o arquivo <b>guardas-AAAA.json</b>, gerado no computador a partir da planilha por <code>gerar_guardas_json.py</code>. Dados pessoais (CPF, RG, porte, CNH, filiação, endereço, telefone particular, nascimento, escolaridade) e avaliação não entram. Guardas que saíram da planilha não são apagados.</p>
      <input type="file" id="gdFile" accept=".json,application/json">
      <div id="gdPrev">${prev ? prevHtml() : ""}</div></div>`;
  }
  const prevHtml = () => { const c = prev.cmp; return `<p><b>${Object.keys(prev.fichas).length}</b> guardas no arquivo: ${c.novos.length} novos, ${c.atualizados.length} com dados alterados, ${c.iguais.length} iguais.${c.fora.length ? ` ${c.fora.length} já no banco não estão no arquivo (ficam como estão).` : ""}${prev.erros.length ? `<br><span style="color:var(--no)">${esc(prev.erros.join("; "))}</span>` : ""}</p>
    <div class="acts"><button class="ok" id="gdImp" ${c.novos.length + c.atualizados.length ? "" : "disabled"}>Importar</button><button id="gdCanc">Cancelar</button></div><div class="err" id="gdErr"></div>`; };
  async function arquivo(e) {
    const f = e.target.files[0]; if (!f) return;
    const box = document.querySelector("#gdPrev");
    try {
      const v = validar(JSON.parse(await f.text()));
      const ex = {}; (await C.db.collection("guardas").get()).forEach(d => ex[d.id] = d.data());
      prev = { ...v, cmp: comparar(v.fichas, ex) }; box.innerHTML = prevHtml();
    } catch (err) { prev = null; box.innerHTML = `<p class="err">${esc(err.code || err.message)}</p>`; }
    e.target.value = "";
  }
  /* lista de nomes (nome completo, matrícula e nome de guerra): atualiza só esses três campos, sem tocar no resto da ficha */
  let prevN = null;
  function cardNomes() {
    return `<details class="card" id="gdNomesBox"${prevN ? " open" : ""}><summary style="cursor:pointer;font-weight:700">Atualizar nomes de guerra (lista de GMs)</summary>
      <p class="mut">Arquivo <b>.json</b> com matrícula, nome e nome de guerra (gerado a partir da lista em PDF; o nome de guerra é o que está em negrito). Só esses três campos são gravados. Quem saiu da Guarda: registre em Afastamentos como <b>Exonerado</b> e ele some das listas de nomes do app.</p>
      <input type="file" id="gdNomesF" accept=".json,application/json"><div id="gdNomesP">${prevN ? prevNHtml() : ""}</div></details>`;
  }
  const prevNHtml = () => `<p><b>${prevN.L.length}</b> GMs no arquivo: ${prevN.novos.length} novos, ${prevN.mud.length} com nome ou nome de guerra alterado, ${prevN.iguais} iguais.${prevN.fora.length ? ` <b>${prevN.fora.length}</b> no sistema e fora da lista: ${prevN.fora.map(p => esc(p.nomeGuerra || p.nome)).join(", ")}.` : ""}</p>
    ${prevN.mud.length ? `<p class="mut">${prevN.mud.slice(0, 20).map(x => `${esc(x.matricula)}: ${esc(x.de)} → <b>${esc(x.para)}</b>`).join("<br>")}${prevN.mud.length > 20 ? "<br>…" : ""}</p>` : ""}
    <div class="acts"><button class="ok" id="gdNomesImp" ${prevN.novos.length + prevN.mud.length ? "" : "disabled"}>Gravar nomes</button><button id="gdNomesC">Cancelar</button></div><div class="err" id="gdNomesErr"></div>`;
  async function arquivoNomes(e) {
    const f = e.target.files[0]; if (!f) return; const box = document.querySelector("#gdNomesP");
    try {
      const J = JSON.parse(await f.text()), L = (Array.isArray(J) ? J : J.guardas || []).map(x => ({ matricula: matId(x.matricula), nome: String(x.nome || "").trim(), nomeGuerra: String(x.nomeGuerra || x.guerra || "").trim() })).filter(x => x.matricula && x.nome);
      if (!L.length) throw new Error("Arquivo sem GMs (esperado: matricula, nome, nomeGuerra).");
      const ids = new Set(L.map(x => x.matricula)), novos = L.filter(x => !PUBS[x.matricula]), mud = [];
      let iguais = 0; L.forEach(x => { const p = PUBS[x.matricula]; if (!p) return; if (p.nome !== x.nome || (p.nomeGuerra || "") !== x.nomeGuerra) mud.push({ matricula: x.matricula, de: `${p.nomeGuerra || "—"} (${p.nome || ""})`, para: `${x.nomeGuerra} (${x.nome})` }); else iguais++; });
      const fora = Object.values(PUBS).filter(p => !ids.has(p.matricula) && !(situacaoEm(AFS, p.matricula, GMI.hoje()) || {}).tipo);
      prevN = { L, novos, mud, iguais, fora }; box.innerHTML = prevNHtml(); const bx = document.querySelector("#gdNomesBox"); if (bx) bx.open = true;
    } catch (err) { prevN = null; box.innerHTML = `<p class="err">${esc(err.message)}</p>`; }
    e.target.value = "";
  }
  async function importarNomes() {
    const err = document.querySelector("#gdNomesErr"), bt = document.querySelector("#gdNomesImp"); bt.disabled = true; err.textContent = "Gravando…";
    try {
      const alvo = prevN.L.filter(x => !PUBS[x.matricula] || PUBS[x.matricula].nome !== x.nome || (PUBS[x.matricula].nomeGuerra || "") !== x.nomeGuerra), quem = { atualizadoPor: C.ME.nome, atualizadoEm: Date.now() };
      for (let i = 0; i < alvo.length; i += 200) { const b = C.db.batch(); for (const x of alvo.slice(i, i + 200)) { b.set(C.db.collection("guardas_pub").doc(x.matricula), { ...x, ...quem }, { merge: true }); b.set(C.db.collection("guardas").doc(x.matricula), { ...x, ...quem }, { merge: true }); } await b.commit(); }
      prevN = null; render(); ligar();
    } catch (e) { bt.disabled = false; err.textContent = "Erro: " + (e.code || e.message); }
  }
  /* lista de nomes para o app (a guarnição não lê guardas_pub): só "GM nome de guerra" e nome completo, sem matrícula; exonerados e afastados por tempo indeterminado saem */
  let ultNomesApp = "", tNomes = null;
  function sincNomesApp() {
    clearTimeout(tNomes); tNomes = setTimeout(async () => {
      if (!C || !Object.keys(PUBS).length) return;
      const hj = GMI.hoje(), L = Object.values(PUBS).filter(p => p.nomeGuerra || p.nome).filter(p => { const a = situacaoEm(AFS, p.matricula, hj); return !(a && a.tipo === "exonerado"); })
        .map(p => ({ g: "GM " + (p.nomeGuerra || p.nome), n: p.nome || "", m: String(p.matricula || "") })).sort((a, b) => a.g.localeCompare(b.g, "pt"));
      const j = JSON.stringify(L); if (j === ultNomesApp) return;
      try { const x = await C.db.collection("config").doc("nomesGM").get(); if (x.exists && JSON.stringify(x.data().lista || []) === j) { ultNomesApp = j; return; }
        await C.db.collection("config").doc("nomesGM").set({ lista: L, atualizadoEm: Date.now() }); ultNomesApp = j; } catch (_) { }
    }, 2000);
  }
  /* nome de conta ou texto livre -> "GM nome de guerra" (se achar na lista) */
  function guerra(nome) { const m = IDX[norm(nome)]; const p = m && m !== "?" ? PUBS[m] : null; return p && p.nomeGuerra ? "GM " + p.nomeGuerra : nome; }
  async function importar() {
    const err = document.querySelector("#gdErr"), bt = document.querySelector("#gdImp");
    bt.disabled = true; err.textContent = "Importando…";
    try {
      const ids = prev.cmp.novos.concat(prev.cmp.atualizados), quem = { atualizadoPor: C.ME.nome, atualizadoEm: Date.now() };
      for (let i = 0; i < ids.length; i += 200) {
        const b = C.db.batch();
        for (const id of ids.slice(i, i + 200)) {
          const f = prev.fichas[id], pub = {}; PUB.forEach(k => pub[k] = f[k] ?? "");
          const ficha = {}; FICHA.forEach(k => ficha[k] = f[k] ?? (k === "etsp" ? null : ""));
          b.set(C.db.collection("guardas").doc(id), { ...ficha, ...quem }, { merge: true });
          b.set(C.db.collection("guardas_pub").doc(id), { ...pub, ...quem }, { merge: true });
        }
        await b.commit();
      }
      prev = null; render(); ligar();
    } catch (e) { bt.disabled = false; err.textContent = "Erro: " + (e.code || e.message) + ". Confira as regras do Firestore (GUARDAS.md)."; }
  }
  async function ficha(id) {
    const box = document.querySelector("#gdFicha"); if (!box) return;
    try {
      const d = await C.db.collection("guardas").doc(id).get();
      if (!d.exists) { box.innerHTML = `<span class="mut">Sem ficha.</span>`; return; }
      const f = d.data(), u = f.uid && USERS.find(x => x.uid === f.uid);
      box.innerHTML = fichaHtml(f) + `<p class="mut" style="margin:6px 0 0">Conta no app: ${u ? esc(u.nome) + " • " + esc(GMI.rotulo(u.role)) : "nenhuma ligada"}${f.atualizadoPor ? ` • importado por ${esc(f.atualizadoPor)}` : ""}</p>`;
    } catch (e) { box.innerHTML = `<span class="err">${esc(e.code || e.message)}</span>`; }
  }
  async function mudanca(e) {
    const dd = e.target.closest("[data-gdd]");
    if (dd && pode("cargos")) { /* desarmado (NGA 002/2026, art. 28): vai nas duas fichas, para a hora extra conferir */
      dd.disabled = true; const id = dd.dataset.gdd, x = { desarmado: dd.checked, desarmadoPor: C.ME.nome, desarmadoEm: Date.now() };
      try { const b = C.db.batch(); b.set(C.db.collection("guardas_pub").doc(id), x, { merge: true }); b.set(C.db.collection("guardas").doc(id), x, { merge: true }); await b.commit(); }
      catch (err) { dd.checked = !dd.checked; alert("Não foi possível salvar: " + (err.code || err.message)); }
      dd.disabled = false; return;
    }
    const s = e.target.closest("[data-gdc]"); if (!s || !pode("cargos")) return;
    s.disabled = true; const id = s.dataset.gdc, x = { cargo: s.value, cargoPor: C.ME.nome, cargoEm: Date.now() };
    try { const b = C.db.batch(); b.set(C.db.collection("guardas_pub").doc(id), x, { merge: true }); b.set(C.db.collection("guardas").doc(id), x, { merge: true }); await b.commit(); }
    catch (err) { s.disabled = false; s.style.borderColor = "var(--no)"; }
  }
  async function clique(e) {
    const f = e.target.closest("[data-gdf]"), a = e.target.closest("[data-gda]");
    if (f || a) { const id = (f || a).dataset[f ? "gdf" : "gda"], m = f ? "ficha" : "af"; if (aberto === id && modo === m) aberto = modo = null; else { aberto = id; modo = m; } render(); return; }
    if (e.target.id === "gdImp") importar();
    if (e.target.id === "gdNomesImp") importarNomes();
    if (e.target.id === "gdNomesC") { prevN = null; render(); }
    if (e.target.id === "gdCanc") { prev = null; render(); }
    const sv = e.target.closest("[data-afs]");
    if (sv) {
      const a = { matricula: sv.dataset.afs, tipo: document.querySelector("#afTipo").value, inicio: document.querySelector("#afIni").value, fim: document.querySelector("#afFim").value || "", obs: document.querySelector("#afObs").value.trim() };
      const er = validarAfast(a, C.ME); if (er) { document.querySelector("#afErr").textContent = er; return; }
      sv.disabled = true;
      try { await C.db.collection("afastamentos").add({ ...a, criadoPor: C.ME.nome, criadoUid: C.ME.uid, criadoEm: Date.now() }); }
      catch (err) { sv.disabled = false; document.querySelector("#afErr").textContent = "Erro: " + (err.code || err.message); }
      return;
    }
    const en = e.target.closest("[data-afe]"), ex = e.target.closest("[data-afx]");
    if (en || ex) {
      const id = (en || ex).dataset[en ? "afe" : "afx"], af = AFS.find(x => x.id === id);
      if (!af || !GMI.podeAfastar(C.ME, af.tipo)) return;
      if (ex && ex.dataset.ok !== "1") { ex.dataset.ok = "1"; ex.textContent = "Confirmar?"; setTimeout(() => { ex.dataset.ok = ""; ex.textContent = "Excluir"; }, 4000); return; }
      const d = en ? { fim: GMI.hoje() } : { cancelado: true };
      try { await C.db.collection("afastamentos").doc(id).update({ ...d, alteradoPor: C.ME.nome, alteradoEm: Date.now() }); } catch (err) { alert("Erro: " + (err.code || err.message)); }
    }
  }
  const fichaHtml = f => `<dl style="display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:0">${["cargo"].concat(FICHA).map(k => `<dt class="mut">${ROT[k]}</dt><dd style="margin:0">${esc(fmt(k, f[k]))}</dd>`).join("")}</dl>`;

  /* ---------- app da viatura: "Minha ficha" ---------- */
  async function minhaFicha(db, U) {
    const s = await db.collection("guardas").where("uid", "==", U.uid).limit(1).get();
    if (s.empty) return `<p class="mut">Sua ficha ainda não foi ligada à sua conta. Ela é ligada automaticamente pela matrícula (${esc(U.matricula)}) quando a Central abre a lista de guardas. Se a matrícula estiver errada ou algum dado estiver desatualizado, procure a Central.</p>`;
    return fichaHtml(s.docs[0].data()) + `<p class="mut" style="margin-top:10px">Algum dado errado? Procure a Supervisão para corrigir.</p>`;
  }

  const onde = m => window.GMI_CP ? GMI_CP.onde(m) : null;
  const pubs = () => PUBS, matDoNome = n => IDX[norm(n)] || null, afastadoEm = (m, d) => situacaoEm(AFS, m, d);
  const textoAf = a => AFAST[a.tipo] + (a.tipo === "exonerado" ? "" : a.fim ? " até " + dBR(a.fim) : " (tempo indeterminado)");
  return { guerra, pubs, matDoNome, afastadoEm, textoAf, iniciar, render, nomesGu, situacao, bloqueados, textoBloq, minhaFicha, validar, comparar, vinculos, situacaoEm, validarAfast, indiceNomes, norm, matId, FICHA, PUB, CARGOS, AFAST };
})();

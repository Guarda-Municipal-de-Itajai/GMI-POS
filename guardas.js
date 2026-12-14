/* =====================================================================
   Guardas – cadastro funcional de todos os guardas (ver GUARDAS.md)
   ---------------------------------------------------------------------
   Os dados vêm da planilha da Guarda, convertida FORA deste repositório
   (gerar_guardas_json.py) e importada pela Central. NENHUM dado pessoal
   fica no repositório: tudo vai para o Firestore, atrás do login.
     guardas/{matricula}      ficha completa  – níveis 1 a 3 e o próprio guarda
     guardas_pub/{matricula}  dados de serviço – níveis 1 a 4
   A ficha é ligada à conta do app pela matrícula (campo uid).
   ===================================================================== */
window.GMI_GD = (function () {
  const PUB = ["matricula", "nome", "nomeGuerra", "telFuncional", "tipoSanguineo"];
  const FICHA = PUB.concat(["cnhCategoria", "cnhValidade", "escolaridade", "etsp", "nascimento", "telParticular", "endereco", "filiacao"]);
  const ROT = { matricula: "Matrícula", nome: "Nome", nomeGuerra: "Nome de guerra", telFuncional: "Telefone funcional", tipoSanguineo: "Tipo sanguíneo",
    cnhCategoria: "CNH – categoria", cnhValidade: "CNH – validade", escolaridade: "Escolaridade", etsp: "ETSP", nascimento: "Nascimento",
    telParticular: "Telefone particular", endereco: "Endereço", filiacao: "Filiação" };
  const matId = m => String(m || "").replace(/\D/g, "");
  const esc = s => GMI.esc(s);
  const fmt = (k, v) => v === true ? "Sim" : v === false ? "Não" : v == null || v === "" ? "—" : /^\d{4}-\d{2}-\d{2}$/.test(v) ? GMI.dataBR(v) : String(v);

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

  /* ---------- Central ---------- */
  let C = null, PUBS = {}, USERS = [], aberto = null, prev = null, sub = null;
  const pode = a => C && GMI.pode(C.ME, a);
  function iniciar(ctx) {
    C = ctx; if (!pode("guardasLista")) return;
    sub = C.db.collection("guardas_pub").onSnapshot(s => {
      PUBS = {}; s.forEach(d => PUBS[d.id] = { ...d.data(), matricula: d.id });
      ligar(); if (!document.querySelector("#t-gd").hidden) render();
      if (window.renderCad && document.querySelector("#t-cad") && !document.querySelector("#t-cad").hidden) renderCad();
      const dl = document.querySelector("#gNomes");
      if (dl) { const tem = new Set([...dl.options].map(o => o.value)); Object.values(PUBS).forEach(p => { const n = "GM " + (p.nomeGuerra || p.nome); if (!tem.has(n)) { tem.add(n); dl.insertAdjacentHTML("beforeend", `<option value="${esc(n)}">`); } }); }
    }, () => {});
    if (pode("guardasFicha")) C.db.collection("users").onSnapshot(s => { USERS = s.docs.map(x => ({ uid: x.id, ...x.data() })); ligar(); }, () => {});
  }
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
    return `<br><span class="mut">✓ Consta na lista: ${esc(p.nomeGuerra || p.nome)}</span>`;
  }

  function render() {
    const t = document.querySelector("#t-gd"); if (!t || !C) return;
    if (!pode("guardasLista")) { t.innerHTML = `<p class="mut">Sem acesso.</p>`; return; }
    const q = (document.querySelector("#gdBusca") || {}).value || "";
    const n = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const L = Object.values(PUBS).filter(p => !q || n(p.nome + " " + p.nomeGuerra + " " + p.matricula).includes(n(q)))
      .sort((a, b) => String(a.nomeGuerra || a.nome).localeCompare(b.nomeGuerra || b.nome));
    const tot = Object.keys(PUBS).length, lig = Object.values(PUBS).filter(p => p.uid).length;
    t.innerHTML = `${pode("guardasImportar") ? cardImport() : ""}
     <div class="card"><h3 style="margin-top:0">Guardas (${tot})</h3>
     <p class="mut">${lig} com conta no app${pode("guardasFicha") ? "" : ". Você vê os dados de serviço; a ficha completa é dos níveis 1 a 3"}.</p>
     <input id="gdBusca" placeholder="Buscar por nome, nome de guerra ou matrícula" value="${esc(q)}">
     ${tot ? `<table><thead><tr><th>Nome de guerra</th><th class="hide-m">Nome</th><th>Matrícula</th><th>Tel. funcional</th><th>Sangue</th><th>App</th>${pode("guardasFicha") ? "<th></th>" : ""}</tr></thead><tbody>
     ${L.map(p => `<tr><td><b>${esc(p.nomeGuerra || "—")}</b></td><td class="hide-m">${esc(p.nome || "")}</td><td>${esc(p.matricula)}</td><td>${esc(p.telFuncional || "—")}</td><td>${esc(p.tipoSanguineo || "—")}</td><td>${p.uid ? "✓" : `<span class="mut">—</span>`}</td>
       ${pode("guardasFicha") ? `<td><button class="sm" data-gdf="${esc(p.matricula)}">${aberto === p.matricula ? "Fechar" : "Ficha"}</button></td>` : ""}</tr>
       ${aberto === p.matricula ? `<tr><td colspan="7" id="gdFicha"><span class="mut">Carregando…</span></td></tr>` : ""}`).join("")}</tbody></table>`
      : `<p class="mut">Nenhum guarda importado ainda.${pode("guardasImportar") ? " Use \"Importar lista de guardas\" acima." : ""}</p>`}</div>`;
    const b = document.querySelector("#gdBusca");
    b.oninput = () => { const pos = b.selectionStart; render(); const nb = document.querySelector("#gdBusca"); nb.focus(); nb.setSelectionRange(pos, pos); };
    t.onclick = clique; const f = t.querySelector("#gdFile"); if (f) f.onchange = arquivo;
    if (aberto) ficha(aberto);
  }
  function cardImport() {
    return `<div class="card"><h3 style="margin-top:0">Importar lista de guardas</h3>
      <p class="mut">Escolha o arquivo <b>guardas-AAAA.json</b>, gerado no computador a partir da planilha por <code>gerar_guardas_json.py</code>. CPF, RG, porte, números da CNH e avaliação não entram. Guardas que saíram da planilha não são apagados.</p>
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
      if (C.toast) C.toast(`${ids.length} guardas importados`);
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
  function clique(e) {
    const f = e.target.closest("[data-gdf]");
    if (f) { aberto = aberto === f.dataset.gdf ? null : f.dataset.gdf; render(); return; }
    if (e.target.id === "gdImp") importar();
    if (e.target.id === "gdCanc") { prev = null; render(); }
  }
  const fichaHtml = f => `<dl style="display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:0">${FICHA.map(k => `<dt class="mut">${ROT[k]}</dt><dd style="margin:0">${esc(fmt(k, f[k]))}</dd>`).join("")}</dl>`;

  /* ---------- app da viatura: "Minha ficha" ---------- */
  async function minhaFicha(db, U) {
    const s = await db.collection("guardas").where("uid", "==", U.uid).limit(1).get();
    if (s.empty) return `<p class="mut">Sua ficha ainda não foi ligada à sua conta. Ela é ligada automaticamente pela matrícula (${esc(U.matricula)}) quando a Central abre a lista de guardas. Se a matrícula estiver errada ou algum dado estiver desatualizado, procure a Central.</p>`;
    return fichaHtml(s.docs[0].data()) + `<p class="mut" style="margin-top:10px">Algum dado errado? Procure a Central para corrigir.</p>`;
  }

  return { iniciar, render, situacao, minhaFicha, validar, comparar, vinculos, matId, FICHA, PUB };
})();
